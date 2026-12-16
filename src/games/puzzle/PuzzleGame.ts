import type { Game } from '../../core/stage';
import type { GameContext } from '../types';
import { audio } from '../../core/audio';
import { icon } from '../../ui/icons';
import { capCanvasDPR, clamp, easeOutBack, easeOutCubic, lerp } from '../../core/utils';

const ART_SIZE = 800;

interface LevelDef {
  key: string;
  name: string;
  cols: number;
  rows: number;
  dots: string;
  maxCell: number;
}

const LEVELS: LevelDef[] = [
  { key: 'butterfly', name: '彩窗蝴蝶', cols: 2, rows: 2, dots: '4 块', maxCell: 270 },
  { key: 'garden', name: '月光花园', cols: 3, rows: 2, dots: '6 块', maxCell: 225 },
  { key: 'treehouse', name: '彩虹树屋', cols: 3, rows: 3, dots: '9 块', maxCell: 195 },
];

const LEVEL_MESSAGES = [
  '彩窗蝴蝶扇了扇翅膀，整座月光亭都亮起来啦！',
  '月光花园的小灯一盏盏亮起，蘑菇们都在为你鼓掌！',
  '最后一块玻璃归位，彩虹树屋完整啦，卷卷开心地转了个圈！',
];

let nextPuzzleLevel = 0;

interface Piece {
  id: number;
  r: number;
  c: number;
  sx: number; // art source x
  sy: number;
  slotX: number;
  slotY: number;
  homeX: number;
  homeY: number;
  trayCell: number;
  x: number;
  y: number;
  placed: boolean;
  dragging: boolean;
  anim: { fromX: number; fromY: number; toX: number; toY: number; t: number; dur: number; done?: () => void } | null;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  shape: 'star' | 'dot';
}

