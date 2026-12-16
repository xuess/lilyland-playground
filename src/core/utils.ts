export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => (v - a) / (b - a);
export const smoothstep = (t: number) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  t = clamp(t, 0, 1);
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const easeOutElastic = (t: number) => {
  const c4 = (2 * Math.PI) / 3;
  t = clamp(t, 0, 1);
  return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
};
export const damp = (current: number, target: number, lambda: number, dt: number) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

/** Frame-rate independent exponential damping for a Vector-like object. */
export const dampVec = (
  current: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  lambda: number,
  dt: number,
) => {
  const k = 1 - Math.exp(-lambda * dt);
  current.x += (target.x - current.x) * k;
  current.y += (target.y - current.y) * k;
  current.z += (target.z - current.z) * k;
};

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a: number, b: number) => Math.floor(rand(a, b + 1));
export const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p: number) => Math.random() < p;
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const nextFrame = () => new Promise<number>((r) => requestAnimationFrame(r));

export const shuffle = <T>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const deg = (d: number) => (d * Math.PI) / 180;

export const formatTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

export const isTouch = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Simple tween runner used across scenes. Returns a cancel function. */
export class Tweens {
  private list: {
    t: number;
    dur: number;
    delay: number;
    update: (v: number) => void;
    done?: () => void;
    ease: (t: number) => number;
  }[] = [];

  add(
    dur: number,
    update: (v: number) => void,
    opts: { delay?: number; ease?: (t: number) => number; done?: () => void } = {},
  ) {
    const item = {
      t: 0,
      dur: Math.max(0.0001, dur),
      delay: opts.delay ?? 0,
      update,
      done: opts.done,
      ease: opts.ease ?? easeInOutCubic,
    };
    this.list.push(item);
    return () => {
      const i = this.list.indexOf(item);
      if (i >= 0) this.list.splice(i, 1);
    };
  }

  update(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const it = this.list[i];
      if (it.delay > 0) {
        it.delay -= dt;
        continue;
      }
      it.t += dt;
      const p = clamp(it.t / it.dur, 0, 1);
      it.update(it.ease(p));
      if (p >= 1) {
        this.list.splice(i, 1);
        it.done?.();
      }
    }
  }

  clear() {
    this.list.length = 0;
  }
}

export const IS_TOUCH =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints ?? 0) > 1);

export const capDPR = (max = 2) =>
  Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, max);

/**
 * 2D 画布（涂鸦 / 拼图）在触屏上限制到 1.5 倍，整屏逐帧重绘的拼图更低。
 * 810×1080 的页面在 DPR 2 时画布接近 350 万像素，iPad 合成这么大的图层
 * 很容易掉帧，也会增加短暂黑屏的风险。
 */
export const capCanvasDPR = (max = 2, touchMax = 1.5) =>
  capDPR(IS_TOUCH ? Math.min(max, touchMax) : max);
