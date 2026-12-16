import { GAMES, type GameMeta, type GameId } from '../data/games';
import type { Save } from '../core/save';
import { audio } from '../core/audio';
import { icon, starIcon } from './icons';
import { wait } from '../core/utils';

export interface UIActions {
  onStart: () => void;
  onEnterGame: (id: GameId) => void;
  onHome: () => void;
  onToggleMute: () => void;
  onToggleNight: () => void;
  onOpenStickers: () => void;
}

const bugFace: Record<string, string> = {
  ladybug: '🐞',
  bee: '🐝',
  firefly: '✨',
  worm: '🪱',
  snail: '🐌',
  butterfly: '🦋',
};

interface ResultData {
  meta: GameMeta;
  stars: number;
  message: string;
  statText: string;
  newSticker: boolean;
  totalStars: number;
}

export class UI {
  root: HTMLElement;
  save: Save;
  actions: UIActions;
  labelsEl: HTMLElement;
  hudRoot: HTMLElement;
  private gameScreen: HTMLElement;
  private titleScreen: HTMLElement;
  private hubTop: HTMLElement;
  private hubDock: HTMLElement;
  private starValue: HTMLElement;
  private gameTitle: HTMLElement;
  private gameChar: HTMLElement;
  private gameIcon: HTMLElement;
  private gameStat: HTMLElement;
  private intro: HTMLElement;
  private result: HTMLElement;
  private stickerModal: HTMLElement;
  private portal: HTMLElement;
  private fx: HTMLElement;
  private toastEl: HTMLElement;
  private dialogueEl: HTMLElement;
  private nightBtn: HTMLButtonElement;
  private muteBtns: HTMLButtonElement[] = [];
  private introStart: (() => void) | null = null;
  private resultReplay: (() => void) | null = null;
  private resultHome: (() => void) | null = null;
  private currentMeta: GameMeta | null = null;
  private sayTimer: number | null = null;
  private toastTimer: number | null = null;

  constructor(root: HTMLElement, save: Save, actions: UIActions) {
    this.root = root;
    this.save = save;
    this.actions = actions;
    root.innerHTML = this.template();
    this.labelsEl = root.querySelector('#hub-labels')!;
    this.gameScreen = root.querySelector('#game-screen')!;
    this.titleScreen = root.querySelector('#title-screen')!;
    this.hubTop = root.querySelector('#hub-top')!;
    this.hubDock = root.querySelector('#hub-dock')!;
    this.starValue = root.querySelector('#star-value')!;
    this.gameTitle = root.querySelector('#game-title')!;
    this.gameChar = root.querySelector('#game-char')!;
    this.gameIcon = root.querySelector('#game-icon')!;
    this.gameStat = root.querySelector('#game-stat')!;
    this.intro = root.querySelector('#game-intro')!;
    this.result = root.querySelector('#game-result')!;
    this.stickerModal = root.querySelector('#sticker-modal')!;
    this.portal = root.querySelector('#portal')!;
    this.fx = root.querySelector('#fx')!;
    this.toastEl = root.querySelector('#toast')!;
    this.dialogueEl = root.querySelector('#dialogue')!;
    this.nightBtn = root.querySelector('#btn-night')!;
    this.hudRoot = root.querySelector('#game-hud')!;
    this.bind();
    this.setStars(save.totalStars);
    this.setMuted(save.state.muted);
    this.setNight(save.state.night);
  }

