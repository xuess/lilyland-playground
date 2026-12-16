import type { Game } from '../../core/stage';
import type { GameContext } from '../types';
import { audio } from '../../core/audio';
import { icon } from '../../ui/icons';
import { capCanvasDPR, clamp } from '../../core/utils';

type ToolId = 'rainbow' | 'star' | 'bubble' | 'flower' | 'eraser';

interface Stamp {
  x: number;
  y: number;
  r: number;
  rot: number;
  color: string;
}

interface Stroke {
  tool: ToolId;
  color: string;
  hue0: number;
  points: { x: number; y: number }[];
  stamps: Stamp[];
  width: number;
  len: number;
}

const TOOLS: { id: ToolId; name: string; icon: string }[] = [
  { id: 'rainbow', name: '彩虹笔', icon: 'brush' },
  { id: 'star', name: '星星笔', icon: 'sparkle' },
  { id: 'bubble', name: '泡泡笔', icon: 'bubble' },
  { id: 'flower', name: '小花笔', icon: 'flower' },
  { id: 'eraser', name: '橡皮擦', icon: 'eraser' },
];

const SWATCHES = ['magic', '#ff6fa8', '#ff9b4a', '#ffd23f', '#4fc98a', '#47b5ff', '#9b7bff'];
const SWATCH_NAMES = ['彩虹色', '粉色', '橙色', '黄色', '绿色', '蓝色', '紫色'];

