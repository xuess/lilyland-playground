import './styles.css';
import './styles-games.css';
import { Stage, type Game } from './core/stage';
import { Save } from './core/save';
import { UI } from './ui/ui';
import { HubWorld } from './hub/HubWorld';
import { audio } from './core/audio';
import { getGame, type GameId } from './data/games';
import { createMiniGame, type MiniGame } from './games';
import type { GameResult } from './games/types';

class App {
  stage: Stage;
  save: Save;
  ui: UI;
  hub: HubWorld;
  active: Game;
  currentId: GameId | null = null;
  night: boolean;
  transitioning = false;
  finished = false;
  private t = 0;
  private last = performance.now();

  constructor() {
    this.save = new Save();
    this.night = this.save.state.night;
    this.stage = new Stage(document.getElementById('scene')!);
    const uiRoot = document.getElementById('ui')!;
    this.ui = new UI(uiRoot, this.save, {
      onStart: () => this.start(),
      onEnterGame: (id) => this.openGame(id),
      onHome: () => this.goHome(),
      onToggleMute: () => this.toggleMute(),
      onToggleNight: () => this.toggleNight(),
      onOpenStickers: () => this.ui.openStickers(),
    });
    this.hub = new HubWorld({
      stage: this.stage,
      ui: this.ui,
      save: this.save,
      onSelectGame: (id) => this.openGame(id),
    });
    this.active = this.hub;
    this.ui.showTitle();
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('keydown', (e) => {
      if (e.key === 'm' && !e.metaKey && !e.ctrlKey) this.toggleMute();
    });
    setTimeout(() => this.ui.hideLoading(), 900);
    this.ui.flash('#fff2c4');
    this.registerServiceWorker();
    if (new URLSearchParams(window.location.search).has('qa')) {
      (window as unknown as { __lily?: App }).__lily = this;
    }
    requestAnimationFrame(this.loop);
  }

  async start() {
    await audio.init();
    audio.setMuted(this.save.state.muted);
    audio.setMood(this.night ? 'night' : 'day');
    audio.startMusic(this.night ? 'night' : 'day');
    this.ui.showHub();
    this.ui.setStars(this.save.totalStars);
    this.hub.onShow();
    this.ui.toast('欢迎来到莉莉兰，点一点小虫虫吧！', 'sparkle');
    this.ui.flash('#fff2c4');
    audio.narrate('title_welcome').catch(() => undefined);
    this.ui.focusHubItem();
  }

  private makeContext(id: GameId) {
    const meta = getGame(id);
    return {
      stage: this.stage,
      ui: this.ui,
      save: this.save,
      meta,
      onFinish: (result: GameResult) => this.onGameFinish(id, result),
    };
  }

  private launchGame(id: GameId, autoStart: boolean): MiniGame | null {
    const meta = getGame(id);
    this.ui.enterGame(meta);
    this.ui.setGameStat(null);
    const game = createMiniGame(id, this.makeContext(id));
    if (!game) {
      this.ui.toast('这个小游戏还在孵化中，先逛逛乐园吧！', 'sparkle');
      return null;
    }
    this.active = game;
    this.currentId = id;
    this.finished = false;
    if (autoStart) {
      game.start();
      this.ui.focusGame();
    } else {
      this.ui.showIntro(() => game.start());
    }
    return game;
  }

  async openGame(id: GameId) {
    if (this.transitioning || this.active !== this.hub) return;
    this.transitioning = true;
    const meta = getGame(id);
    audio.sfx('whoosh');
    await this.ui.portalOn(meta.color);
    const game = this.launchGame(id, false);
    if (!game) {
      this.hub.onShow();
      this.ui.showHub();
      this.ui.focusHubItem(id);
      await this.ui.portalOff();
      this.transitioning = false;
      return;
    }
    await this.ui.portalOff();
    this.transitioning = false;
  }

  private disposeCurrent() {
    if (this.active === this.hub) return;
    this.active.dispose();
    this.active = this.hub;
  }

  private onGameFinish(id: GameId, result: GameResult) {
    if (this.finished || this.currentId !== id) return;
    this.finished = true;
    const meta = getGame(id);
    const award = this.save.award(id, result.stars);
    this.ui.setStars(this.save.totalStars);
    this.ui.refreshDots();
    this.ui.showResult(
      {
        meta,
        stars: result.stars,
        message: result.message,
        statText: result.statText,
        newSticker: award.newSticker,
        totalStars: award.total,
      },
      () => this.replayGame(id),
      () => this.goHome(),
    );
  }

  async replayGame(id: GameId) {
    if (this.transitioning) return;
    this.transitioning = true;
    const meta = getGame(id);
    this.ui.hideResult();
    audio.sfx('whoosh');
    await this.ui.portalOn(meta.color);
    this.disposeCurrent();
    const game = this.launchGame(id, true);
    if (!game) {
      this.transitioning = false;
      this.goHome();
      return;
    }
    await this.ui.portalOff();
    this.transitioning = false;
    this.ui.toast('再来一次，出发！', 'refresh');
  }

  async goHome() {
    if (this.transitioning) return;
    if (this.active === this.hub) {
      this.ui.showHub();
      return;
    }
    this.transitioning = true;
    this.ui.hideIntro();
    this.ui.hideResult();
    audio.sfx('whoosh');
    const lastGame = this.currentId;
    await this.ui.portalOn('#ffd8ec');
    this.disposeCurrent();
    this.currentId = null;
    this.finished = false;
    this.hub.resize(window.innerWidth, window.innerHeight);
    this.ui.showHub();
    this.hub.onShow();
    audio.setMood(this.night ? 'night' : 'day');
    audio.startMusic(this.night ? 'night' : 'day');
    this.ui.focusHubItem(lastGame);
    await this.ui.portalOff();
    this.transitioning = false;
  }

  toggleMute() {
    const next = !this.save.state.muted;
    this.save.setMuted(next);
    audio.setMuted(next);
    this.ui.setMuted(next);
    if (!next) audio.sfx('sparkle');
    this.ui.toast(next ? '声音关掉啦，轻轻玩一会儿' : '声音回来啦！', next ? 'mute' : 'speaker');
  }

  toggleNight() {
    this.night = !this.night;
    this.hub.setNight(this.night);
    this.ui.setNight(this.night);
    audio.setMood(this.night ? 'night' : 'day');
    this.ui.toast(
      this.night ? '月亮出来了，萤火虫开始跳舞' : '太阳公公伸了个懒腰，花园亮啦',
      this.night ? 'moon' : 'sun',
    );
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.stage.resize(w, h);
    this.active.resize(w, h);
    if (this.active !== this.hub) this.hub.resize(w, h);
  }

  private registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const base = import.meta.env.BASE_URL || '/';
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => undefined);
    });
  }

  loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    this.active.update(dt, this.t);
    this.active.render();
    requestAnimationFrame(this.loop);
  };
}

new App();