// ------------------------------------------------------------------
// Canvas art helpers
// ------------------------------------------------------------------

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function lin(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function rad(ctx: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, stops: [number, string][]) {
  const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

function lead(ctx: CanvasRenderingContext2D, w = 10, color = '#2a1840') {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function sparkleShape(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr2 = i % 2 === 0 ? r : r * 0.32;
    const px = x + Math.cos(a) * rr2;
    const py = y + Math.sin(a) * rr2;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function flowerShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  petals: number,
  petalA: string,
  petalB: string,
  centerA = '#ffe58a',
  centerB = '#f2a33c',
  outline = 6,
) {
  ctx.save();
  ctx.translate(x, y);
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.rotate((i / petals) * Math.PI * 2);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.62, r * 0.44, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = lin(ctx, -r * 0.4, -r, r * 0.4, 0, [
      [0, petalA],
      [1, petalB],
    ]);
    ctx.fill();
    lead(ctx, outline);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = rad(ctx, -r * 0.1, -r * 0.1, 1, r * 0.36, [
    [0, '#fff8d6'],
    [0.55, centerA],
    [1, centerB],
  ]);
  ctx.fill();
  lead(ctx, outline);
  ctx.restore();
}

function frame(ctx: CanvasRenderingContext2D) {
  ctx.save();
  rr(ctx, 14, 14, 772, 772, 34);
  ctx.strokeStyle = lin(ctx, 0, 0, 800, 800, [
    [0, '#ffe9ae'],
    [0.5, '#ffc46b'],
    [1, '#ff9ecb'],
  ]);
  ctx.lineWidth = 14;
  ctx.stroke();
  rr(ctx, 28, 28, 744, 744, 26);
  ctx.strokeStyle = 'rgba(255, 250, 232, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function starField(ctx: CanvasRenderingContext2D, count: number, seed = 1) {
  let s = seed * 9301 + 49297;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < count; i++) {
    const x = 30 + rnd() * 740;
    const y = 30 + rnd() * 430;
    const r = 1.5 + rnd() * 3.5;
    ctx.fillStyle = rnd() > 0.5 ? '#fff6cf' : '#ffd6f2';
    ctx.globalAlpha = 0.4 + rnd() * 0.55;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------
// Level artwork
// ------------------------------------------------------------------

function drawButterflyArt(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = lin(ctx, 0, 0, 800, 800, [
    [0, '#2a1b63'],
    [0.5, '#56339a'],
    [1, '#2a2668'],
  ]);
  ctx.fillRect(0, 0, 800, 800);

  // rose window glow + rings
  const cx = 400;
  const cy = 405;
  ctx.fillStyle = rad(ctx, cx, cy, 20, 420, [
    [0, 'rgba(255, 170, 220, 0.5)'],
    [0.45, 'rgba(140, 190, 255, 0.18)'],
    [1, 'rgba(30, 18, 70, 0)'],
  ]);
  ctx.fillRect(0, 0, 800, 800);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 130, cy + Math.sin(a) * 130);
    ctx.lineTo(cx + Math.cos(a) * 420, cy + Math.sin(a) * 420);
    ctx.strokeStyle = i % 2 ? 'rgba(255, 222, 170, 0.22)' : 'rgba(35, 18, 70, 0.55)';
    ctx.lineWidth = i % 2 ? 5 : 12;
    ctx.stroke();
  }
  const rings: [number, string, number][] = [
    [370, 'rgba(255, 190, 230, 0.35)', 24],
    [332, 'rgba(255, 228, 158, 0.45)', 16],
    [292, 'rgba(150, 228, 255, 0.32)', 20],
  ];
  for (const [r, color, w] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
    ctx.strokeStyle = '#22143f';
    ctx.lineWidth = 7;
    ctx.stroke();
  }
  // stained glass arcs around rim
  const arcCols = ['#ff89c8', '#ffd166', '#8fe8ff', '#c2a4ff', '#8ff0c4'];
  for (let i = 0; i < 10; i++) {
    const a0 = (i / 10) * Math.PI * 2 + 0.12;
    const a1 = ((i + 1) / 10) * Math.PI * 2 - 0.12;
    ctx.beginPath();
    ctx.arc(cx, cy, 390, a0, a1);
    ctx.arc(cx, cy, 344, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = arcCols[i % arcCols.length];
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    lead(ctx, 7);
  }
  starField(ctx, 46, 3);

  // ---- butterfly wings ----
  const wingColors = {
    upper: [
      [0, '#ffd0ec'],
      [0.45, '#ff77bc'],
      [1, '#c6429d'],
    ] as [number, string][],
    lower: [
      [0, '#c8f7ff'],
      [0.45, '#5fcbff'],
      [1, '#5b72ea'],
    ] as [number, string][],
  };

  for (const s of [-1, 1] as const) {
    // upper wing
    const upper = new Path2D();
    upper.moveTo(cx, 380);
    upper.bezierCurveTo(cx + s * 80, 305, cx + s * 250, 180, cx + s * 338, 245);
    upper.bezierCurveTo(cx + s * 390, 292, cx + s * 342, 410, cx + s * 268, 430);
    upper.bezierCurveTo(cx + s * 190, 452, cx + s * 90, 438, cx, 404);
    upper.closePath();
    ctx.fillStyle = lin(ctx, cx, 200, cx + s * 340, 440, wingColors.upper);
    ctx.fill(upper);
    ctx.save();
    ctx.clip(upper);
    // coloured glass cells
    const cellGrad = rad(ctx, cx + s * 245, 315, 6, 72, [
      [0, '#fff8cc'],
      [0.5, '#ffd05c'],
      [1, '#ff8e56'],
    ]);
    ctx.fillStyle = cellGrad;
    ctx.beginPath();
    ctx.arc(cx + s * 246, 312, 70, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 9);
    ctx.fillStyle = rad(ctx, cx + s * 150, 262, 2, 42, [
      [0, '#e6ffff'],
      [1, '#6fd4ff'],
    ]);
    ctx.beginPath();
    ctx.arc(cx + s * 152, 262, 40, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 8);
    ctx.fillStyle = rad(ctx, cx + s * 118, 378, 2, 36, [
      [0, '#fff4fb'],
      [1, '#c88aff'],
    ]);
    ctx.beginPath();
    ctx.arc(cx + s * 120, 376, 34, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 8);
    ctx.fillStyle = rad(ctx, cx + s * 322, 372, 2, 30, [
      [0, '#f0ffff'],
      [1, '#8f7bff'],
    ]);
    ctx.beginPath();
    ctx.arc(cx + s * 322, 372, 28, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 7);
    // curved leaded vein
    ctx.beginPath();
    ctx.moveTo(cx + s * 30, 398);
    ctx.quadraticCurveTo(cx + s * 140, 360, cx + s * 304, 262);
    lead(ctx, 8);
    // small jewel dots
    for (const [dx, dy, rr2, col] of [
      [200, 395, 10, '#fff2b8'],
      [290, 280, 9, '#ffffff'],
      [70, 330, 8, '#ffe08a'],
    ] as [number, number, number, string][]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx + s * dx, dy, rr2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.stroke(upper);
    ctx.strokeStyle = '#2a1840';
    ctx.lineWidth = 16;
    ctx.stroke(upper);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke(upper);

    // lower wing
    const lower = new Path2D();
    lower.moveTo(cx, 406);
    lower.bezierCurveTo(cx + s * 110, 420, cx + s * 252, 424, cx + s * 314, 490);
    lower.bezierCurveTo(cx + s * 358, 545, cx + s * 308, 632, cx + s * 224, 622);
    lower.bezierCurveTo(cx + s * 132, 612, cx + s * 62, 532, cx, 470);
    lower.closePath();
    ctx.fillStyle = lin(ctx, cx + s * 40, 420, cx + s * 320, 620, wingColors.lower);
    ctx.fill(lower);
    ctx.save();
    ctx.clip(lower);
    ctx.fillStyle = rad(ctx, cx + s * 206, 520, 4, 56, [
      [0, '#fffbe0'],
      [0.5, '#ffd166'],
      [1, '#ff8a6b'],
    ]);
    ctx.beginPath();
    ctx.arc(cx + s * 206, 520, 52, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 8);
    ctx.fillStyle = rad(ctx, cx + s * 130, 560, 2, 36, [
      [0, '#fff4ff'],
      [1, '#ff8bd2'],
    ]);
    ctx.beginPath();
    ctx.arc(cx + s * 130, 560, 34, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 7);
    for (const [dx, dy, rr2, col] of [
      [278, 560, 12, '#fff4c2'],
      [250, 588, 7, '#ffffff'],
      [86, 500, 8, '#ffd6f4'],
    ] as [number, number, number, string][]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx + s * dx, dy, rr2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(cx + s * 20, 440);
    ctx.quadraticCurveTo(cx + s * 120, 490, cx + s * 270, 592);
    lead(ctx, 8);
    ctx.restore();
    ctx.strokeStyle = '#2a1840';
    ctx.lineWidth = 16;
    ctx.stroke(lower);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke(lower);
  }

  // body & head
  ctx.fillStyle = lin(ctx, 380, 330, 430, 540, [
    [0, '#fff3b8'],
    [0.5, '#ffc25c'],
    [1, '#e07a4a'],
  ]);
  ctx.beginPath();
  ctx.ellipse(cx, 446, 36, 116, 0, 0, Math.PI * 2);
  ctx.fill();
  lead(ctx, 13);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - 28, 400 + i * 28);
    ctx.quadraticCurveTo(cx, 412 + i * 28, cx + 28, 400 + i * 28);
    lead(ctx, 6);
  }
  ctx.fillStyle = rad(ctx, cx - 7, 306, 2, 38, [
    [0, '#fff8d8'],
    [0.55, '#ffcc6e'],
    [1, '#e58b52'],
  ]);
  ctx.beginPath();
  ctx.arc(cx, 312, 36, 0, Math.PI * 2);
  ctx.fill();
  lead(ctx, 12);
  // antennae
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + s * 14, 282);
    ctx.bezierCurveTo(cx + s * 40, 230, cx + s * 86, 212, cx + s * 104, 236);
    ctx.bezierCurveTo(cx + s * 118, 256, cx + s * 92, 272, cx + s * 82, 254);
    lead(ctx, 9);
    ctx.fillStyle = '#ffe58a';
    ctx.beginPath();
    ctx.arc(cx + s * 82, 254, 10, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 5);
  }
  // tiny face
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#fffdf6';
    ctx.beginPath();
    ctx.ellipse(cx + s * 13, 312, 8.5, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 4);
    ctx.fillStyle = '#3a2350';
    ctx.beginPath();
    ctx.arc(cx + s * 13 + 1, 313, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 120, 160, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx + s * 24, 326, 6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, 322, 6, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.strokeStyle = '#4a2a45';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();

  // glass flowers in corners
  flowerShape(ctx, 95, 682, 52, 6, '#ffd1ec', '#ff6cae', '#ffe58a', '#f09a3a', 6);
  flowerShape(ctx, 706, 118, 44, 6, '#d6f6ff', '#63b8ff', '#ffe58a', '#f09a3a', 6);
  flowerShape(ctx, 714, 690, 38, 5, '#e2d2ff', '#9a78ff', '#ffe58a', '#f09a3a', 5);
  // corner leaf curls
  for (const [x, y, s] of [
    [64, 120, 1],
    [736, 670, -1],
  ] as [number, number, number][]) {
    ctx.beginPath();
    ctx.moveTo(x, y + 40);
    ctx.bezierCurveTo(x + s * 34, y, x + s * 68, y - 20, x + s * 80, y - 48);
    ctx.bezierCurveTo(x + s * 46, y - 38, x + s * 20, y - 12, x, y + 40);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, x, y, x + 70, y - 40, [
      [0, '#7af0b8'],
      [1, '#2f9d8a'],
    ]);
    ctx.fill();
    lead(ctx, 7);
  }
  for (const [x, y, r] of [
    [140, 170, 15],
    [660, 600, 17],
    [600, 170, 12],
    [190, 620, 11],
    [400, 128, 16],
  ] as [number, number, number][]) {
    sparkleShape(ctx, x, y, r, '#fff3bc', 0.95);
  }
  frame(ctx);
}

function drawGardenArt(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 800, [
    [0, '#101747'],
    [0.45, '#2c2b7d'],
    [0.75, '#5b3d97'],
    [1, '#2d3e7a'],
  ]);
  ctx.fillRect(0, 0, 800, 800);
  starField(ctx, 90, 7);
  // big twinkles
  for (const [x, y, r] of [
    [120, 120, 12],
    [330, 80, 9],
    [250, 230, 8],
    [740, 330, 10],
  ] as [number, number, number][]) {
    sparkleShape(ctx, x, y, r, '#fff3bf', 0.9);
  }

  // moon
  const mx = 598;
  const my = 166;
  ctx.fillStyle = rad(ctx, mx, my, 30, 260, [
    [0, 'rgba(255, 246, 190, 0.55)'],
    [0.4, 'rgba(255, 226, 180, 0.18)'],
    [1, 'rgba(255, 226, 180, 0)'],
  ]);
  ctx.fillRect(300, 0, 500, 470);
  // halo ring
  ctx.beginPath();
  ctx.arc(mx, my, 136, 0, Math.PI * 2);
  ctx.strokeStyle = '#2a1e5c';
  ctx.lineWidth = 22;
  ctx.stroke();
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 12;
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    ctx.fillStyle = i % 2 ? '#ff9ecb' : '#8fe8ff';
    ctx.beginPath();
    ctx.arc(mx + Math.cos(a) * 136, my + Math.sin(a) * 136, 11, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 5);
  }
  ctx.beginPath();
  ctx.arc(mx, my, 98, 0, Math.PI * 2);
  ctx.fillStyle = rad(ctx, mx - 26, my - 30, 6, 120, [
    [0, '#fffdf0'],
    [0.55, '#ffe798'],
    [1, '#f6b55a'],
  ]);
  ctx.fill();
  lead(ctx, 11);
  // moon craters
  for (const [dx, dy, r] of [
    [-30, 14, 20],
    [24, -24, 13],
    [36, 34, 16],
    [-12, -38, 10],
  ] as [number, number, number][]) {
    ctx.beginPath();
    ctx.arc(mx + dx, my + dy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(224, 150, 80, 0.35)';
    ctx.fill();
    lead(ctx, 4, 'rgba(120, 74, 60, 0.35)');
  }

  // far hills
  const hill = (pts: [number, number][], fill: string | CanvasGradient, w = 10) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    lead(ctx, w);
  };
  hill(
    [
      [14, 520],
      [14, 470],
      [120, 430],
      [220, 472],
      [330, 420],
      [450, 468],
      [570, 420],
      [690, 466],
      [786, 432],
      [786, 520],
    ],
    lin(ctx, 0, 420, 0, 540, [
      [0, '#4a55b8'],
      [1, '#2f3a8c'],
    ]),
  );
  ctx.strokeStyle = 'rgba(160, 200, 255, 0.25)';
  ctx.lineWidth = 3;
  for (const [x, y] of [
    [120, 452],
    [330, 444],
    [570, 442],
    [690, 452],
  ] as [number, number][]) {
    ctx.beginPath();
    ctx.arc(x, y, 18, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }
  hill(
    [
      [14, 600],
      [14, 560],
      [130, 520],
      [250, 566],
      [390, 512],
      [530, 562],
      [660, 508],
      [786, 556],
      [786, 610],
    ],
    lin(ctx, 0, 510, 0, 620, [
      [0, '#3f7fb8'],
      [1, '#295a8f'],
    ]),
  );
  // mid meadow
  hill(
    [
      [14, 720],
      [14, 648],
      [120, 610],
      [260, 652],
      [400, 604],
      [560, 650],
      [690, 606],
      [786, 640],
      [786, 720],
    ],
    lin(ctx, 0, 600, 0, 740, [
      [0, '#44b596'],
      [1, '#237b86'],
    ]),
  );
  // foreground grass
  ctx.beginPath();
  ctx.moveTo(14, 790);
  ctx.lineTo(14, 700);
  ctx.bezierCurveTo(160, 646, 300, 730, 430, 690);
  ctx.bezierCurveTo(560, 650, 680, 720, 786, 684);
  ctx.lineTo(786, 790);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, 660, 0, 800, [
    [0, '#57cf9d'],
    [1, '#1f8b7a'],
  ]);
  ctx.fill();
  lead(ctx, 11);

  // pond right
  ctx.beginPath();
  ctx.ellipse(600, 744, 160, 42, 0, 0, Math.PI * 2);
  ctx.fillStyle = lin(ctx, 450, 710, 760, 780, [
    [0, '#4fb8e8'],
    [0.6, '#3764c4'],
    [1, '#2c3f94'],
  ]);
  ctx.fill();
  lead(ctx, 9);
  ctx.beginPath();
  ctx.ellipse(620, 738, 74, 14, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 246, 196, 0.55)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(620, 738, 42, 7, 0, 0, Math.PI * 2);
  ctx.stroke();

  // lily pads in pond
  for (const [x, y, r, c] of [
    [520, 752, 34, '#5fd28f'],
    [690, 762, 28, '#44b98c'],
  ] as [number, number, number, string][]) {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.42, -0.1, 0.35, Math.PI * 1.8);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    lead(ctx, 6);
  }
  flowerShape(ctx, 524, 736, 26, 6, '#ffe4f2', '#ff8fbf', '#ffe58a', '#ee9a35', 4);
  flowerShape(ctx, 692, 750, 19, 6, '#ffe4f2', '#ffb0d4', '#ffe58a', '#ee9a35', 4);

  // giant flowers left
  const stem = (x0: number, y0: number, x1: number, y1: number, bend: number, w: number) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2, x1, y1);
    ctx.strokeStyle = '#1f7a70';
    ctx.lineWidth = w + 12;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = '#5fd295';
    ctx.lineWidth = w;
    ctx.stroke();
  };
  stem(150, 770, 128, 430, -50, 20);
  stem(86, 790, 40, 540, -20, 14);
  stem(690, 760, 720, 470, 40, 16);
  // leaves
  const leaf = (x: number, y: number, len: number, rot: number, c1: string, c2: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -len * 0.4, len, 0);
    ctx.quadraticCurveTo(len * 0.5, len * 0.4, 0, 0);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, -len * 0.3, len, len * 0.3, [
      [0, c1],
      [1, c2],
    ]);
    ctx.fill();
    lead(ctx, 8);
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(len * 0.84, 0);
    lead(ctx, 3, 'rgba(230, 255, 230, 0.45)');
    ctx.restore();
  };
  leaf(138, 640, 120, -0.5, '#7fe0a0', '#27937f');
  leaf(160, 590, 105, 0.6, '#64d29a', '#1d7f79');
  leaf(680, 630, 110, Math.PI + 0.5, '#7fe0a0', '#27937f');
  leaf(700, 580, 95, Math.PI - 0.45, '#5fcf9a', '#1d7f79');

  // flowers
  flowerShape(ctx, 128, 400, 110, 7, '#ffd2ec', '#ff5fae', '#fff0a8', '#f3983c', 8);
  flowerShape(ctx, 38, 520, 70, 6, '#fff0fb', '#ffa5d2', '#fff0a8', '#f3983c', 7);
  flowerShape(ctx, 728, 430, 86, 7, '#d8f4ff', '#5aa7ff', '#fff0a8', '#f3983c', 8);
  flowerShape(ctx, 760, 540, 52, 5, '#e8ddff', '#987cff', '#fff0a8', '#f3983c', 6);
  // flower centers details
  for (const [x, y, r] of [
    [128, 400, 30],
    [728, 430, 24],
  ] as [number, number, number][]) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.fillStyle = 'rgba(200, 120, 40, 0.6)';
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // glowing mushrooms
  const mushroom = (x: number, y: number, s: number, cap1: string, cap2: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    // stem
    ctx.beginPath();
    ctx.moveTo(-24, 40);
    ctx.quadraticCurveTo(-18, -6, -14, -36);
    ctx.lineTo(16, -36);
    ctx.quadraticCurveTo(22, 0, 28, 40);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, -20, 0, 26, 0, [
      [0, '#fff7e6'],
      [1, '#f0cfa8'],
    ]);
    ctx.fill();
    lead(ctx, 8);
    // cap
    ctx.beginPath();
    ctx.moveTo(-86, -28);
    ctx.bezierCurveTo(-82, -104, 82, -104, 88, -28);
    ctx.quadraticCurveTo(0, -8, -86, -28);
    ctx.closePath();
    ctx.fillStyle = rad(ctx, -30, -80, 6, 120, [
      [0, cap1],
      [1, cap2],
    ]);
    ctx.fill();
    lead(ctx, 9);
    for (const [dx, dy, r] of [
      [-42, -56, 11],
      [-8, -76, 9],
      [34, -58, 13],
      [12, -42, 7],
    ] as [number, number, number][]) {
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 250, 226, 0.88)';
      ctx.fill();
      lead(ctx, 4, 'rgba(70, 36, 70, 0.5)');
    }
    ctx.restore();
  };
  mushroom(268, 690, 0.95, '#ffb0a0', '#ef6f9e');
  mushroom(200, 748, 0.68, '#ffd6a0', '#ff9a6a');
  mushroom(370, 742, 0.56, '#c8e6ff', '#8f9cff');

  // fireflies
  for (const [x, y, r] of [
    [330, 520, 26],
    [470, 590, 20],
    [560, 470, 18],
    [430, 380, 16],
    [620, 560, 22],
    [90, 620, 18],
    [740, 650, 20],
  ] as [number, number, number][]) {
    ctx.fillStyle = rad(ctx, x, y, 0, r, [
      [0, 'rgba(240, 255, 170, 1)'],
      [0.3, 'rgba(200, 255, 120, 0.7)'],
      [1, 'rgba(190, 255, 100, 0)'],
    ]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbffd8';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // tiny snail in the garden
  ctx.save();
  ctx.translate(452, 706);
  ctx.beginPath();
  ctx.ellipse(0, 0, 44, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#d6f3cf';
  ctx.fill();
  lead(ctx, 6);
  ctx.beginPath();
  ctx.arc(-2, -18, 24, 0, Math.PI * 2);
  ctx.fillStyle = rad(ctx, -9, -26, 2, 30, [
    [0, '#ffe9bf'],
    [1, '#f0a975'],
  ]);
  ctx.fill();
  lead(ctx, 6);
  ctx.beginPath();
  for (let i = 0; i < 25; i++) {
    const a = i * 0.5;
    const r = 19 - i * 0.65;
    const x = -2 + Math.cos(a) * r;
    const y = -18 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#b56f52';
  ctx.lineWidth = 4;
  ctx.stroke();
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 24, -6);
    ctx.lineTo(sx * 34, -34);
    ctx.strokeStyle = '#d6f3cf';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#fffdf6';
    ctx.beginPath();
    ctx.arc(sx * 34, -38, 7, 0, Math.PI * 2);
    ctx.fill();
    lead(ctx, 4);
    ctx.fillStyle = '#3a2350';
    ctx.beginPath();
    ctx.arc(sx * 35, -38, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  frame(ctx);
}

function drawTreehouseArt(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = lin(ctx, 0, 0, 0, 800, [
    [0, '#2c2a78'],
    [0.32, '#7f4aa8'],
    [0.58, '#ff8fb4'],
    [0.8, '#ffc78f'],
    [1, '#ffe3a6'],
  ]);
  ctx.fillRect(0, 0, 800, 800);
  starField(ctx, 55, 11);
  for (const [x, y, r] of [
    [90, 90, 12],
    [700, 70, 11],
    [620, 190, 9],
    [160, 210, 8],
  ] as [number, number, number][]) {
    sparkleShape(ctx, x, y, r, '#fff6c7', 0.9);
  }

  // sun glow
  ctx.fillStyle = rad(ctx, 470, 450, 30, 280, [
    [0, 'rgba(255, 247, 196, 0.9)'],
    [0.3, 'rgba(255, 218, 150, 0.45)'],
    [1, 'rgba(255, 200, 150, 0)'],
  ]);
  ctx.fillRect(150, 150, 650, 650);

  // rainbow (drawn as thick arcs with lead edges)
  const rcx = 400;
  const rcy = 610;
  const rb = ['#ff7398', '#ffa24e', '#ffe072', '#8fe5a4', '#7bcfff', '#b295ff'];
  for (let pass = 0; pass < 2; pass++) {
    rb.forEach((c, i) => {
      const r = 340 - i * 24;
      ctx.beginPath();
      ctx.arc(rcx, rcy, r, Math.PI, Math.PI * 2);
      if (pass === 0) {
        ctx.strokeStyle = '#2a1840';
        ctx.lineWidth = 30;
      } else {
        ctx.strokeStyle = c;
        ctx.lineWidth = 22;
      }
      ctx.lineCap = 'butt';
      ctx.stroke();
    });
  }

  // clouds
  const cloud = (x: number, y: number, s: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(-90, 24);
    ctx.bezierCurveTo(-112, -8, -64, -28, -40, -14);
    ctx.bezierCurveTo(-36, -50, 22, -54, 32, -20);
    ctx.bezierCurveTo(66, -34, 96, -6, 82, 24);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, -40, 0, 30, [
      [0, '#fff6ef'],
      [1, '#ffcfe0'],
    ]);
    ctx.fill();
    lead(ctx, 8);
    ctx.restore();
  };
  cloud(140, 300, 0.9);
  cloud(650, 300, 0.8);
  cloud(300, 170, 0.52);
  cloud(560, 130, 0.45);

  // ground
  ctx.beginPath();
  ctx.moveTo(14, 790);
  ctx.lineTo(14, 640);
  ctx.bezierCurveTo(160, 590, 290, 650, 410, 628);
  ctx.bezierCurveTo(540, 604, 660, 650, 786, 606);
  ctx.lineTo(786, 790);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 0, 600, 0, 800, [
    [0, '#7fe0a1'],
    [0.5, '#3fb28f'],
    [1, '#1e7f7d'],
  ]);
  ctx.fill();
  lead(ctx, 12);
  // winding path
  ctx.beginPath();
  ctx.moveTo(330, 790);
  ctx.bezierCurveTo(360, 740, 470, 730, 470, 690);
  ctx.bezierCurveTo(470, 670, 440, 656, 430, 640);
  ctx.lineTo(470, 640);
  ctx.bezierCurveTo(496, 664, 530, 690, 512, 720);
  ctx.bezierCurveTo(486, 758, 420, 772, 410, 790);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 330, 650, 500, 790, [
    [0, '#fff2c8'],
    [1, '#ffc78b'],
  ]);
  ctx.fill();
  lead(ctx, 8);
  for (const [x, y, w] of [
    [448, 656, 30],
    [478, 692, 26],
    [490, 734, 34],
  ] as [number, number, number][]) {
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x + w, y);
    lead(ctx, 5, 'rgba(120, 80, 60, 0.35)');
  }

  // ---- big tree ----
  // canopy clusters behind house
  const canopy = (x: number, y: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = rad(ctx, x - r * 0.3, y - r * 0.35, r * 0.1, r * 1.05, [
      [0, '#c9f5b5'],
      [0.45, '#6fd39a'],
      [1, '#238c84'],
    ]);
    ctx.fill();
    lead(ctx, 11);
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.28, Math.PI * 0.9, Math.PI * 1.6);
    ctx.strokeStyle = 'rgba(255, 255, 240, 0.45)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.stroke();
  };
  canopy(290, 400, 118);
  canopy(520, 380, 124);
  canopy(400, 290, 150);
  canopy(240, 300, 82);
  canopy(590, 300, 86);
  canopy(410, 450, 96);

  // trunk
  ctx.beginPath();
  ctx.moveTo(326, 648);
  ctx.bezierCurveTo(372, 600, 390, 540, 388, 470);
  ctx.lineTo(444, 470);
  ctx.bezierCurveTo(452, 548, 488, 604, 548, 646);
  ctx.bezierCurveTo(500, 638, 474, 630, 448, 606);
  ctx.bezierCurveTo(420, 632, 384, 644, 326, 648);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 330, 470, 540, 650, [
    [0, '#e6b077'],
    [0.5, '#b8764c'],
    [1, '#7c4638'],
  ]);
  ctx.fill();
  lead(ctx, 13);
  // bark lines
  for (const [x0, y0, x1, y1] of [
    [400, 500, 392, 590],
    [430, 490, 446, 600],
    [418, 540, 420, 620],
  ] as [number, number, number, number][]) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2 + 10, (y0 + y1) / 2, x1, y1);
    lead(ctx, 5, 'rgba(90, 48, 48, 0.5)');
  }
  // branch going right with lanterns
  ctx.beginPath();
  ctx.moveTo(450, 480);
  ctx.bezierCurveTo(520, 450, 590, 440, 650, 452);
  ctx.strokeStyle = '#2a1840';
  ctx.lineWidth = 26;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#b8764c';
  ctx.lineWidth = 15;
  ctx.stroke();
  // left branch
  ctx.beginPath();
  ctx.moveTo(384, 474);
  ctx.bezierCurveTo(330, 430, 280, 430, 224, 448);
  ctx.strokeStyle = '#2a1840';
  ctx.lineWidth = 22;
  ctx.stroke();
  ctx.strokeStyle = '#b8764c';
  ctx.lineWidth = 12;
  ctx.stroke();

  // ---- treehouse ----
  // balcony
  ctx.beginPath();
  rr(ctx, 286, 452, 230, 30, 12);
  ctx.fillStyle = lin(ctx, 286, 452, 516, 482, [
    [0, '#ffe0a6'],
    [1, '#d38a55'],
  ]);
  ctx.fill();
  lead(ctx, 10);
  for (let i = 0; i < 7; i++) {
    const x = 300 + i * 32;
    ctx.beginPath();
    ctx.moveTo(x, 482);
    ctx.lineTo(x, 506);
    lead(ctx, 8);
  }
  ctx.beginPath();
  ctx.moveTo(298, 506);
  ctx.lineTo(498, 506);
  lead(ctx, 9);
  // walls
  ctx.beginPath();
  rr(ctx, 322, 342, 160, 118, 12);
  ctx.fillStyle = lin(ctx, 322, 342, 482, 460, [
    [0, '#fff0c8'],
    [0.55, '#ffd08c'],
    [1, '#e59a5f'],
  ]);
  ctx.fill();
  lead(ctx, 12);
  // wooden beams
  for (const x of [330, 470]) {
    ctx.beginPath();
    ctx.moveTo(x, 350);
    ctx.lineTo(x, 452);
    lead(ctx, 9);
  }
  ctx.beginPath();
  ctx.moveTo(336, 358);
  ctx.lineTo(468, 358);
  lead(ctx, 7);
  // roof
  ctx.beginPath();
  ctx.moveTo(292, 352);
  ctx.quadraticCurveTo(400, 250, 512, 352);
  ctx.quadraticCurveTo(470, 342, 402, 336);
  ctx.quadraticCurveTo(334, 342, 292, 352);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 300, 280, 510, 360, [
    [0, '#ffb2d5'],
    [0.5, '#ff6ba9'],
    [1, '#c24997'],
  ]);
  ctx.fill();
  lead(ctx, 12);
  // roof tiles
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(400 - i * 26 + (i > 1 ? 52 : 0), 338 - i * 4, 12, Math.PI * 0.2, Math.PI * 0.9);
    lead(ctx, 5, 'rgba(255, 240, 250, 0.55)');
  }
  // chimney
  ctx.beginPath();
  rr(ctx, 436, 282, 28, 46, 6);
  ctx.fillStyle = '#e2957a';
  ctx.fill();
  lead(ctx, 9);
  // smoke puffs
  for (const [x, y, r] of [
    [462, 262, 12],
    [480, 240, 16],
    [504, 214, 20],
  ] as [number, number, number][]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 244, 246, 0.78)';
    ctx.fill();
    lead(ctx, 5, 'rgba(80, 48, 100, 0.45)');
  }
  // door
  ctx.beginPath();
  ctx.moveTo(350, 450);
  ctx.lineTo(350, 398);
  ctx.quadraticCurveTo(370, 376, 390, 398);
  ctx.lineTo(390, 450);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 350, 380, 390, 450, [
    [0, '#ffd98a'],
    [1, '#e7935a'],
  ]);
  ctx.fill();
  lead(ctx, 9);
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.arc(381, 424, 5, 0, Math.PI * 2);
  ctx.fill();
  lead(ctx, 4);
  // window glowing
  ctx.beginPath();
  rr(ctx, 408, 380, 52, 48, 10);
  ctx.fillStyle = rad(ctx, 432, 402, 2, 34, [
    [0, '#fffce0'],
    [0.55, '#ffe27a'],
    [1, '#ffb05e'],
  ]);
  ctx.fill();
  lead(ctx, 9);
  ctx.beginPath();
  ctx.moveTo(434, 382);
  ctx.lineTo(434, 426);
  ctx.moveTo(410, 404);
  ctx.lineTo(458, 404);
  lead(ctx, 6);
  // flower box
  ctx.beginPath();
  rr(ctx, 404, 428, 62, 14, 5);
  ctx.fillStyle = '#b8764c';
  ctx.fill();
  lead(ctx, 7);
  flowerShape(ctx, 420, 426, 15, 5, '#ffd6ec', '#ff6fae', '#ffe58a', '#ee9a35', 4);
  flowerShape(ctx, 448, 426, 15, 5, '#fff1b8', '#ffb84f', '#ffe58a', '#ee9a35', 4);
  // round attic window
  ctx.beginPath();
  ctx.arc(400, 312, 19, 0, Math.PI * 2);
  ctx.fillStyle = rad(ctx, 394, 306, 2, 22, [
    [0, '#fffbe2'],
    [1, '#ffc96e'],
  ]);
  ctx.fill();
  lead(ctx, 8);
  // flag
  ctx.beginPath();
  ctx.moveTo(400, 286);
  ctx.lineTo(400, 228);
  lead(ctx, 8);
  ctx.beginPath();
  ctx.moveTo(404, 232);
  ctx.lineTo(458, 250);
  ctx.lineTo(404, 268);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, 404, 232, 458, 268, [
    [0, '#ffe27a'],
    [1, '#ff9f5e'],
  ]);
  ctx.fill();
  lead(ctx, 8);

  // ladder
  for (const x of [494, 540] as const) {
    ctx.beginPath();
    ctx.moveTo(x, 470);
    ctx.lineTo(x + 8, 654);
    lead(ctx, 12);
    ctx.strokeStyle = '#d89a63';
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const y = 498 + i * 34;
    ctx.beginPath();
    ctx.moveTo(497 + i * 1.5, y);
    ctx.lineTo(541 + i * 1.5, y);
    lead(ctx, 5, 'rgba(60, 35, 55, 0.85)');
    ctx.strokeStyle = '#f0bd7f';
    ctx.stroke();
  }

  // lanterns on branch
  for (const [x, y, c1, c2] of [
    [585, 494, '#fff0a8', '#ffb14e'],
    [632, 508, '#ffe0ee', '#ff8dc0'],
    [262, 488, '#d8f8ff', '#6dc5ff'],
  ] as [number, number, string, string][]) {
    ctx.beginPath();
    ctx.moveTo(x, y - 58);
    ctx.lineTo(x, y - 26);
    lead(ctx, 4, '#3a2350');
    ctx.beginPath();
    rr(ctx, x - 15, y - 28, 30, 38, 12);
    ctx.fillStyle = rad(ctx, x - 5, y - 14, 2, 36, [
      [0, '#fffef2'],
      [0.4, c1],
      [1, c2],
    ]);
    ctx.fill();
    lead(ctx, 7);
    ctx.fillStyle = rad(ctx, x, y - 8, 2, 52, [
      [0, 'rgba(255, 246, 170, 0.5)'],
      [1, 'rgba(255, 246, 170, 0)'],
    ]);
    ctx.beginPath();
    ctx.arc(x, y - 8, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    rr(ctx, x - 10, y - 34, 20, 8, 3);
    ctx.fillStyle = '#b8764c';
    ctx.fill();
    lead(ctx, 5);
  }

  // hanging swing
  ctx.beginPath();
  ctx.moveTo(282, 500);
  ctx.lineTo(262, 610);
  ctx.moveTo(336, 500);
  ctx.lineTo(322, 610);
  lead(ctx, 5, '#4a2f55');
  ctx.beginPath();
  rr(ctx, 250, 606, 86, 16, 8);
  ctx.fillStyle = '#ffd28a';
  ctx.fill();
  lead(ctx, 8);

  // foreground flowers
  flowerShape(ctx, 110, 720, 62, 7, '#ffe0f0', '#ff79b8', '#fff0a8', '#f3983c', 7);
  flowerShape(ctx, 706, 724, 54, 6, '#e4f6ff', '#72b8ff', '#fff0a8', '#f3983c', 6);
  flowerShape(ctx, 604, 762, 34, 6, '#fff4c2', '#ffb251', '#fff0a8', '#f3983c', 5);
  // leaves
  for (const [x, y, rot, len] of [
    [70, 770, -0.6, 100],
    [170, 785, 0.9, 90],
    [660, 790, Math.PI + 0.7, 95],
    [750, 790, Math.PI - 0.5, 110],
  ] as [number, number, number, number][]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -len * 0.38, len, 0);
    ctx.quadraticCurveTo(len * 0.5, len * 0.38, 0, 0);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, 0, -30, len, 30, [
      [0, '#8fe8ab'],
      [1, '#1d8a82'],
    ]);
    ctx.fill();
    lead(ctx, 8);
    ctx.restore();
  }
  // tiny ladybug on leaf
  ctx.save();
  ctx.translate(190, 692);
  ctx.beginPath();
  ctx.ellipse(0, 0, 13, 10, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ff6a80';
  ctx.fill();
  lead(ctx, 5);
  ctx.fillStyle = '#351d47';
  ctx.beginPath();
  ctx.arc(-4, -2, 2.6, 0, Math.PI * 2);
  ctx.arc(4, 1, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // fireflies & sparkles
  for (const [x, y, r] of [
    [560, 560, 18],
    [250, 610, 16],
    [680, 610, 15],
  ] as [number, number, number][]) {
    ctx.fillStyle = rad(ctx, x, y, 0, r, [
      [0, 'rgba(250, 255, 190, 1)'],
      [0.35, 'rgba(220, 255, 130, 0.65)'],
      [1, 'rgba(200, 255, 120, 0)'],
    ]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  frame(ctx);
}

function generateArt(level: number) {
  const canvas = document.createElement('canvas');
  canvas.width = ART_SIZE;
  canvas.height = ART_SIZE;
  const ctx = canvas.getContext('2d')!;
  if (level === 0) drawButterflyArt(ctx);
  else if (level === 1) drawGardenArt(ctx);
  else drawTreehouseArt(ctx);
  return canvas;
}

// ------------------------------------------------------------------
// Game
// ------------------------------------------------------------------

export class PuzzleGame implements Game {
  private ctx: GameContext;
  private wrapper: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  private cvsBg: HTMLCanvasElement;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private t = 0;
  private started = false;
  private completed = false;
  private completeT = 0;
  private finished = false;

  private level = 0;
  private cols = 2;
  private rows = 2;
  private cell = 150;
  private boardX = 0;
  private boardY = 0;
  private trayX = 0;
  private trayY = 0;
  private boardSize = 300;
  private landscape = true;

  private art: HTMLCanvasElement;
  private pieces: Piece[] = [];
  private particles: Particle[] = [];
  private dragging: Piece | null = null;
  private grabDX = 0;
  private grabDY = 0;
  private dragMoved = 0;
  private downTime = 0;
  private lastTapId = -1;
  private lastTapTime = 0;
  private hintUntil = 0;
  private hintSlot = -1;
  private hintsUsed = 0;
  private levelCleared = [false, false, false];
  private tabs: HTMLButtonElement[] = [];
  private hudEl: HTMLElement;
  private stars: { x: number; y: number; r: number; phase: number }[] = [];
  private bokeh: { x: number; y: number; r: number; hue: number; speed: number; phase: number }[] = [];
  private celebrationStarted = false;

  constructor(ctx: GameContext) {
    this.ctx = ctx;
    this.level = nextPuzzleLevel;
    this.wrapper = document.createElement('div');
    this.wrapper.className = 'puzzle-stage';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'puzzle-canvas';
    this.canvas.setAttribute('role', 'application');
    this.canvas.setAttribute('aria-label', '彩窗拼图画布：拖动玻璃碎片放进画框，或轻点碎片两下自动拼好；键盘可按回车键获得提示或放置提示的碎片');
    this.wrapper.appendChild(this.canvas);
    document.getElementById('game-layer')!.appendChild(this.wrapper);
    this.c = this.canvas.getContext('2d')!;
    this.cvsBg = document.createElement('canvas');

    this.hudEl = document.createElement('div');
    this.hudEl.className = 'puzzle-hud';
    this.hudEl.innerHTML = `
      <div class="puzzle-bottom">
        <div class="puzzle-tabs" role="group" aria-label="选择拼图">
          ${LEVELS.map(
            (l, i) =>
              `<button class="puzzle-tab" data-level="${i}" type="button" aria-pressed="${i === this.level ? 'true' : 'false'}"><b>${l.name}</b><i>${l.dots}</i></button>`,
          ).join('')}
        </div>
        <div class="puzzle-actions">
          <button class="puzzle-btn hint-btn" type="button">${icon('hint', 20)}<span>提示</span></button>
          <button class="puzzle-btn reset-btn" type="button">${icon('refresh', 20)}<span>重来</span></button>
        </div>
      </div>
      <div class="puzzle-help">拖一拖、轻点两下，或按回车键帮忙</div>
    `;
    ctx.ui.hudRoot.appendChild(this.hudEl);
    this.tabs = Array.from(this.hudEl.querySelectorAll<HTMLButtonElement>('.puzzle-tab'));
    this.hudEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!btn) return;
      if (btn.dataset.level !== undefined) {
        this.setLevel(Number(btn.dataset.level));
      } else if (btn.classList.contains('hint-btn')) {
        this.showHint();
      } else if (btn.classList.contains('reset-btn')) {
        this.resetLevel();
      }
    });

    this.art = generateArt(this.level);
    this.cols = this.def.cols;
    this.rows = this.def.rows;
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onUp);
    this.keyHandler = (e: KeyboardEvent) => this.onKey(e);
    window.addEventListener('keydown', this.keyHandler);

    this.resize(window.innerWidth, window.innerHeight);
  }

  private keyHandler!: (e: KeyboardEvent) => void;

  private onKey(e: KeyboardEvent) {
    if (e.key !== 'Enter' && e.key !== 'h' && e.key !== 'H') return;
    const t = e.target as HTMLElement | null;
    if (t && typeof t.closest === 'function' && t.closest('button, #sticker-modal')) return;
    if (!this.started || this.completed) return;
    if (this.hintSlot >= 0 && this.t < this.hintUntil) {
      const p = this.pieces.find((q) => q.id === this.hintSlot && !q.placed);
      if (p) {
        e.preventDefault();
        this.dragging = null;
        this.lastTapId = -1;
        p.anim = null;
        p.dragging = false;
        this.snapPiece(p);
        this.hintSlot = -1;
        this.hintUntil = 0;
        audio.sfx('click');
        return;
      }
    }
    e.preventDefault();
    this.showHint();
  }

  start() {
    if (this.started) return;
    this.started = true;
    audio.sfx('magic');
    this.ctx.ui.gameToast('把发光的小碎片，送回相同形状的画框里吧', 'puzzle');
  }

  private get def() {
    return LEVELS[this.level];
  }

  private setLevel(level: number) {
    if (this.completed) return;
    if (level === this.level) return;
    this.level = level;
    audio.sfx('click');
    this.art = generateArt(level);
    this.resetLevel(false);
  }

  private resetLevel(sound = true) {
    if (this.completed) return;
    this.dragging = null;
    this.hintSlot = -1;
    this.hintUntil = 0;
    this.particles = [];
    const def = this.def;
    this.cols = def.cols;
    this.rows = def.rows;
    this.tabs.forEach((t, i) => {
      t.classList.toggle('active', i === this.level);
      t.classList.toggle('done', this.levelCleared[i]);
      t.setAttribute('aria-pressed', String(i === this.level));
    });
    this.computeLayout();
    this.buildPieces();
    this.drawBg();
    this.updateStat();
    if (sound) {
      audio.sfx('whoosh');
      this.ctx.ui.gameToast(`换成了「${def.name}」，${def.dots}碎片`, 'puzzle');
    }
  }

  private buildPieces() {
    const n = this.cols * this.rows;
    const order = Array.from({ length: n }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    this.pieces = [];
    const sw = ART_SIZE / this.cols;
    const sh = ART_SIZE / this.rows;
    let id = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const trayCell = order[id];
        this.pieces.push({
          id,
          r,
          c,
          sx: c * sw,
          sy: r * sh,
          slotX: 0,
          slotY: 0,
          homeX: 0,
          homeY: 0,
          trayCell,
          x: 0,
          y: 0,
          placed: false,
          dragging: false,
          anim: null,
        });
        id++;
      }
    }
    this.applyLayout();
  }

  private applyLayout() {
    const cell = this.cell;
    const n = this.cols * this.rows;
    for (const p of this.pieces) {
      p.slotX = this.boardX + p.c * cell;
      p.slotY = this.boardY + p.r * cell;
      const tc = Math.min(p.trayCell, n - 1);
      p.homeX = this.trayX + (tc % this.cols) * cell;
      p.homeY = this.trayY + Math.floor(tc / this.cols) * cell;
      p.anim = null;
      if (p.placed) {
        p.x = p.slotX;
        p.y = p.slotY;
      } else if (!p.dragging) {
        p.x = p.homeX;
        p.y = p.homeY;
      }
    }
  }

  private computeLayout() {
    const w = this.w;
    const h = this.h;
    const cols = this.cols;
    const rows = this.rows;
    const maxCell = this.def.maxCell;
    this.landscape = w >= 760 && w / h > 1.05;
    if (this.landscape) {
      const availH = h - 178;
      const availW = w - 110;
      const gap = 42;
      let cell = Math.min(availH / rows, (availW - gap) / (2 * cols), maxCell);
      cell = Math.max(70, cell);
      this.cell = Math.floor(cell);
      const bs = this.cell * cols;
      this.boardSize = bs;
      this.boardX = Math.round((w - (2 * bs + gap)) / 2);
      this.boardY = Math.round(74 + (availH - rows * this.cell) / 2 - 2);
      this.trayX = this.boardX + bs + gap;
      this.trayY = this.boardY;
    } else {
      const top = 74;
      const bottomReserve = 124;
      const wAvail = w - 26;
      const hAvail = h - top - bottomReserve - 16;
      const cell = Math.min(wAvail / cols, hAvail / (2 * rows), maxCell);
      this.cell = Math.floor(Math.max(60, cell));
      const bs = this.cell * cols;
      this.boardSize = bs;
      this.boardX = Math.round((w - bs) / 2);
      const totalH = rows * this.cell * 2 + 16;
      this.boardY = Math.round(top + Math.max(0, (hAvail + 16 - totalH) / 2));
      this.trayX = Math.round((w - bs) / 2);
      this.trayY = this.boardY + rows * this.cell + 16;
    }
  }

  private updateStat() {
    const def = this.def;
    const placed = this.pieces.filter((p) => p.placed).length;
    const total = this.cols * this.rows;
    this.ctx.ui.setGameStat(`
      <span class="stat-item"><span class="stat-dew">${icon('puzzle', 17)}</span> 第 ${this.level + 1} / 3 幅</span>
      <span class="stat-item"><span class="stat-hop">${icon('sparkle', 16)}</span> <b>${placed}</b><small>/${total}</small></span>
    `);
    void def;
  }

  private showHint() {
    if (this.completed) return;
    const candidates = this.pieces.filter((p) => !p.placed);
    if (!candidates.length) return;
    // pick the piece with the smallest slot index
    candidates.sort((a, b) => a.r * this.cols + a.c - (b.r * this.cols + b.c));
    const piece = candidates[0];
    this.hintSlot = piece.id;
    this.hintUntil = this.t + 2.2;
    this.hintsUsed++;
    audio.sfx('sparkle');
    for (let i = 0; i < 8; i++) {
      this.spawnParticle(piece.x + this.cell / 2, piece.y + this.cell / 2, '#ffe792', 'star', 1.2);
    }
    this.ctx.ui.gameToast('发光的碎片，要回到发光的画框里哦', 'hint');
  }

  private snapPiece(piece: Piece) {
    piece.anim = {
      fromX: piece.x,
      fromY: piece.y,
      toX: piece.slotX,
      toY: piece.slotY,
      t: 0,
      dur: 0.18,
      done: () => {
        piece.placed = true;
        piece.x = piece.slotX;
        piece.y = piece.slotY;
        audio.sfx('snap');
        const cx = piece.slotX + this.cell / 2;
        const cy = piece.slotY + this.cell / 2;
        for (let i = 0; i < 16; i++) {
          this.spawnParticle(cx, cy, i % 2 ? '#ffe792' : '#ffc0ea', i % 3 === 0 ? 'star' : 'dot', 1.3);
        }
        this.ctx.ui.sparkleAt(cx, cy, '#ffe792');
        this.updateStat();
        const placed = this.pieces.filter((p) => p.placed).length;
        if (placed === this.pieces.length) {
          this.onComplete();
        } else {
          audio.sfx('chime');
        }
      },
    };
    piece.dragging = false;
    piece.placed = false;
  }

  private returnPiece(piece: Piece) {
    piece.anim = {
      fromX: piece.x,
      fromY: piece.y,
      toX: piece.homeX,
      toY: piece.homeY,
      t: 0,
      dur: 0.32,
      done: () => {
        piece.x = piece.homeX;
        piece.y = piece.homeY;
      },
    };
    piece.dragging = false;
  }

  private spawnParticle(x: number, y: number, color: string, shape: 'star' | 'dot', power = 1) {
    const a = Math.random() * Math.PI * 2;
    const sp = (60 + Math.random() * 190) * power;
    this.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 60,
      life: 0.7 + Math.random() * 0.7,
      maxLife: 1.4,
      size: shape === 'star' ? 5 + Math.random() * 7 : 2.5 + Math.random() * 4,
      color,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 6,
      shape,
    });
  }

  private onComplete() {
    if (this.celebrationStarted) return;
    this.celebrationStarted = true;
    this.completed = true;
    this.completeT = 0;
    nextPuzzleLevel = (this.level + 1) % LEVELS.length;
    this.levelCleared[this.level] = true;
    this.tabs[this.level].classList.add('done');
    audio.sfx('magic');
    this.ctx.ui.flash('#fff4c4');
    this.ctx.ui.celebrate();
    for (let i = 0; i < 60; i++) {
      const cx = this.boardX + Math.random() * this.boardSize;
      const cy = this.boardY + Math.random() * this.boardSize;
      this.spawnParticle(cx, cy, ['#ffe792', '#ffb2e4', '#a6e6ff', '#c9b0ff', '#fffdf0'][i % 5], i % 2 ? 'star' : 'dot', 1.25);
    }
    this.ctx.ui.gameToast(`「${this.def.name}」拼好啦！`, 'sparkle');
  }

  private finishGame() {
    if (this.finished) return;
    this.finished = true;
    const level = this.level;
    this.ctx.onFinish({
      stars: 3,
      message: `${LEVEL_MESSAGES[level]} 下一幅拼图已经在等你啦。`,
      statText: `${LEVELS[level].name}  ·  ${LEVELS[level].dots}碎片全部归位${this.hintsUsed ? `  ·  用了 ${this.hintsUsed} 次提示` : ''}`,
    });
  }

  private getPos(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private pieceAt(x: number, y: number): Piece | null {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i];
      if (p.placed || p.anim) continue;
      if (x >= p.x && x <= p.x + this.cell && y >= p.y && y <= p.y + this.cell) return p;
    }
    return null;
  }

  private onDown = (e: PointerEvent) => {
    if (!this.started || this.completed) return;
    e.preventDefault();
    const { x, y } = this.getPos(e);
    const p = this.pieceAt(x, y);
    if (!p) return;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.dragging = p;
    p.dragging = true;
    p.anim = null;
    this.grabDX = x - p.x;
    this.grabDY = y - p.y;
    this.dragMoved = 0;
    this.downTime = this.t;
    // bring to top
    this.pieces = this.pieces.filter((q) => q !== p).concat(p);
    audio.sfx('bubble');
  };

  private onMove = (e: PointerEvent) => {
    if (!this.started || this.completed) return;
    const { x, y } = this.getPos(e);
    if (!this.dragging) {
      const p = this.pieceAt(x, y);
      this.canvas.style.cursor = p ? 'grab' : 'default';
      return;
    }
    const p = this.dragging;
    const nx = x - this.grabDX;
    const ny = y - this.grabDY;
    this.dragMoved += Math.hypot(nx - p.x, ny - p.y);
    p.x = clamp(nx, -this.cell * 0.3, this.w - this.cell * 0.7);
    p.y = clamp(ny, 56, this.h - this.cell * 0.55);
    this.canvas.style.cursor = 'grabbing';
  };

  private onUp = (e: PointerEvent) => {
    if (!this.dragging) return;
    const p = this.dragging;
    this.dragging = null;
    this.canvas.style.cursor = 'grab';
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const wasTap = this.dragMoved < 8 && this.t - this.downTime < 0.4;
    if (wasTap) {
      // tap once = show target, tap twice = auto place
      if (this.lastTapId === p.id && this.t - this.lastTapTime < 0.7) {
        this.lastTapId = -1;
        this.snapPiece(p);
        return;
      }
      this.lastTapId = p.id;
      this.lastTapTime = this.t;
      this.hintSlot = p.id;
      this.hintUntil = this.t + 1.5;
      // a tap without a real drag simply settles the piece back in place instantly
      p.x = p.homeX;
      p.y = p.homeY;
      p.dragging = false;
      p.anim = null;
      audio.sfx('click');
      return;
    }
    const cx = p.x + this.cell / 2;
    const cy = p.y + this.cell / 2;
    const dist = Math.hypot(cx - (p.slotX + this.cell / 2), cy - (p.slotY + this.cell / 2));
    if (dist < this.cell * 0.56) {
      this.snapPiece(p);
    } else {
      audio.sfx('whoosh');
      this.returnPiece(p);
    }
  };

  update(dt: number, _t: number) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    // piece animations
    for (const p of this.pieces) {
      if (p.anim) {
        const a = p.anim;
        a.t += dt;
        const k = clamp(a.t / a.dur, 0, 1);
        const e = easeOutCubic(k);
        p.x = lerp(a.fromX, a.toX, e);
        p.y = lerp(a.fromY, a.toY, e);
        if (k >= 1) {
          const done = a.done;
          p.anim = null;
          done?.();
        }
      }
    }
    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 220 * dt;
      pt.vx *= 1 - dt * 1.2;
      pt.rot += pt.vr * dt;
    }
    if (this.completed) {
      this.completeT += dt;
      if (!this.finished && this.completeT > 1.6) this.finishGame();
    }
  }

  render() {
    const c = this.c;
    const w = this.w;
    const h = this.h;
    if (!w || !h) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.drawImage(this.cvsBg, 0, 0, w, h);

    // twinkling stars & drifting bokeh
    for (const s of this.stars) {
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.t * 1.3 + s.phase));
      c.globalAlpha = a;
      c.fillStyle = '#fff6d8';
      sparkleShape(c, s.x, s.y, s.r, '#fff6d8', 1);
    }
    c.globalAlpha = 1;
    for (const b of this.bokeh) {
      const x = b.x + Math.sin(this.t * b.speed + b.phase) * 26;
      const y = b.y + Math.cos(this.t * b.speed * 0.7 + b.phase) * 18;
      const g = c.createRadialGradient(x, y, 0, x, y, b.r);
      g.addColorStop(0, `hsla(${b.hue} 95% 78% / 0.32)`);
      g.addColorStop(1, `hsla(${b.hue} 95% 78% / 0)`);
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, b.r, 0, Math.PI * 2);
      c.fill();
    }

    const bx = this.boardX;
    const by = this.boardY;
    const bs = this.boardSize;
    const cell = this.cell;
    const lvl = this.def;

    // board frame
    c.save();
    c.shadowColor = this.completed ? 'rgba(255, 226, 150, 0.85)' : 'rgba(160, 110, 255, 0.45)';
    c.shadowBlur = this.completed ? 46 : 30;
    rr(c, bx - 13, by - 13, bs + 26, bs + 26, 28);
    c.fillStyle = 'rgba(19, 12, 48, 0.62)';
    c.fill();
    c.restore();
    rr(c, bx - 13, by - 13, bs + 26, bs + 26, 28);
    c.strokeStyle = lin(c, bx, by, bx + bs, by + bs, [
      [0, '#ffe7ae'],
      [0.5, '#ffb6d9'],
      [1, '#a9d6ff'],
    ]);
    c.lineWidth = 3;
    c.stroke();

    // ghost art
    c.save();
    rr(c, bx, by, bs, bs, 18);
    c.clip();
    c.globalAlpha = 0.2;
    c.drawImage(this.art, 0, 0, ART_SIZE, ART_SIZE, bx, by, bs, bs);
    c.globalAlpha = 1;
    // faint glass grid + slots
    for (let r = 0; r < this.rows; r++) {
      for (let col = 0; col < this.cols; col++) {
        const x = bx + col * cell;
        const y = by + r * cell;
        rr(c, x + 3, y + 3, cell - 6, cell - 6, Math.max(10, cell * 0.09));
        c.setLineDash([7, 8]);
        c.lineDashOffset = 0;
        c.strokeStyle = 'rgba(255, 242, 215, 0.28)';
        c.lineWidth = 1.6;
        c.stroke();
        c.setLineDash([]);
      }
    }
    c.restore();

    // hint / magnetic slot highlights
    const hintPiece = this.hintSlot >= 0 ? this.pieces.find((p) => p.id === this.hintSlot) : null;
    const hintActive = hintPiece && !hintPiece.placed && (this.t < this.hintUntil || this.dragging?.id === hintPiece.id);
    if (hintActive && hintPiece) {
      const pulse = 0.5 + 0.5 * Math.sin(this.t * 7);
      const sx = hintPiece.slotX;
      const sy = hintPiece.slotY;
      c.save();
      c.shadowColor = 'rgba(255, 236, 150, 0.95)';
      c.shadowBlur = 22 + pulse * 16;
      rr(c, sx + 3, sy + 3, cell - 6, cell - 6, Math.max(10, cell * 0.09));
      c.strokeStyle = `rgba(255, 240, 170, ${0.65 + pulse * 0.35})`;
      c.lineWidth = 4;
      c.stroke();
      c.restore();
      // corner sparkles on slot
      for (const [ox, oy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        sparkleShape(c, sx + ox * cell, sy + oy * cell, 8 + pulse * 4, '#fff3bd', 0.95);
      }
    }

    // placed pieces
    const placedPieces = this.pieces.filter((p) => p.placed).sort((a, b) => a.r * this.cols + a.c - (b.r * this.cols + b.c));
    for (const p of placedPieces) this.drawPiece(c, p, 1, false);

    // tray panel
    const trayW = this.cols * cell;
    const trayH = this.rows * cell;
    rr(c, this.trayX - 11, this.trayY - 11, trayW + 22, trayH + 22, 24);
    c.fillStyle = 'rgba(255, 255, 255, 0.055)';
    c.fill();
    c.setLineDash([8, 9]);
    c.strokeStyle = 'rgba(255, 240, 220, 0.2)';
    c.lineWidth = 1.6;
    c.stroke();
    c.setLineDash([]);

    // tray pieces
    for (const p of this.pieces) {
      if (p.placed || p.dragging) continue;
      const isHint = hintActive && hintPiece?.id === p.id;
      if (isHint) {
        const pulse = 0.5 + 0.5 * Math.sin(this.t * 7);
        c.save();
        c.shadowColor = 'rgba(255, 232, 140, 0.95)';
        c.shadowBlur = 20 + pulse * 14;
        rr(c, p.x + 2, p.y + 2, cell - 4, cell - 4, Math.max(10, cell * 0.09));
        c.strokeStyle = `rgba(255, 242, 176, ${0.7 + pulse * 0.3})`;
        c.lineWidth = 4;
        c.stroke();
        c.restore();
      }
      this.drawPiece(c, p, p.anim ? 1 : 0.95, false);
    }

    // dragged piece on top
    if (this.dragging) {
      this.drawPiece(c, this.dragging, 1.07, true);
    }

    // particles
    for (const pt of this.particles) {
      const a = clamp(pt.life / (pt.maxLife * 0.6), 0, 1);
      c.save();
      c.globalAlpha = a;
      if (pt.shape === 'star') {
        c.translate(pt.x, pt.y);
        c.rotate(pt.rot);
        sparkleShape(c, 0, 0, pt.size, pt.color, 1);
      } else {
        c.fillStyle = pt.color;
        c.shadowColor = pt.color;
        c.shadowBlur = 8;
        c.beginPath();
        c.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // completion shine sweep
    if (this.completed) {
      const k = clamp(this.completeT / 1.5, 0, 1);
      c.save();
      rr(c, bx, by, bs, bs, 18);
      c.clip();
      c.globalAlpha = (1 - k) * 0.5;
      c.fillStyle = lin(c, bx, by, bx + bs, by + bs, [
        [0, '#fff6c8'],
        [0.5, '#ffb6e0'],
        [1, '#a8d8ff'],
      ]);
      c.fillRect(bx, by, bs, bs);
      // rotating rays
      c.globalAlpha = (1 - k) * 0.35;
      c.translate(bx + bs / 2, by + bs / 2);
      c.rotate(this.t * 0.4);
      for (let i = 0; i < 14; i++) {
        c.rotate((Math.PI * 2) / 14);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(bs * 0.8, -26);
        c.lineTo(bs * 0.8, 26);
        c.closePath();
        c.fillStyle = '#fff7d0';
        c.fill();
      }
      c.restore();
      // ring pulse
      const ring = 1 - clamp(this.completeT / 1.2, 0, 1);
      if (ring > 0) {
        c.save();
        c.strokeStyle = `rgba(255, 240, 180, ${ring * 0.8})`;
        c.lineWidth = 8 * ring + 2;
        rr(c, bx - 8 - (1 - ring) * 30, by - 8 - (1 - ring) * 30, bs + 16 + (1 - ring) * 60, bs + 16 + (1 - ring) * 60, 34);
        c.stroke();
        c.restore();
      }
    }

    // tiny caption at top of tray (landscape only)
    if (this.landscape) {
      c.save();
      c.font = '700 12px "Yuanti SC", "PingFang SC", sans-serif';
      c.fillStyle = 'rgba(255, 240, 220, 0.6)';
      c.textAlign = 'center';
      c.fillText(`把 ${lvl.name} 拼完整`, this.trayX + trayW / 2, this.trayY - 24);
      c.restore();
    }
  }

  private drawPiece(c: CanvasRenderingContext2D, p: Piece, scale: number, lift: boolean) {
    const cell = this.cell;
    const cx = p.x + cell / 2;
    const cy = p.y + cell / 2;
    const inset = 1.6;
    const size = cell - inset * 2;
    const r = Math.max(10, cell * 0.09);
    c.save();
    c.translate(cx, cy);
    c.scale(scale, scale);
    c.translate(-cx, -cy);
    if (lift) {
      c.shadowColor = 'rgba(10, 5, 30, 0.55)';
      c.shadowBlur = 28;
      c.shadowOffsetY = 12;
    } else {
      c.shadowColor = 'rgba(10, 5, 30, 0.35)';
      c.shadowBlur = 10;
      c.shadowOffsetY = 4;
    }
    rr(c, p.x + inset, p.y + inset, size, size, r);
    c.fillStyle = '#231746';
    c.fill();
    c.shadowColor = 'transparent';
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    // art content clipped
    c.save();
    rr(c, p.x + inset, p.y + inset, size, size, r);
    c.clip();
    const sw = ART_SIZE / this.cols;
    const sh = ART_SIZE / this.rows;
    c.drawImage(this.art, p.sx, p.sy, sw, sh, p.x + inset - 0.5, p.y + inset - 0.5, size + 1, size + 1);
    // glass shine
    c.globalAlpha = 0.16;
    c.fillStyle = lin(c, p.x, p.y, p.x + cell * 0.7, p.y + cell * 0.9, [
      [0, '#ffffff'],
      [0.45, 'rgba(255,255,255,0.25)'],
      [0.46, 'rgba(255,255,255,0)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    c.fillRect(p.x, p.y, cell, cell);
    c.globalAlpha = 1;
    c.restore();
    // dark leading + golden edge
    rr(c, p.x + inset, p.y + inset, size, size, r);
    c.strokeStyle = 'rgba(38, 20, 62, 0.85)';
    c.lineWidth = 3;
    c.stroke();
    rr(c, p.x + inset + 2.2, p.y + inset + 2.2, size - 4.4, size - 4.4, Math.max(6, r - 2));
    c.strokeStyle = lift ? 'rgba(255, 246, 210, 0.95)' : 'rgba(255, 232, 190, 0.5)';
    c.lineWidth = lift ? 2.2 : 1.4;
    c.stroke();
    c.restore();
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.dpr = capCanvasDPR(1.75, 1.25);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.cvsBg.width = this.canvas.width;
    this.cvsBg.height = this.canvas.height;
    this.cols = this.def.cols;
    this.rows = this.def.rows;
    this.computeLayout();
    this.updateStarFields();
    this.drawBg();
    if (!this.pieces.length) {
      this.tabs.forEach((t, i) => {
        t.classList.toggle('active', i === this.level);
        t.setAttribute('aria-pressed', String(i === this.level));
      });
      this.buildPieces();
      this.updateStat();
    } else {
      this.applyLayout();
      this.drawBg();
    }
  }

  private updateStarFields() {
    let s = 12345;
    const rnd = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
    this.stars = Array.from({ length: 34 }, () => ({
      x: rnd() * this.w,
      y: rnd() * this.h,
      r: 2 + rnd() * 5,
      phase: rnd() * 10,
    }));
    this.bokeh = Array.from({ length: 7 }, () => ({
      x: rnd() * this.w,
      y: rnd() * this.h,
      r: 70 + rnd() * 130,
      hue: 250 + rnd() * 130,
      speed: 0.2 + rnd() * 0.4,
      phase: rnd() * 10,
    }));
  }

  private drawBg() {
    const w = this.w;
    const h = this.h;
    if (!w || !h) return;
    const c = this.cvsBg.getContext('2d')!;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, w * 0.3, h);
    g.addColorStop(0, '#1d1a49');
    g.addColorStop(0.45, '#35296e');
    g.addColorStop(0.8, '#513685');
    g.addColorStop(1, '#2a235c');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // radial glow behind board
    const rg = c.createRadialGradient(this.boardX + this.boardSize / 2, this.boardY + this.boardSize / 2, 30, this.boardX + this.boardSize / 2, this.boardY + this.boardSize / 2, Math.max(w, h) * 0.6);
    rg.addColorStop(0, 'rgba(255, 168, 222, 0.24)');
    rg.addColorStop(0.45, 'rgba(120, 130, 255, 0.12)');
    rg.addColorStop(1, 'rgba(20, 14, 50, 0)');
    c.fillStyle = rg;
    c.fillRect(0, 0, w, h);
    // faint rose window rings in the background
    const cx = w * 0.5;
    const cy = h * 0.46;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.arc(cx, cy, Math.min(w, h) * (0.42 + i * 0.12), 0, Math.PI * 2);
      c.strokeStyle = `rgba(220, 190, 255, ${0.07 - i * 0.015})`;
      c.lineWidth = 2;
      c.stroke();
    }
    // bottom mist hills
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 30) {
      c.lineTo(x, h - 42 - Math.sin(x / w * Math.PI * 2.2 + 1) * 18 - Math.sin(x / w * 11) * 4);
    }
    c.lineTo(w, h);
    c.closePath();
    c.fillStyle = 'rgba(18, 16, 52, 0.55)';
    c.fill();
    // little flowers silhouettes on the bottom edge
    for (const [fx, fy, fr, col] of [
      [w * 0.08, h - 30, 26, 'rgba(255, 150, 200, 0.35)'],
      [w * 0.93, h - 42, 30, 'rgba(160, 200, 255, 0.32)'],
      [w * 0.5, h - 8, 18, 'rgba(255, 220, 140, 0.28)'],
    ] as [number, number, number, string][]) {
      c.save();
      c.fillStyle = col;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        c.beginPath();
        c.ellipse(fx + Math.cos(a) * fr * 0.6, fy + Math.sin(a) * fr * 0.6, fr * 0.46, fr * 0.28, a, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('keydown', this.keyHandler);
    this.wrapper.remove();
    this.ctx.ui.hudRoot.innerHTML = '';
    this.ctx.ui.setGameStat(null);
  }
}

void easeOutBack;