const SPEECH = [
  '哇！这个颜色像糖果一样甜！',
  '再画一朵小花吧，粉宝帮你浇水～',
  '你画的线条在发光耶，好厉害！',
  '试试右边的小色球，换一种新颜色。',
  '画歪了也没关系，那是风在散步呀。',
  '粉宝也想钻进你的画里打个滚！',
  '点一点星星笔，下一场流星雨吧。',
];

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, points: number, rot: number, innerRatio = 0.45) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * innerRatio;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawStamp(ctx: CanvasRenderingContext2D, tool: ToolId, s: Stamp) {
  ctx.save();
  if (tool === 'star') {
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = s.color;
    starPath(ctx, 0, 0, s.r, 5, 0);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    starPath(ctx, -s.r * 0.18, -s.r * 0.2, s.r * 0.36, 4, 0.2, 0.35);
    ctx.fill();
  } else if (tool === 'bubble') {
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 10;
    const g = ctx.createRadialGradient(s.x - s.r * 0.35, s.y - s.r * 0.35, s.r * 0.08, s.x, s.y, s.r);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, hexA(s.color, 0.35));
    g.addColorStop(0.82, hexA(s.color, 0.22));
    g.addColorStop(1, hexA(s.color, 0.68));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = hexA(s.color, 0.85);
    ctx.lineWidth = Math.max(1.4, s.r * 0.1);
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r - ctx.lineWidth * 0.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(s.x - s.r * 0.34, s.y - s.r * 0.36, s.r * 0.22, s.r * 0.13, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(s.x + s.r * 0.32, s.y + s.r * 0.25, s.r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  } else if (tool === 'flower') {
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 8;
    const petals = 5;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * s.r * 0.62, Math.sin(a) * s.r * 0.62, s.r * 0.5, s.r * 0.32, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(0, 0, s.r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(-s.r * 0.08, -s.r * 0.08, s.r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function hexA(hex: string, a: number) {
  if (!hex.startsWith('#')) return hex;
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export class DrawGame implements Game {
  private ctx: GameContext;
  private wrapper: HTMLDivElement;
  private bg: HTMLCanvasElement;
  private canvas: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private dctx: CanvasRenderingContext2D;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private started = false;
  private finished = false;
  private tool: ToolId = 'rainbow';
  private color = 'magic';
  private strokes: Stroke[] = [];
  private redoStrokes: Stroke[] | null = null;
  private activeStroke: Stroke | null = null;
  private activePointer: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private stampAcc = 0;
  private hue = Math.random() * 360;
  private stampHue = Math.random() * 360;
  private clearArmed = false;
  private clearTimer = 0;
  private speechTimer = 0;
  private speechIndex = 0;
  private speechEl: HTMLElement;
  private hudEl: HTMLElement;
  private toolbar: HTMLElement;
  private clearBtn: HTMLButtonElement;
  private totalStrokes = 0;
  private toolTimers: number[] = [];

  constructor(ctx: GameContext) {
    this.ctx = ctx;
    this.wrapper = document.createElement('div');
    this.wrapper.className = 'draw-stage';
    this.bg = document.createElement('canvas');
    this.canvas = document.createElement('canvas');
    this.bg.className = 'draw-bg';
    this.canvas.className = 'draw-ink';
    this.canvas.setAttribute('role', 'application');
    this.canvas.setAttribute('aria-label', '彩虹涂鸦画布：用手指或鼠标在这里画画，右侧色球选颜色，下方工具栏选画笔、撤销、保存或完成');
    this.wrapper.appendChild(this.bg);
    this.wrapper.appendChild(this.canvas);
    document.getElementById('game-layer')!.appendChild(this.wrapper);
    this.bctx = this.bg.getContext('2d')!;
    this.dctx = this.canvas.getContext('2d')!;

    const hud = document.createElement('div');
    hud.className = 'draw-hud';
    hud.innerHTML = `
      <div class="draw-colors" role="group" aria-label="选择颜色">
        ${SWATCHES.map(
          (c, i) =>
            `<button class="draw-swatch ${c === 'magic' ? 'magic active' : ''}" data-color="${c}" type="button" aria-label="${SWATCH_NAMES[i]}" aria-pressed="${c === 'magic' ? 'true' : 'false'}" ${c === 'magic' ? '' : `style="background:${c}"`}></button>`,
        ).join('')}
      </div>
      <div class="draw-speech" aria-hidden="true">${SPEECH[0]}</div>
      <div class="draw-toolbar" role="toolbar" aria-label="画笔工具">
        ${TOOLS.map(
          (t) =>
            `<button class="draw-tool ${t.id === 'rainbow' ? 'active' : ''}" data-tool="${t.id}" type="button" aria-pressed="${t.id === 'rainbow' ? 'true' : 'false'}">${icon(t.icon, 22)}<span>${t.name}</span></button>`,
        ).join('')}
        <span class="draw-sep"></span>
        <button class="draw-tool draw-action" data-action="undo" type="button">${icon('undo', 22)}<span>撤销</span></button>
        <button class="draw-tool draw-action" data-action="clear" type="button">${icon('trash', 22)}<span>清空</span></button>
        <button class="draw-tool draw-action" data-action="save" type="button">${icon('download', 22)}<span>保存</span></button>
        <button class="draw-finish" data-action="finish" type="button">${icon('check', 20)}<span>画好啦</span></button>
      </div>
    `;
    ctx.ui.hudRoot.appendChild(hud);
    this.hudEl = hud;
    this.toolbar = hud.querySelector('.draw-toolbar') as HTMLElement;
    this.speechEl = hud.querySelector('.draw-speech') as HTMLElement;
    this.clearBtn = hud.querySelector('[data-action="clear"]') as HTMLButtonElement;

    hud.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!target) return;
      if (target.dataset.tool) {
        this.setTool(target.dataset.tool as ToolId);
      } else if (target.dataset.color) {
        this.setColor(target.dataset.color);
      } else if (target.dataset.action) {
        const action = target.dataset.action;
        if (action === 'undo') this.undo();
        else if (action === 'clear') this.clear();
        else if (action === 'save') this.save();
        else if (action === 'finish') this.finish();
      }
    });

    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onUp);
    this.canvas.addEventListener('pointerleave', this.onLeave);

    this.resize(window.innerWidth, window.innerHeight);
    this.ctx.ui.setGameStat(
      `<span class="stat-item"><span class="stat-dew">${icon('brush', 17)}</span> 想画什么都可以</span>`,
    );
  }

  start() {
    if (this.started) return;
    this.started = true;
    audio.sfx('magic');
    this.speak(0);
    this.ctx.ui.gameToast('选一支喜欢的画笔，开始画吧！', 'brush');
  }

  private setTool(id: ToolId) {
    if (this.finished) return;
    this.tool = id;
    audio.sfx('click');
    this.hudEl.querySelectorAll<HTMLButtonElement>('.draw-tool[data-tool]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === id);
      b.setAttribute('aria-pressed', String(b.dataset.tool === id));
    });
    this.btnPulse();
    this.canvas.style.cursor = id === 'eraser' ? 'cell' : 'crosshair';
    this.speakNext();
  }

  private setColor(c: string) {
    if (this.finished) return;
    this.color = c;
    audio.sfx('bubble');
    this.hudEl.querySelectorAll<HTMLButtonElement>('.draw-swatch').forEach((b) => {
      b.classList.toggle('active', b.dataset.color === c);
      b.setAttribute('aria-pressed', String(b.dataset.color === c));
    });
  }

  private btnPulse() {
    this.toolbar.classList.remove('pulse');
    void this.toolbar.offsetWidth;
    this.toolbar.classList.add('pulse');
  }

  private speak(index: number) {
    this.speechIndex = index % SPEECH.length;
    this.speechEl.textContent = SPEECH[this.speechIndex];
    this.speechEl.classList.add('show');
    window.clearTimeout(this.speechTimer);
    this.speechTimer = window.setTimeout(() => this.speechEl.classList.remove('show'), 3600);
  }

  private speakNext() {
    if (Math.random() < 0.45) return;
    this.speechEl.classList.remove('show');
    this.speak(this.speechIndex + 1 + Math.floor(Math.random() * 2));
  }

  private colorForStamp() {
    this.stampHue = (this.stampHue + 47) % 360;
    if (this.color === 'magic') return `hsl(${this.stampHue.toFixed(0)} 88% 64%)`;
    return this.color;
  }

  private stampAt(x: number, y: number, stroke: Stroke, rBase: number, rVar: number) {
    const r = rBase + Math.random() * rVar;
    const stamp: Stamp = {
      x,
      y,
      r,
      rot: Math.random() * Math.PI * 2,
      color: this.colorForStamp(),
    };
    stroke.stamps.push(stamp);
    this.dctx.save();
    this.dctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    drawStamp(this.dctx, stroke.tool, stamp);
    this.dctx.restore();
  }

  private drawRainbowSeg(x0: number, y0: number, x1: number, y1: number, stroke: Stroke, dist: number) {
    const ctx = this.dctx;
    const hue = (stroke.hue0 + dist * 2.6) % 360;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = `hsl(${hue} 88% 64%)`;
    ctx.shadowColor = `hsl(${hue} 95% 62%)`;
    ctx.shadowBlur = 12;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `hsla(${hue} 100% 86% / 0.55)`;
    ctx.lineWidth = stroke.width * 0.28;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  private drawEraserSeg(x0: number, y0: number, x1: number, y1: number, width: number) {
    const ctx = this.dctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  private pos(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private canDraw() {
    return this.started && !this.finished;
  }

  private onDown = (e: PointerEvent) => {
    if (!this.canDraw() || this.activePointer !== null) return;
    e.preventDefault();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.activePointer = e.pointerId;
    const { x, y } = this.pos(e);
    this.lastX = x;
    this.lastY = y;
    this.stampAcc = 0;
    this.hue = Math.random() * 360;
    const stroke: Stroke = {
      tool: this.tool,
      color: this.color,
      hue0: this.hue,
      points: [{ x, y }],
      stamps: [],
      width: 17,
      len: 0,
    };
    this.activeStroke = stroke;
    this.strokes.push(stroke);
    this.redoStrokes = null;
    this.totalStrokes++;

    const ctx = this.dctx;
    if (this.tool === 'rainbow') {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = `hsl(${this.hue} 88% 64%)`;
      ctx.shadowColor = `hsl(${this.hue} 95% 62%)`;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(x, y, stroke.width / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (this.tool === 'eraser') {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const r = this.tool === 'star' ? 13 : this.tool === 'bubble' ? 17 : 16;
      this.stampAt(x, y, stroke, r, 6);
    }
    audio.sfx('paint');
    this.ctx.ui.sparkleAt(e.clientX, e.clientY, this.tool === 'eraser' ? '#ffffff' : '#ffe58f');
    if (this.totalStrokes % 3 === 1) this.speakNext();
  };

  private onMove = (e: PointerEvent) => {
    if (this.activePointer !== e.pointerId || !this.activeStroke) return;
    e.preventDefault();
    const { x, y } = this.pos(e);
    const dx = x - this.lastX;
    const dy = y - this.lastY;
    const d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    const stroke = this.activeStroke;
    const steps = Math.max(1, Math.ceil(d / 4));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = this.lastX + dx * t;
      const py = this.lastY + dy * t;
      const prev = stroke.points[stroke.points.length - 1];
      if (stroke.tool === 'rainbow') {
        const stepLen = Math.hypot(px - prev.x, py - prev.y);
        this.drawRainbowSeg(prev.x, prev.y, px, py, stroke, stroke.len);
        stroke.len += stepLen;
        stroke.points.push({ x: px, y: py });
      } else if (stroke.tool === 'eraser') {
        this.drawEraserSeg(prev.x, prev.y, px, py, stroke.width + 17);
        stroke.points.push({ x: px, y: py });
      } else {
        this.stampAcc += Math.hypot(px - prev.x, py - prev.y);
        const spacing = stroke.tool === 'star' ? 34 : stroke.tool === 'bubble' ? 44 : 48;
        if (this.stampAcc >= spacing) {
          this.stampAcc = 0;
          const rBase = stroke.tool === 'star' ? (i % 3 === 0 ? 12 : 9) : stroke.tool === 'bubble' ? 13 : 15;
          this.stampAt(px, py, stroke, rBase, 7);
          stroke.points.push({ x: px, y: py });
          audio.sfx('paint');
        }
      }
    }
    this.lastX = x;
    this.lastY = y;
  };

  private totalLen(stroke: Stroke) {
    let len = 0;
    for (let i = 1; i < stroke.points.length; i++) {
      len += Math.hypot(stroke.points[i].x - stroke.points[i - 1].x, stroke.points[i].y - stroke.points[i - 1].y);
    }
    return len;
  }

  private onUp = (e: PointerEvent) => {
    if (this.activePointer !== e.pointerId) return;
    this.activePointer = null;
    this.activeStroke = null;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  private onLeave = () => {
    /* pointer capture handles leaving; nothing to do */
  };

  private redrawAll() {
    const ctx = this.dctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.restore();
    for (const stroke of this.strokes) {
      if (stroke.tool === 'rainbow' || stroke.tool === 'eraser') {
        const pts = stroke.points;
        if (pts.length === 1) {
          if (stroke.tool === 'rainbow') {
            ctx.save();
            ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            ctx.fillStyle = `hsl(${stroke.hue0} 88% 64%)`;
            ctx.beginPath();
            ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          continue;
        }
        let dist = 0;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1];
          const b = pts[i];
          dist += Math.hypot(b.x - a.x, b.y - a.y);
          if (stroke.tool === 'rainbow') {
            this.drawRainbowSeg(a.x, a.y, b.x, b.y, stroke, dist);
          } else {
            this.drawEraserSeg(a.x, a.y, b.x, b.y, stroke.width + 17);
          }
        }
      } else {
        ctx.save();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        for (const s of stroke.stamps) drawStamp(ctx, stroke.tool, s);
        ctx.restore();
      }
    }
  }

  private undo() {
    if (this.finished) return;
    if (!this.strokes.length && this.redoStrokes) {
      this.strokes = this.redoStrokes;
      this.redoStrokes = null;
      this.redrawAll();
      audio.sfx('whoosh');
      this.btnPulse();
      return;
    }
    if (!this.strokes.length) {
      this.toolbar.classList.remove('wiggle');
      void this.toolbar.offsetWidth;
      this.toolbar.classList.add('wiggle');
      audio.sfx('error');
      return;
    }
    this.strokes.pop();
    this.redrawAll();
    audio.sfx('whoosh');
    this.btnPulse();
  }

  private clear() {
    if (this.finished) return;
    if (!this.strokes.length) {
      this.toolbar.classList.remove('wiggle');
      void this.toolbar.offsetWidth;
      this.toolbar.classList.add('wiggle');
      return;
    }
    if (!this.clearArmed) {
      this.clearArmed = true;
      this.clearBtn.classList.add('armed');
      this.ctx.ui.gameToast('再点一次“清空”，画布就会变干净（可以撤销哦）', 'trash');
      audio.sfx('click');
      window.clearTimeout(this.clearTimer);
      this.clearTimer = window.setTimeout(() => {
        this.clearArmed = false;
        this.clearBtn.classList.remove('armed');
      }, 2600);
      return;
    }
    this.clearArmed = false;
    this.clearBtn.classList.remove('armed');
    this.redoStrokes = this.strokes;
    this.strokes = [];
    this.redrawAll();
    audio.sfx('magic');
    this.ctx.ui.sparkleAt(this.w / 2, this.h / 2, '#bfeaff');
    this.ctx.ui.gameToast('画布变干净啦，点“撤销”还能找回来', 'sparkle');
  }

  private save() {
    if (this.finished) return;
    const out = document.createElement('canvas');
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    const octx = out.getContext('2d')!;
    octx.drawImage(this.bg, 0, 0);
    octx.drawImage(this.canvas, 0, 0);
    try {
      const link = document.createElement('a');
      link.download = `莉莉兰小画家-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = out.toDataURL('image/png');
      document.body.appendChild(link);
      link.click();
      link.remove();
      audio.sfx('chime');
      this.ctx.ui.gameToast('画作已经保存到你的小盒子里啦！', 'download');
      this.ctx.ui.flash('#fff3c9');
    } catch {
      this.ctx.ui.gameToast('保存没有成功，可以试试截屏留念哦', 'heart');
    }
  }

  private finish() {
    if (this.finished) return;
    if (!this.started) return;
    if (!this.strokes.length && this.totalStrokes === 0) {
      this.toolbar.classList.remove('wiggle');
      void this.toolbar.offsetWidth;
      this.toolbar.classList.add('wiggle');
      this.ctx.ui.gameToast('先在纸上画一笔吧，粉宝在看着呢！', 'brush');
      audio.sfx('error');
      return;
    }
    this.finished = true;
    this.audioFinish();
    const colors = new Set<string>();
    this.strokes.forEach((s) => {
      if (s.stamps.length) s.stamps.forEach((st) => colors.add(st.color));
      else colors.add(`hsl(${Math.round(s.hue0 / 30) * 30} 88% 64%)`);
    });
    const starCount = this.strokes.length >= 3 ? 3 : 2;
    window.setTimeout(() => {
      this.ctx.onFinish({
        stars: starCount,
        message:
          starCount === 3
            ? '粉宝把你的画挂在了花园最高的花瓣上，路过的小蝴蝶都看呆啦！'
            : '第一幅作品闪闪发光，粉宝已经把它贴在自己的小壳上啦！',
        statText: `画了 ${this.totalStrokes} 笔  ·  用到了 ${Math.max(1, colors.size)} 种颜色`,
      });
    }, 420);
  }

  private audioFinish() {
    audio.sfx('magic');
  }

  update(_dt: number, _t: number) {
    /* drawing happens on pointer events */
  }

  render() {
    /* 2D canvas */
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.dpr = capCanvasDPR(2);
    this.bg.width = Math.round(w * this.dpr);
    this.bg.height = Math.round(h * this.dpr);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.bctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.dctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawBackground();
    this.redrawAll();
  }

  private drawBackground() {
    const ctx = this.bctx;
    const w = this.w;
    const h = this.h;
    if (!w || !h) return;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // dreamy sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#ffe0f0');
    sky.addColorStop(0.42, '#fff1df');
    sky.addColorStop(0.78, '#e4f8ee');
    sky.addColorStop(1, '#d5f3e8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // sun glow
    const sun = ctx.createRadialGradient(w * 0.78, h * 0.18, 0, w * 0.78, h * 0.18, Math.min(w, h) * 0.55);
    sun.addColorStop(0, 'rgba(255, 244, 190, 0.85)');
    sun.addColorStop(0.4, 'rgba(255, 226, 200, 0.28)');
    sun.addColorStop(1, 'rgba(255, 226, 200, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, w, h);

    // soft clouds
    const cloud = (cx: number, cy: number, s: number, a: number) => {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      const blobs: [number, number, number][] = [
        [0, 0, 42],
        [46, -16, 54],
        [102, 2, 38],
        [56, 18, 46],
        [-44, 14, 30],
      ];
      for (const [x, y, r] of blobs) {
        ctx.beginPath();
        ctx.arc(cx + x * s, cy + y * s, r * s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    cloud(w * 0.1, h * 0.16, Math.min(1.1, w / 1200), 0.6);
    cloud(w * 0.86, h * 0.27, Math.min(0.9, w / 1400), 0.5);
    cloud(w * 0.52, h * 0.1, 0.6, 0.35);

    // rolling garden hills at the bottom
    ctx.fillStyle = 'rgba(146, 220, 168, 0.75)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) {
      const y = h - 70 - Math.sin(x / w * Math.PI * 2.3 + 0.4) * 24 - Math.sin(x / w * 9) * 5;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(110, 198, 144, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) {
      const y = h - 34 - Math.sin(x / w * Math.PI * 3 + 2) * 16;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // decorative giant flowers on the edges
    const decoFlower = (cx: number, cy: number, r: number, color: string, rot: number) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.46, r * 0.3, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffe17d';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    const decoLeaf = (cx: number, cy: number, len: number, rot: number, color: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, -len / 2, len * 0.26, len * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -len * 0.9);
      ctx.stroke();
      ctx.restore();
    };
    decoLeaf(-14, h - 40, 190, 0.5, '#7fd197');
    decoLeaf(w + 12, h - 30, 210, -0.45, '#72c58e');
    decoFlower(w - 46, h - 92, 52, '#ff9fc8', 0.3);
    decoFlower(56, h - 34, 40, '#ffc66e', -0.2);
    decoFlower(w - 110, 44, 30, '#c7a8ff', 0.5);
    decoFlower(34, 58, 28, '#9fdfff', -0.3);

    // paper sheet
    const short = h < 560;
    const mobile = w < 720 || short;
    const left = mobile ? 9 : Math.max(44, w * 0.06);
    const right = w - left;
    const top = mobile ? (short ? 60 : 66) : 86;
    const bottom = h - (mobile ? (short ? 96 : 154) : 118);
    ctx.save();
    ctx.shadowColor = 'rgba(95, 60, 115, 0.16)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(255, 253, 247, 0.8)';
    roundRect(ctx, left, top, right - left, bottom - top, mobile ? 24 : 32);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 4;
    roundRect(ctx, left, top, right - left, bottom - top, mobile ? 24 : 32);
    ctx.stroke();
    ctx.setLineDash([8, 9]);
    ctx.strokeStyle = 'rgba(162, 120, 178, 0.23)';
    ctx.lineWidth = 2;
    roundRect(ctx, left + 12, top + 12, right - left - 24, bottom - top - 24, mobile ? 18 : 24);
    ctx.stroke();
    ctx.restore();

    // cute worm mascot peeking from bottom-left on larger screens
    if (w >= 900 && h >= 600) {
      this.drawWorm(ctx, 88, h - 132);
    }

    // tiny corner doodles
    this.drawMiniDoodles(ctx, left, top, right, bottom);
    ctx.restore();
  }

  private drawMiniDoodles(ctx: CanvasRenderingContext2D, left: number, top: number, right: number, bottom: number) {
    ctx.save();
    ctx.font = '700 12px "Yuanti SC", "PingFang SC", sans-serif';
    ctx.fillStyle = 'rgba(154, 124, 165, 0.6)';
    ctx.textAlign = 'center';
    ctx.fillText('· 在这里画下你心里的莉莉兰 ·', (left + right) / 2, bottom - 20);
    ctx.restore();
  }

  private drawWorm(ctx: CanvasRenderingContext2D, cx: number, baseY: number) {
    ctx.save();
    const segs = [
      [0, 0, 22, '#ff9ec4'],
      [-6, -26, 24, '#ffa8cb'],
      [4, -54, 25, '#ffb2d1'],
      [-3, -83, 26, '#ffaccd'],
      [2, -113, 30, '#ffa3c8'],
    ] as [number, number, number, string][];
    // shadow
    ctx.fillStyle = 'rgba(120, 80, 130, 0.14)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 22, 52, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const [dx, dy, r, c] of segs) {
      ctx.fillStyle = c;
      ctx.strokeStyle = '#4c3358';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx + dx, baseY + dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // head face
    const hx = cx + 2;
    const hy = baseY - 113;
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#fffdf8';
      ctx.strokeStyle = '#4c3358';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx + sx * 10, hy - 2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4c3358';
      ctx.beginPath();
      ctx.arc(hx + sx * 10 + 1, hy - 1, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(hx + sx * 10 + 2.5, hy - 3, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#4c3358';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(hx, hy + 7, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    // cheeks
    ctx.fillStyle = 'rgba(255, 110, 150, 0.45)';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(hx + sx * 20, hy + 7, 6, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // sprout
    ctx.strokeStyle = '#5fb673';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hx + 1, hy - 28);
    ctx.lineTo(hx + 2, hy - 46);
    ctx.stroke();
    ctx.fillStyle = '#7fd18a';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(hx + 2 + sx * 12, hy - 50, 13, 6, sx * -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // paintbrush in hand
    ctx.save();
    ctx.translate(cx + 34, baseY - 52);
    ctx.rotate(-0.55);
    ctx.fillStyle = '#c58d5f';
    ctx.strokeStyle = '#4c3358';
    ctx.lineWidth = 2.5;
    roundRect(ctx, -4, -34, 8, 52, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    roundRect(ctx, -6, 16, 12, 12, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ff7fa9';
    ctx.beginPath();
    ctx.moveTo(-6, 28);
    ctx.quadraticCurveTo(-9, 44, 0, 48);
    ctx.quadraticCurveTo(9, 44, 6, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    this.canvas.removeEventListener('pointerleave', this.onLeave);
    window.clearTimeout(this.clearTimer);
    window.clearTimeout(this.speechTimer);
    this.toolTimers.forEach((id) => window.clearTimeout(id));
    this.wrapper.remove();
    this.ctx.ui.hudRoot.innerHTML = '';
    this.ctx.ui.setGameStat(null);
  }
}

void clamp;