  private template() {
    return `
      <div id="fx" class="fx-layer" aria-hidden="true"></div>

      <section id="title-screen" class="title-screen" role="region" aria-label="欢迎来到莉莉兰梦幻儿童乐园">
        <div class="title-glow" aria-hidden="true"></div>
        <div class="title-petal p1" aria-hidden="true"></div>
        <div class="title-petal p2" aria-hidden="true"></div>
        <div class="title-petal p3" aria-hidden="true"></div>
        <div class="title-petal p4" aria-hidden="true"></div>
        <div class="title-star s1" aria-hidden="true">✦</div>
        <div class="title-star s2" aria-hidden="true">✦</div>
        <div class="title-star s3" aria-hidden="true">✧</div>
        <div class="title-content">
          <div class="eyebrow"><span aria-hidden="true">🐞</span> 莉莉兰的梦幻邀请 <span aria-hidden="true">🐝</span></div>
          <h1 class="logo"><span>莉莉兰</span></h1>
          <div class="logo-ribbon">梦幻儿童乐园</div>
          <p class="title-sub">和小虫虫们一起，跳进会发光的梦</p>
          <button id="btn-start" class="btn btn-play" type="button">
            <span class="btn-shine" aria-hidden="true"></span>
            ${icon('play', 26)}
            <b>开始探险</b>
          </button>
          <p class="title-foot">六座小游戏 · 没有广告 · 想玩多久都可以</p>
        </div>
      </section>

      <div id="hub-top" class="hub-top" role="banner" aria-label="乐园信息与设置">
        <div class="brand">
          <div class="brand-badge" aria-hidden="true">${icon('flower', 26)}</div>
          <div class="brand-text"><b>莉莉兰</b><span>梦幻儿童乐园</span></div>
        </div>
        <div class="top-actions">
          <div class="star-pill" aria-label="收集的星星" role="status" aria-live="polite">
            ${starIcon(20)}
            <span id="star-value">0</span>
          </div>
          <button id="btn-night" class="round-btn" type="button" aria-label="切换成夜晚" aria-pressed="false">
            ${icon('moon', 24)}
          </button>
          <button id="btn-stickers" class="round-btn" type="button" aria-label="打开贴纸簿">
            ${icon('book', 24)}
          </button>
          <button id="btn-mute" class="round-btn" type="button" aria-label="关闭声音" aria-pressed="false">
            ${icon('speaker', 24)}
          </button>
        </div>
      </div>

      <div id="hub-labels" class="hub-labels" role="region" aria-label="游乐屋"></div>

      <div id="hub-hint" class="hub-hint" role="region" aria-label="乐园小提示">
        <span class="hint-hand" aria-hidden="true">${icon('hand', 20)}</span>
        点一点小虫虫和游乐屋，逛逛莉莉兰
      </div>

      <div id="hub-dock" class="hub-dock" role="navigation" aria-label="选择小游戏">
        <div class="dock-inner">
          <div class="dock-label">今天想玩什么？</div>
          <div class="dock-row">
            ${GAMES.map(
              (g) => `
              <button class="dock-item" data-game="${g.id}" style="--c:${g.color};--c2:${g.color2};--cd:${g.deep};--cd2:${g.deep2};--soft:${g.soft}" type="button">
                <span class="dock-icon" aria-hidden="true">${icon(g.icon, 26)}</span>
                <span class="dock-name">${g.title}</span>
                <span class="dock-best" data-best="${g.id}" aria-hidden="true">${this.bestDots(g.id)}</span>
              </button>`,
            ).join('')}
          </div>
        </div>
      </div>

      <section id="game-screen" class="game-screen" aria-hidden="true" role="region" aria-label="小游戏" tabindex="-1">
        <div class="game-top">
          <button id="btn-back" class="round-btn back-btn" type="button" aria-label="回到乐园">
            ${icon('back', 26)}
          </button>
          <div class="game-heading">
            <span id="game-icon" class="game-heading-icon" aria-hidden="true"></span>
            <div>
              <h2 id="game-title">小游戏</h2>
              <p id="game-char">和好朋友们一起玩</p>
            </div>
          </div>
          <div class="game-top-right">
            <div id="game-stat" class="game-stat" role="status" aria-live="polite"></div>
            <button id="btn-game-mute" class="round-btn" type="button" aria-label="关闭声音" aria-pressed="false">
              ${icon('speaker', 22)}
            </button>
          </div>
        </div>
        <div id="game-hud" class="game-hud" role="region" aria-label="小游戏操作区"></div>
        <div id="game-intro" class="game-intro" role="dialog" aria-modal="true" aria-labelledby="intro-title">
          <div class="intro-card">
            <div class="intro-mascot" aria-hidden="true"></div>
            <div class="intro-chip"></div>
            <h2 class="intro-title" id="intro-title"></h2>
            <p class="intro-tagline"></p>
            <div class="howto-box">
              <span class="howto-label">怎么玩</span>
              <p class="intro-howto"></p>
            </div>
            <button class="btn intro-start" type="button">
              ${icon('play', 22)}
              <b>开始玩</b>
            </button>
          </div>
        </div>
        <div id="game-result" class="game-result" role="dialog" aria-modal="true" aria-labelledby="result-title">
          <div class="result-card">
            <div class="result-rays" aria-hidden="true"></div>
            <div class="result-mascot" aria-hidden="true"></div>
            <h2 class="result-title" id="result-title">太棒啦！</h2>
            <p class="result-message"></p>
            <div class="result-stars" role="img" aria-label="获得的星星"></div>
            <div class="result-stat"></div>
            <div class="result-sticker"></div>
            <div class="result-actions">
              <button class="btn btn-soft result-replay" type="button">
                ${icon('refresh', 20)}<b>再玩一次</b>
              </button>
              <button class="btn result-home" type="button">
                ${icon('home', 20)}<b>回乐园</b>
              </button>
            </div>
          </div>
        </div>
      </section>

      <div id="sticker-modal" class="modal">
        <div class="modal-backdrop"></div>
        <div class="modal-card sticker-book" role="dialog" aria-modal="true" aria-labelledby="sticker-title">
          <button class="round-btn modal-close" type="button" aria-label="关闭贴纸簿">${icon('close', 22)}</button>
          <div class="modal-head">
            <span class="modal-icon" aria-hidden="true">${icon('book', 30)}</span>
            <div><h2 id="sticker-title">我的贴纸簿</h2><p>每一次玩耍，都留下亮晶晶的回忆</p></div>
          </div>
          <div class="sticker-grid"></div>
          <div class="sticker-note">
            ${starIcon(18)} 星星是玩耍的纪念，不是分数。每一次尝试都很棒！
          </div>
        </div>
      </div>

      <div id="toast" class="toast" role="region" aria-label="消息提示" aria-live="polite" aria-atomic="true"></div>

      <div id="dialogue" class="dialogue" role="region" aria-label="小虫虫的悄悄话" aria-live="polite">
        <div class="dialogue-avatar" aria-hidden="true"></div>
        <div class="dialogue-body">
          <b class="dialogue-name"></b>
          <p class="dialogue-text"></p>
        </div>
      </div>

      <div id="portal" class="portal" aria-hidden="true"></div>
    `;
  }

