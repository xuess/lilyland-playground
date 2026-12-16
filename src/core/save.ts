import type { GameId } from '../data/games';

export interface SaveState {
  stars: Record<string, number>;
  stickers: string[];
  muted: boolean;
  night: boolean;
  build: unknown | null;
  visits: number;
  lastVisit: number;
}

const KEY = 'lilyland-dream-garden-v1';

const defaults = (): SaveState => ({
  stars: {},
  stickers: [],
  muted: false,
  night: false,
  build: null,
  visits: 0,
  lastVisit: 0,
});

export class Save {
  state: SaveState;

  constructor() {
    this.state = defaults();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.state = { ...defaults(), ...JSON.parse(raw) };
    } catch {
      /* private mode, ignore */
    }
    this.state.visits = (this.state.visits || 0) + 1;
    this.state.lastVisit = Date.now();
    this.flush();
  }

  flush() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state));
    } catch {
      /* ignore */
    }
  }

  get totalStars() {
    return Object.values(this.state.stars).reduce((a, b) => a + (b || 0), 0);
  }

  best(id: GameId) {
    return this.state.stars[id] || 0;
  }

  award(id: GameId, stars: number): { newBest: boolean; newSticker: boolean; total: number } {
    const prev = this.best(id);
    const capped = Math.max(1, Math.min(3, Math.round(stars)));
    const newBest = capped > prev;
    if (newBest) this.state.stars[id] = capped;
    const newSticker = !this.state.stickers.includes(id);
    if (newSticker) this.state.stickers.push(id);
    this.flush();
    return { newBest, newSticker, total: this.totalStars };
  }

  setMuted(m: boolean) {
    this.state.muted = m;
    this.flush();
  }

  setNight(n: boolean) {
    this.state.night = n;
    this.flush();
  }

  saveBuild(data: unknown) {
    this.state.build = data;
    this.flush();
  }

  reset() {
    this.state = defaults();
    this.flush();
  }
}