  private bind() {
    this.root.querySelector('#btn-start')!.addEventListener('click', () => {
      audio.sfx('magic');
      this.hideTitle();
      audio
        .init()
        .catch(() => undefined)
        .then(() => this.actions.onStart());
    });
    this.root.querySelectorAll<HTMLButtonElement>('.dock-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.sfx('click');
        this.actions.onEnterGame(btn.dataset.game as GameId);
      });
    });
    this.root.querySelector('#btn-night')!.addEventListener('click', () => {
      audio.sfx('sparkle');
      this.actions.onToggleNight();
    });
    this.root.querySelector('#btn-stickers')!.addEventListener('click', () => {
      audio.sfx('click');
      this.actions.onOpenStickers();
    });
    this.root.querySelector('#btn-back')!.addEventListener('click', () => {
      audio.sfx('whoosh');
      this.actions.onHome();
    });
    this.root.querySelector('#btn-game-mute')!.addEventListener('click', () => {
      audio.sfx('click');
      this.actions.onToggleMute();
    });
    const mute = this.root.querySelector('#btn-mute') as HTMLButtonElement;
    mute.addEventListener('click', () => {
      audio.sfx('click');
      this.actions.onToggleMute();
    });
    this.muteBtns = [mute, this.root.querySelector('#btn-game-mute') as HTMLButtonElement];

    this.intro.querySelector('.intro-start')!.addEventListener('click', () => {
      audio.sfx('magic');
      this.hideIntro();
      this.introStart?.();
    });
    this.result.querySelector('.result-replay')!.addEventListener('click', () => {
      audio.sfx('click');
      this.hideResult();
      this.resultReplay?.();
    });
    this.result.querySelector('.result-home')!.addEventListener('click', () => {
      audio.sfx('whoosh');
      this.hideResult();
      this.resultHome?.();
    });
    this.stickerModal.querySelector('.modal-close')!.addEventListener('click', () => this.closeStickers());
    this.stickerModal.querySelector('.modal-backdrop')!.addEventListener('click', () => this.closeStickers());
    this.trapFocus(this.intro);
    this.trapFocus(this.result);
    this.trapFocus(this.stickerModal);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.stickerModal.classList.contains('show')) this.closeStickers();
      }
    });
  }

  private trapFocus(root: HTMLElement) {
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (active === first || !root.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    });
  }

  private focusSoon(el: HTMLElement | null) {
    if (!el) return;
    const attempt = (tries: number) => {
      if (!el.isConnected) return;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'visible' && el.getClientRects().length > 0) {
        el.focus({ preventScroll: true });
      } else if (tries > 0) {
        window.setTimeout(() => attempt(tries - 1), 60);
      }
    };
    requestAnimationFrame(() => attempt(8));
  }

  focusGame() {
    this.gameScreen.focus({ preventScroll: true });
  }

  focusHubItem(id?: GameId | null) {
    const el = (id && this.hubDock.querySelector<HTMLButtonElement>(`.dock-item[data-game="${id}"]`)) || this.hubDock.querySelector<HTMLButtonElement>('.dock-item');
    this.focusSoon(el);
  }

  bestDots(id: GameId) {
    const n = this.save.best(id);
    if (!n) return '';
    return Array.from({ length: n }, () => `<i>${starIcon(10)}</i>`).join('');
  }

  refreshDots() {
    this.root.querySelectorAll<HTMLElement>('[data-best]').forEach((el) => {
      el.innerHTML = this.bestDots(el.dataset.best as GameId);
    });
  }

  hideLoading() {
    const el = document.getElementById('loading');
    if (!el) return;
    el.classList.add('done');
    setTimeout(() => el.remove(), 900);
  }

  showTitle() {
    this.titleScreen.classList.remove('gone');
    this.titleScreen.style.display = '';
    this.root.dataset.mode = 'title';
  }

  hideTitle() {
    this.titleScreen.classList.add('gone');
    setTimeout(() => {
      if (this.titleScreen.classList.contains('gone')) this.titleScreen.style.display = 'none';
    }, 700);
  }

  showHub() {
    this.root.dataset.mode = 'hub';
    this.gameScreen.classList.remove('shown');
    this.gameScreen.setAttribute('aria-hidden', 'true');
    this.hubTop.classList.remove('hidden');
    this.hubDock.classList.remove('hidden');
    this.labelsEl.classList.remove('hidden');
    const hint = this.root.querySelector('#hub-hint') as HTMLElement;
    hint.classList.remove('hidden');
    this.hudRoot.innerHTML = '';
    this.setGameStat(null);
    this.hideDialogue();
    this.setStars(this.save.totalStars);
    this.refreshDots();
  }

  enterGame(meta: GameMeta) {
    this.root.dataset.mode = 'game';
    this.currentMeta = meta;
    this.root.style.setProperty('--accent', meta.color);
    this.root.style.setProperty('--accent2', meta.color2);
    this.root.style.setProperty('--deep', meta.deep);
    this.root.style.setProperty('--deep2', meta.deep2);
    this.root.style.setProperty('--soft', meta.soft);
    this.hubTop.classList.add('hidden');
    this.hubDock.classList.add('hidden');
    this.labelsEl.classList.add('hidden');
    (this.root.querySelector('#hub-hint') as HTMLElement).classList.add('hidden');
    this.gameTitle.textContent = meta.title;
    this.gameChar.textContent = `和${meta.character}一起玩`;
    this.gameIcon.innerHTML = icon(meta.icon, 24);
    this.gameStat.innerHTML = '';
    this.gameStat.style.display = 'none';
    this.hudRoot.innerHTML = '';
    this.gameScreen.classList.add('shown');
    this.gameScreen.setAttribute('aria-hidden', 'false');
    this.intro.classList.remove('show');
    this.result.classList.remove('show');
    this.hideDialogue();

    const card = this.intro.querySelector('.intro-card') as HTMLElement;
    (this.intro.querySelector('.intro-mascot') as HTMLElement).innerHTML = `<span>${bugFace[meta.bug]}</span>`;
    (this.intro.querySelector('.intro-chip') as HTMLElement).textContent = `${meta.character} · ${meta.title}`;
    (this.intro.querySelector('.intro-title') as HTMLElement).textContent = meta.title;
    (this.intro.querySelector('.intro-tagline') as HTMLElement).textContent = meta.tagline;
    (this.intro.querySelector('.intro-howto') as HTMLElement).textContent = meta.howTo;
    card.style.setProperty('--c', meta.color);
    card.style.setProperty('--c2', meta.color2);
    card.style.setProperty('--cd', meta.deep);
    card.style.setProperty('--cd2', meta.deep2);
    card.style.setProperty('--soft', meta.soft);
  }

  showIntro(cb: () => void) {
    this.introStart = cb;
    this.intro.classList.add('show');
    this.focusSoon(this.intro.querySelector<HTMLElement>('.intro-start'));
    // Play voice narration of the how-to text
    if (this.currentMeta) {
      audio.narrate(`intro_${this.currentMeta.id}`).catch(() => undefined);
    }
  }

  hideIntro() {
    const hadFocus = this.intro.contains(document.activeElement);
    this.intro.classList.remove('show');
    audio.stopNarration();
    if (hadFocus || document.activeElement === document.body) this.focusGame();
  }

  setGameStat(html: string | null) {
    if (!html) {
      this.gameStat.style.display = 'none';
      this.gameStat.innerHTML = '';
      return;
    }
    this.gameStat.style.display = 'flex';
    this.gameStat.innerHTML = html;
  }

  setStars(n: number) {
    this.starValue.textContent = String(n);
    const pill = this.starValue.closest('.star-pill');
    pill?.classList.remove('bump');
    void pill?.clientWidth;
    pill?.classList.add('bump');
  }

  setMuted(m: boolean) {
    this.muteBtns.forEach((b) => {
      b.innerHTML = icon(m ? 'mute' : 'speaker', b.id === 'btn-game-mute' ? 22 : 24);
      b.classList.toggle('muted', m);
      b.setAttribute('aria-label', m ? '打开声音' : '关闭声音');
      b.setAttribute('aria-pressed', String(m));
    });
  }

  setNight(n: boolean) {
    this.nightBtn.innerHTML = icon(n ? 'sun' : 'moon', 24);
    this.nightBtn.setAttribute('aria-label', n ? '切换成白天' : '切换成夜晚');
    this.nightBtn.setAttribute('aria-pressed', String(n));
  }

  gameToast(text: string, iconName?: string) {
    const el = this.toastEl;
    el.innerHTML = `${iconName ? icon(iconName, 18) : ''}<span>${text}</span>`;
    el.classList.add('show');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 1800);
  }

  toast(text: string, iconName?: string) {
    this.gameToast(text, iconName);
  }

  showResult(data: ResultData, onReplay: () => void, onHome: () => void) {
    this.resultReplay = onReplay;
    this.resultHome = onHome;
    (this.result.querySelector('.result-mascot') as HTMLElement).innerHTML = `<span>${data.meta.stickerEmoji}</span>`;
    (this.result.querySelector('.result-title') as HTMLElement).textContent =
      data.stars >= 3 ? '简直闪闪发光！' : data.stars === 2 ? '玩得真棒！' : '完成啦！';
    (this.result.querySelector('.result-message') as HTMLElement).textContent = data.message;
    const starsEl = this.result.querySelector('.result-stars') as HTMLElement;
    starsEl.setAttribute('aria-label', `获得 ${data.stars} 颗星星，共 3 颗`);
    starsEl.innerHTML = [0, 1, 2]
      .map(
        (i) =>
          `<span class="result-star ${i < data.stars ? 'won' : ''}" style="animation-delay:${0.15 + i * 0.14}s">${starIcon(46)}</span>`,
      )
      .join('');
    (this.result.querySelector('.result-stat') as HTMLElement).textContent = data.statText;
    const stickerEl = this.result.querySelector('.result-sticker') as HTMLElement;
    if (data.newSticker) {
      stickerEl.innerHTML = `<span class="new-sticker-badge">新贴纸</span><b>${data.meta.stickerEmoji} ${data.meta.stickerName}</b> 已放进贴纸簿`;
      stickerEl.classList.add('show');
    } else {
      stickerEl.innerHTML = `累计收集 ${starIcon(15)} ${data.totalStars} 颗星星`;
      stickerEl.classList.add('show');
    }
    this.result.classList.add('show');
    this.celebrate();
    audio.sfx('success');
    // Voice encouragement based on star count
    audio.narrate(`result_${Math.max(1, Math.min(3, data.stars))}`).catch(() => undefined);
    this.focusSoon(this.result.querySelector<HTMLElement>('.result-replay'));
  }

  hideResult() {
    this.result.classList.remove('show');
    audio.stopNarration();
  }

  openStickers() {
    const grid = this.stickerModal.querySelector('.sticker-grid') as HTMLElement;
    const unlocked = this.save.state.stickers;
    let count = 0;
    if (unlocked.length === GAMES.length) count = GAMES.length;
    grid.innerHTML =
      GAMES.map((g) => {
        const got = unlocked.includes(g.id);
        if (got) count++;
        const best = this.save.best(g.id);
        return `
          <div class="sticker-card ${got ? 'got' : 'locked'}" style="--c:${g.color};--c2:${g.color2}">
            <div class="sticker-art">${got ? g.stickerEmoji : icon('lock', 26)}</div>
            <b>${got ? g.stickerName : '还没有发现'}</b>
            <span>${got ? `和${g.character}的回忆` : '去乐园里找找看'}</span>
            <div class="sticker-stars">${[0, 1, 2].map((i) => `<i class="${i < best ? 'on' : ''}">${starIcon(13)}</i>`).join('')}</div>
          </div>`;
      }).join('') +
      `
        <div class="sticker-card special ${unlocked.length === GAMES.length ? 'got' : 'locked'}">
          <div class="sticker-art">${unlocked.length === GAMES.length ? '👑' : icon('lock', 26)}</div>
          <b>莉莉兰小主人</b>
          <span>${unlocked.length === GAMES.length ? '六位好朋友都认识你啦' : `收集全部 6 枚贴纸解锁`}</span>
          <div class="sticker-progress">${unlocked.length} / ${GAMES.length}</div>
        </div>`;
    this.stickerModal.classList.add('show');
    audio.sfx('sparkle');
    this.focusSoon(this.stickerModal.querySelector<HTMLElement>('.modal-close'));
  }

  closeStickers() {
    this.stickerModal.classList.remove('show');
    audio.sfx('click');
    const back = this.root.querySelector<HTMLElement>('#btn-stickers');
    if (back && back.getClientRects().length > 0) back.focus({ preventScroll: true });
  }

  say(name: string, text: string, bug: string, color: string) {
    const el = this.dialogueEl;
    (el.querySelector('.dialogue-avatar') as HTMLElement).textContent = bugFace[bug] ?? '🐞';
    (el.querySelector('.dialogue-avatar') as HTMLElement).style.background = color;
    (el.querySelector('.dialogue-name') as HTMLElement).textContent = name;
    (el.querySelector('.dialogue-text') as HTMLElement).textContent = text;
    el.classList.add('show');
    if (this.sayTimer) window.clearTimeout(this.sayTimer);
    this.sayTimer = window.setTimeout(() => this.hideDialogue(), 4600);
  }

  hideDialogue() {
    this.dialogueEl.classList.remove('show');
  }

  async portalOn(color: string) {
    this.portal.style.setProperty('--portal-c', color);
    this.portal.classList.add('cover');
    await wait(560);
  }

  async portalOff() {
    this.portal.classList.remove('cover');
    await wait(500);
  }

  celebrate() {
    const colors = ['#ff8fb8', '#ffd166', '#8fe3c8', '#8fd4ff', '#c3a5ff', '#ffb08a', '#fff5c8'];
    for (let i = 0; i < 46; i++) {
      const el = document.createElement('i');
      el.className = 'confetti';
      el.style.left = `${45 + Math.random() * 10}%`;
      el.style.top = `${38 + Math.random() * 8}%`;
      el.style.background = colors[Math.floor(Math.random() * colors.length)];
      el.style.setProperty('--tx', `${(Math.random() - 0.5) * 120}vw`);
      el.style.setProperty('--ty', `${-20 - Math.random() * 35}vh`);
      el.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
      el.style.animationDelay = `${Math.random() * 0.25}s`;
      el.style.borderRadius = Math.random() > 0.5 ? '50%' : '3px';
      this.fx.appendChild(el);
      setTimeout(() => el.remove(), 2600);
    }
  }

  sparkleAt(x: number, y: number, color = '#ffe58f') {
    for (let i = 0; i < 10; i++) {
      const el = document.createElement('i');
      el.className = 'spark';
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.background = color;
      const a = Math.random() * Math.PI * 2;
      const d = 20 + Math.random() * 60;
      el.style.setProperty('--sx', `${Math.cos(a) * d}px`);
      el.style.setProperty('--sy', `${Math.sin(a) * d}px`);
      this.fx.appendChild(el);
      setTimeout(() => el.remove(), 700);
    }
  }

  flash(color = '#fff3c4') {
    const el = document.createElement('div');
    el.className = 'screen-flash';
    el.style.background = `radial-gradient(circle at 50% 45%, ${color} 0%, transparent 65%)`;
    this.fx.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }
}
