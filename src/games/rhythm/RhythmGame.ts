import * as THREE from 'three';
import type { Game } from '../../core/stage';
import type { GameContext } from '../types';
import { createComposer, createMotes, glowSprite, mesh, resizeComposer, SparkleBurst, starSprite, toon } from '../../core/threekit';
import {
  PALETTE,
  createBalloon,
  createBunting,
  createClouds,
  createFlower,
  createLilyPad,
  createMushroom,
  createSky,
  createTree,
  type SkyHandle,
} from '../../core/garden';
import { createBug, type BugCharacter } from '../../core/bugs';
import { audio } from '../../core/audio';
import { clamp, damp, easeOutCubic, lerp, rand } from '../../core/utils';
import { icon } from '../../ui/icons';

const LANE_COLORS = [0xff5b9e, 0xff8536, 0xffc422, 0x3fd394, 0x4ba5ff];
const LANE_HEX = ['#ff5b9e', '#ff8536', '#ffc422', '#3fd394', '#4ba5ff'];
const LANE_KEYS = ['D', 'F', '空', 'J', 'K'];
const KEY_MAP: Record<string, number> = { d: 0, f: 1, ' ': 2, j: 3, k: 4 };
const LANE_FREQ = [523.25, 587.33, 659.25, 783.99, 880.0]; // C5 D5 E5 G5 A5
const BPM = 88;
const SPB = 60 / BPM;
const APPROACH = 2.2;
const TARGET_Y = 1.95;
const NOTE_TOP = 9.0;
const FALL_SPEED = (NOTE_TOP - TARGET_Y) / APPROACH;

const PATTERNS: [number, number][][] = [
  [[0, 2], [1, 1], [2, 3], [3, 2]],
  [[0, 1], [1, 2], [2, 3], [3, 4]],
  [[0, 0], [1, 2], [2, 4], [3, 2]],
  [[0, 1], [1, 3], [2, 2], [2.5, 3], [3, 4]],
  [[0, 2], [1, 3], [2, 1], [3, 0]],
  [[0, 0], [1, 1], [2, 2], [3, 3], [3.5, 4]],
  [[0, 4], [1, 3], [2, 1], [3, 0]],
  [[0, 1], [1, 2], [2, 3], [2.5, 2], [3, 1]],
  [[0, 0], [1, 1], [1.5, 2], [2, 3], [3, 4]],
  [[0, 2], [1, 1], [2, 2], [2.5, 3], [3, 4]],
  [[0, 4], [1, 3], [1.5, 2], [2, 1], [3, 0]],
  [[0, 2], [1, 3], [2, 4], [3, 3], [3.5, 2]],
  [[0, 0], [1, 1], [2, 2], [3, 3], [3.5, 4]],
  [[0, 1], [1, 0], [1.5, 2], [2, 1], [3, 3]],
  [[0, 2], [1, 1], [1.5, 0], [2, 2], [3, 3], [3.5, 4]],
  [[0, 1], [1, 2], [1.5, 3], [2, 2], [2.5, 4], [3, 3]],
];

const PROGRESSION = ['C', 'G', 'Am', 'F', 'C', 'F', 'G', 'C', 'Am', 'F', 'C', 'G', 'F', 'G', 'C', 'C'];
const CHORDS: Record<string, number[]> = {
  C: [60, 64, 67, 72],
  G: [59, 62, 67, 71],
  Am: [57, 60, 64, 69],
  F: [57, 60, 65, 69],
};
const BASS: Record<string, number> = { C: 36, G: 43, Am: 45, F: 41 };

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

type Judgement = 'perfect' | 'great' | 'good';

interface ChartNote {
  beat: number;
  time: number;
  lane: number;
  resolved: boolean;
  hit: boolean;
  group: THREE.Group;
}

interface AudioEvent {
  time: number;
  kind: 'tick' | 'kick' | 'snare' | 'hat' | 'bass' | 'chord' | 'melody' | 'sparkle' | 'start';
  freq?: number;
  freqs?: number[];
  dur?: number;
  gain?: number;
}

interface Lane {
  color: number;
  hex: string;
  flower: THREE.Group;
  head: THREE.Group;
  ring: THREE.Mesh;
  shock: THREE.Mesh;
  disc: THREE.Mesh;
  glow: THREE.Sprite;
  guide: THREE.Mesh;
  guideMat: THREE.MeshBasicMaterial;
  leaves: { mesh: THREE.Mesh; side: number }[];
  pulse: number;
}

export class RhythmGame implements Game {
  private ctx: GameContext;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: ReturnType<typeof createComposer>['composer'];
  private bloom: ReturnType<typeof createComposer>['bloom'];
  private sky: SkyHandle;
  private sparkles = new SparkleBurst(700);
  private lanes: Lane[] = [];
  private laneBaseX = [-4.4, -2.2, 0, 2.2, 4.4];
  private laneX = [-4.4, -2.2, 0, 2.2, 4.4];
  private chart: ChartNote[] = [];
  private events: AudioEvent[] = [];
  private eventIndex = 0;
  private bee: BugCharacter;
  private honeycomb!: THREE.Group;
  private motes!: THREE.Points;
  private updaters: ((t: number, dt: number) => void)[] = [];
  private petals: { s: THREE.Sprite; baseX: number; speed: number; phase: number }[] = [];

  private t = 0;
  private started = false;
  private finished = false;
  private finishing = false;
  private songStart = 0;
  private songTime = -10;
  private lastNoteTime = 0;
  private totalBeats = 0;
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private counts = { perfect: 0, great: 0, good: 0, miss: 0 };
  private noteScale = 1;
  // ─── 适龄自适应难度 ───
  // 根据最近命中情况自动调整判定窗口宽度，让年幼玩家也能获得正反馈。
  // assistLevel 0=正常 / 1=宽松 / 2=很宽松（几乎点一下就算命中）
  private assistLevel = 0;
  private recentHits: boolean[] = [];
  private static readonly ASSIST_WINDOWS = [
    { perfect: 0.105, great: 0.225, good: 0.36 },
    { perfect: 0.16, great: 0.34, good: 0.52 },
    { perfect: 0.24, great: 0.48, good: 0.68 },
  ];

  private hudEl: HTMLElement;
  private pads: HTMLButtonElement[] = [];
  private progressEl: HTMLElement;
  private countEl: HTMLElement;
  private judgeEl: HTMLElement;
  private comboEl: HTMLElement;
  private tipEl: HTMLElement;
  private keyHandler: (e: KeyboardEvent) => void;
  private lastCountText = '';
  private judgeTimer = 0;
  private progress = -1;
  private fit = 0;

  constructor(ctx: GameContext) {
    this.ctx = ctx;
    const { stage } = ctx;
    this.renderer = stage.renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x4a3d9c, 28, 70);
    this.camera = new THREE.PerspectiveCamera(44, stage.width / stage.height, 0.1, 420);
    this.camera.position.set(0, 5.2, 12.8);
    this.camera.lookAt(0, 3.9, 0);

    this.sky = createSky(this.scene, {
      top: 0x252a9e,
      horizon: 0xee79bf,
      bottom: 0xffa675,
      sun: 0xfff1ba,
      sunDir: new THREE.Vector3(0.15, 0.12, -0.98),
      nightTop: 0x20258f,
      nightHorizon: 0xdc63ae,
    });
    this.sky.setNight(0.68);

    this.buildLights();
    this.buildStage();
    this.buildLanes();
    this.buildDecor();
    this.bee = createBug('bee', 0.95, false);
    this.bee.group.position.set(-5.2, 3.3, -2.2);
    this.bee.group.rotation.y = 0.35;
    this.scene.add(this.bee.group);

    this.scene.add(this.sparkles.points);
    this.sparkles.setScale(stage.dpr);

    this.buildChart();

    const { composer, bloom } = createComposer(this.renderer, this.scene, this.camera, {
      strength: 0.45,
      radius: 0.55,
      threshold: 1.05,
      vignette: 0.2,
      saturation: 1.08,
    });
    this.composer = composer;
    this.bloom = bloom;

    // HUD
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'rhythm-hud';
    this.hudEl.innerHTML = `
      <div class="rhythm-song">
        <span class="rhythm-song-name">♪ 嗡嗡花园协奏曲</span>
        <div class="rhythm-progress"><i></i></div>
      </div>
      <div class="rhythm-count"></div>
      <div class="rhythm-judge"></div>
      <div class="rhythm-combo"></div>
      <div class="rhythm-pads">
        ${LANE_COLORS.map(
          (c, i) => `
          <button class="rhythm-pad" data-lane="${i}" type="button" style="--c:${LANE_HEX[i]}" aria-label="第 ${i + 1} 朵花">
            ${icon('flower', 26)}
            <span class="rhythm-key">${LANE_KEYS[i]}</span>
          </button>`,
        ).join('')}
      </div>
      <div class="rhythm-tip">花瓣落到花心时，点一下对应颜色的小花</div>
    `;
    ctx.ui.hudRoot.appendChild(this.hudEl);
    this.progressEl = this.hudEl.querySelector('.rhythm-progress i') as HTMLElement;
    this.countEl = this.hudEl.querySelector('.rhythm-count') as HTMLElement;
    this.judgeEl = this.hudEl.querySelector('.rhythm-judge') as HTMLElement;
    this.comboEl = this.hudEl.querySelector('.rhythm-combo') as HTMLElement;
    this.tipEl = this.hudEl.querySelector('.rhythm-tip') as HTMLElement;
    this.pads = Array.from(this.hudEl.querySelectorAll<HTMLButtonElement>('.rhythm-pad'));
    this.pads.forEach((pad, i) => {
      pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.triggerLane(i);
      });
      pad.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    this.hudEl.querySelectorAll<HTMLElement>('.rhythm-pad').forEach((p) => (p.style.touchAction = 'none'));

    this.keyHandler = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k in KEY_MAP) {
        if (this.started && !this.finishing) e.preventDefault();
        this.triggerLane(KEY_MAP[k]);
      }
    };
    window.addEventListener('keydown', this.keyHandler);

    this.resize(stage.width, stage.height);
    this.updateStat();
    this.ctx.ui.setGameStat(`<span class="stat-item"><span class="stat-dew">${icon('music', 17)}</span> 得分 <b>0</b></span><span class="stat-item"><span class="stat-hop">${icon('sparkle', 16)}</span> 连击 <b>0</b></span>`);
  }

  // ------------------------------------------------------------------
  // Scene
  // ------------------------------------------------------------------

  private buildLights() {
    const hemi = new THREE.HemisphereLight(0xffe8f5, 0x3f3a8f, 0.72);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffd9e8, 1.32);
    key.position.set(-5, 12, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -12;
    key.shadow.camera.right = 12;
    key.shadow.camera.top = 12;
    key.shadow.camera.bottom = -8;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 40;
    key.shadow.bias = -0.0005;
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fb8ff, 0.34);
    fill.position.set(7, 5, 6);
    this.scene.add(fill);
    const pinkLight = new THREE.PointLight(0xff7fbf, 8, 22, 2);
    pinkLight.position.set(-4.5, 4.5, 2.2);
    this.scene.add(pinkLight);
    const goldLight = new THREE.PointLight(0xffcf6a, 7, 20, 2);
    goldLight.position.set(4.5, 5, 1.5);
    this.scene.add(goldLight);
    const centerLight = new THREE.PointLight(0x9fd8ff, 6, 20, 2);
    centerLight.position.set(0, 5.2, -2.2);
    this.scene.add(centerLight);
  }

  private buildStage() {
    // dark ground under the whole horizon so the stage never floats over the sky
    const under = new THREE.Mesh(new THREE.CircleGeometry(70, 40), new THREE.MeshBasicMaterial({ color: 0x2a2568 }));
    under.rotation.x = -Math.PI / 2;
    under.position.y = -0.7;
    this.scene.add(under);

    // stage floor with painted pattern
    const tex = document.createElement('canvas');
    tex.width = tex.height = 1024;
    const c = tex.getContext('2d')!;
    c.translate(512, 512);
    const grad = c.createRadialGradient(0, 0, 40, 0, 0, 512);
    grad.addColorStop(0, '#8a6be8');
    grad.addColorStop(0.35, '#5a49bb');
    grad.addColorStop(0.75, '#3a2e86');
    grad.addColorStop(1, '#221c5c');
    c.fillStyle = grad;
    c.beginPath();
    c.arc(0, 0, 512, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      c.strokeStyle = i % 2 ? 'rgba(255, 210, 240, 0.16)' : 'rgba(160, 210, 255, 0.14)';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(Math.cos(a) * 120, Math.sin(a) * 120);
      c.lineTo(Math.cos(a) * 500, Math.sin(a) * 500);
      c.stroke();
    }
    const ringCols = ['#ff8fc0', '#ffc86a', '#8ff0d0', '#8fcfff'];
    [180, 300, 420].forEach((r, i) => {
      c.strokeStyle = ringCols[i];
      c.globalAlpha = 0.5;
      c.lineWidth = 10;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    });
    c.globalAlpha = 1;
    for (let i = 0; i < 50; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 80 + Math.random() * 410;
      c.fillStyle = i % 2 ? 'rgba(255, 244, 200, 0.8)' : 'rgba(255, 190, 236, 0.75)';
      c.beginPath();
      c.arc(Math.cos(a) * r, Math.sin(a) * r, 2 + Math.random() * 4, 0, Math.PI * 2);
      c.fill();
    }
    const floorTex = new THREE.CanvasTexture(tex);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(9.4, 72),
      new THREE.MeshBasicMaterial({ map: floorTex }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.02;
    this.scene.add(floor);

    // softly glowing stage rim
    const rim = mesh(
      new THREE.CylinderGeometry(9.45, 9.7, 0.5, 72),
      toon(0x3b2f86, { emissive: 0x5a48c0, emissiveIntensity: 0.25 }),
    );
    rim.position.y = -0.25;
    this.scene.add(rim);

    // honeycomb stage backdrop
    const hc = document.createElement('canvas');
    hc.width = hc.height = 512;
    const h = hc.getContext('2d')!;
    h.translate(256, 256);
    // dark stained-glass backing disc
    const bgGrad = h.createRadialGradient(0, -30, 20, 0, 0, 250);
    bgGrad.addColorStop(0, '#5f46c4');
    bgGrad.addColorStop(0.55, '#3a298f');
    bgGrad.addColorStop(1, '#221a61');
    h.fillStyle = bgGrad;
    h.beginPath();
    h.arc(0, 0, 242, 0, Math.PI * 2);
    h.fill();
    const R = 32;
    const hex = (cx: number, cy: number, r: number) => {
      h.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) h.moveTo(x, y);
        else h.lineTo(x, y);
      }
      h.closePath();
    };
    h.lineWidth = 4;
    const fills = [
      'rgba(255, 111, 178, 0.72)',
      'rgba(255, 170, 74, 0.72)',
      'rgba(94, 224, 176, 0.68)',
      'rgba(94, 176, 255, 0.72)',
      'rgba(170, 130, 255, 0.72)',
    ];
    let idx = 0;
    for (let row = -8; row <= 8; row++) {
      for (let col = -7; col <= 7; col++) {
        const cx = col * R * 1.732 + (row % 2 ? R * 0.866 : 0);
        const cy = row * R * 1.5;
        if (Math.hypot(cx, cy) > 222) continue;
        hex(cx, cy, R - 3);
        h.fillStyle = fills[idx % fills.length];
        h.fill();
        h.strokeStyle = 'rgba(255, 226, 152, 0.9)';
        h.stroke();
        // tiny inner highlight
        h.fillStyle = 'rgba(255, 255, 255, 0.16)';
        h.beginPath();
        h.arc(cx - 8, cy - 8, R * 0.26, 0, Math.PI * 2);
        h.fill();
        idx++;
      }
    }
    const hcTex = new THREE.CanvasTexture(hc);
    hcTex.colorSpace = THREE.SRGBColorSpace;
    const honeycomb = new THREE.Group();
    honeycomb.position.set(0, 6.35, -6.2);
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(3.05, 64),
      new THREE.MeshBasicMaterial({ map: hcTex, transparent: true, depthWrite: false }),
    );
    honeycomb.add(disc);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(3.08, 0.085, 8, 72),
      new THREE.MeshBasicMaterial({ color: 0xffcf7a }),
    );
    honeycomb.add(halo);
    const halo2 = new THREE.Mesh(
      new THREE.TorusGeometry(3.42, 0.035, 6, 72),
      new THREE.MeshBasicMaterial({ color: 0xff9ed6, transparent: true, opacity: 0.75 }),
    );
    honeycomb.add(halo2);
    const hglow = glowSprite(0xffb56a, 5.5, 0.1);
    hglow.position.z = -0.4;
    honeycomb.add(hglow);
    this.scene.add(honeycomb);
    this.honeycomb = honeycomb;
    this.updaters.push((t) => {
      honeycomb.rotation.z = Math.sin(t * 0.25) * 0.12;
      halo2.rotation.z = t * 0.25;
    });

    // soft faraway hills to frame the stage
    for (const [x, y, z, w, h, color] of [
      [-13, 0.5, -14, 16, 5.2, 0x45349c],
      [13, 0.5, -15, 18, 6.4, 0x3b2d8c],
      [0, -0.4, -18, 22, 4.2, 0x4d3ba6],
    ] as [number, number, number, number, number, number][]) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(1, 24, 16),
        new THREE.MeshBasicMaterial({ color }),
      );
      hill.scale.set(w, h, 6);
      hill.position.set(x, y, z);
      this.scene.add(hill);
    }
    // bunting high across the stage
    const poleMat = toon(PALETTE.woodDark);
    for (const sx of [-1, 1]) {
      const pole = mesh(new THREE.CylinderGeometry(0.07, 0.1, 6.2, 6), poleMat);
      pole.position.set(sx * 7.6, 3.1, -4.4);
      this.scene.add(pole);
    }
    const bunt = createBunting(new THREE.Vector3(-7.6, 6.1, -4.4), new THREE.Vector3(7.6, 6.1, -4.4), 17);
    this.scene.add(bunt);
  }

  private buildLanes() {
    // vertical beam texture
    const bc = document.createElement('canvas');
    bc.width = 32;
    bc.height = 256;
    const bctx = bc.getContext('2d')!;
    const bg = bctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, 'rgba(255,255,255,0)');
    bg.addColorStop(0.35, 'rgba(255,255,255,0.28)');
    bg.addColorStop(0.85, 'rgba(255,255,255,0.55)');
    bg.addColorStop(1, 'rgba(255,255,255,0.85)');
    bctx.fillStyle = bg;
    bctx.fillRect(0, 0, 32, 256);
    const beamTex = new THREE.CanvasTexture(bc);

    for (let i = 0; i < 5; i++) {
      const color = LANE_COLORS[i];
      const x = this.laneX[i];
      // light beam
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 1.8, 10, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.05,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.set(x, 5.6, -0.2);
      this.scene.add(beam);

      // guide strip
      const guideMat = new THREE.MeshBasicMaterial({
        map: beamTex,
        color,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const guide = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 7.4), guideMat);
      guide.position.set(x, 5.55, 0.1);
      this.scene.add(guide);

      // flower
      const flower = createFlower({
        color,
        center: 0xfff0b0,
        stemColor: 0x63cf9b,
        height: 1.12,
        size: 0.54,
        petalCount: 7,
      });
      flower.position.set(x, 0, 0.12);
      flower.scale.setScalar(1.35);
      this.scene.add(flower);
      const head = flower.userData.head as THREE.Group;

      // leaves at base
      const leaves: { mesh: THREE.Mesh; side: number }[] = [];
      for (const sx of [-1, 1]) {
        const leaf = mesh(new THREE.SphereGeometry(0.42, 14, 10), toon(0x6fd79d));
        leaf.scale.set(0.6, 0.13, 1.25);
        leaf.position.set(x + sx * 0.34, 0.2, 0.25);
        leaf.rotation.y = sx * 0.7;
        this.scene.add(leaf);
        leaves.push({ mesh: leaf, side: sx });
      }

      // target ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.055, 8, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, TARGET_Y, 0.55);
      this.scene.add(ring);
      const shock = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.045, 8, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      shock.rotation.x = Math.PI / 2;
      shock.position.set(x, TARGET_Y, 0.55);
      this.scene.add(shock);
      const discMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.76, 32), discMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, TARGET_Y, 0.55);
      this.scene.add(disc);
      const glow = glowSprite(color, 1.5, 0.45);
      glow.position.set(x, TARGET_Y, 0.5);
      this.scene.add(glow);

      this.lanes.push({ color, hex: LANE_HEX[i], flower, head, ring, shock, disc, glow, guide, guideMat, leaves, pulse: 0 });
    }
  }

  private buildDecor() {
    // big bell flowers along the back
    const bellColors = [0xff8fc0, 0xffc266, 0x8fe8d6, 0x8fc9ff, 0xc9a6ff, 0xffa6a0];
    for (let i = 0; i < 11; i++) {
      const x = -7.2 + i * 1.44;
      if (Math.abs(x) < 1.2) continue;
      const fl = createFlower({
        color: bellColors[i % bellColors.length],
        height: 2.0 + (i % 3) * 0.6 + Math.abs(x) * 0.16,
        size: 0.52 + (i % 2) * 0.14,
        bell: true,
        center: 0xfff1b8,
      });
      fl.position.set(x, 0, -3.9 - (i % 2) * 0.7);
      this.scene.add(fl);
    }
    // side mushrooms and little trees
    for (const [x, z, s, c] of [
      [-7.4, 0.6, 1.5, 0xff9ec8],
      [7.2, 0.9, 1.3, 0x9fd8ff],
      [-6.7, -2.0, 1.1, 0xffc266],
      [6.9, -2.3, 1.2, 0xffa6a0],
    ] as [number, number, number, number][]) {
      const m = createMushroom(s, c);
      m.position.set(x, 0, z);
      this.scene.add(m);
    }
    const treeL = createTree({ height: 3.2, foliage: 0x5cbf95, lanterns: true });
    treeL.position.set(-8.6, 0, -5.3);
    this.scene.add(treeL);
    const treeR = createTree({ height: 2.8, foliage: 0x6d9fe0, lanterns: true });
    treeR.position.set(8.7, 0, -5.6);
    this.scene.add(treeR);
    // balloons
    for (const [x, y, z, c, s] of [
      [-7.6, 4.8, -2.6, 0xff9ec7, 0.9],
      [7.8, 5.4, -3.0, 0xffd166, 0.8],
      [5.8, 6.0, -4.2, 0xbfa8ff, 0.65],
    ] as [number, number, number, number, number][]) {
      const b = createBalloon(c, s);
      b.position.set(x, y, z);
      this.scene.add(b);
      const baseY = y;
      this.updaters.push((t) => {
        b.position.y = baseY + Math.sin(t * 0.7 + x) * 0.3;
        b.rotation.z = Math.sin(t * 0.5 + x) * 0.07;
      });
    }
    // star motes and drifting petals
    this.motes = createMotes(90, 0xffe3a0, 0.32, 26, 9, 0.55);
    this.motes.position.y = 0.5;
    this.scene.add(this.motes);
    for (let i = 0; i < 16; i++) {
      const s = starSprite(i % 2 ? 0xffd0ea : 0xfff2b8, rand(0.2, 0.4), 0.7);
      const baseX = rand(-8, 8);
      s.position.set(baseX, rand(2, 9), rand(-4, 3));
      this.scene.add(s);
      this.petals.push({ s, baseX, speed: rand(0.25, 0.6), phase: Math.random() * 10 });
    }

    // floating music notes
    for (let i = 0; i < 5; i++) {
      const note = this.makeNoteShape(i % 2 ? 0xffd0ea : 0xfff2b8);
      const a = (i / 5) * Math.PI * 2 + 0.6;
      note.position.set(Math.cos(a) * 3.3, 4.8 + (i % 3) * 0.5, -3.4 + Math.sin(a) * 0.5);
      this.scene.add(note);
      const base = note.position.clone();
      this.updaters.push((t) => {
        note.position.y = base.y + Math.sin(t * 1.3 + i) * 0.22;
        note.rotation.y = t * 0.5 + i;
      });
    }

    // a little pond edge and lily pads on the sides for charm
    const padL = createLilyPad(1.0, 0x7fd7a6, 0xffb2d6);
    padL.position.set(-6.1, 0.06, 2.1);
    this.scene.add(padL);
    const padR = createLilyPad(0.8, 0x86d9b5, 0xffe08a);
    padR.position.set(6.4, 0.06, 2.2);
    this.scene.add(padR);
  }

  private makeNoteShape(color: number) {
    const g = new THREE.Group();
    const head = mesh(new THREE.SphereGeometry(0.17, 12, 9), toon(color, { emissive: color, emissiveIntensity: 1.2 }));
    head.scale.set(1.2, 0.85, 0.5);
    head.rotation.z = -0.3;
    g.add(head);
    const stem = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.55, 5), toon(color, { emissive: color, emissiveIntensity: 1 }));
    stem.position.set(0.17, 0.25, 0);
    g.add(stem);
    const flag = mesh(new THREE.SphereGeometry(0.13, 10, 8), toon(color, { emissive: color, emissiveIntensity: 1 }));
    flag.scale.set(0.9, 0.5, 0.2);
    flag.position.set(0.27, 0.48, 0);
    flag.rotation.z = 0.6;
    g.add(flag);
    return g;
  }

  // ------------------------------------------------------------------
  // Chart & audio
  // ------------------------------------------------------------------

  private buildChart() {
    this.chart = [];
    this.totalBeats = PATTERNS.length * 4;
    PATTERNS.forEach((pattern, bar) => {
      pattern.forEach(([beatInBar, lane]) => {
        const beat = bar * 4 + beatInBar;
        const note: ChartNote = {
          beat,
          time: beat * SPB,
          lane,
          resolved: false,
          hit: false,
          group: new THREE.Group(),
        };
        // note visual
        const color = LANE_COLORS[lane];
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.4, 18, 14),
          new THREE.MeshBasicMaterial({ color }),
        );
        orb.scale.set(0.92, 1.12, 0.92);
        note.group.add(orb);
        const shine = new THREE.Mesh(
          new THREE.SphereGeometry(0.12, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xfff8e8 }),
        );
        shine.position.set(-0.14, 0.17, 0.32);
        note.group.add(shine);
        const shimmer = new THREE.Mesh(
          new THREE.TorusGeometry(0.46, 0.04, 6, 26),
          new THREE.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0.85 }),
        );
        shimmer.rotation.x = Math.PI / 2;
        note.group.add(shimmer);
        const glow = glowSprite(color, 1.7, 0.42);
        note.group.add(glow);
        note.group.position.set(this.laneX[lane], 12, 0.55);
        note.group.visible = false;
        this.scene.add(note.group);
        this.chart.push(note);
      });
    });
    this.chart.sort((a, b) => a.time - b.time);
    this.lastNoteTime = this.chart[this.chart.length - 1].time;
  }

  private buildAudioEvents() {
    const S = this.songStart;
    const T = (beats: number) => S + beats * SPB;
    const ev: AudioEvent[] = [];
    // count-in
    for (const b of [-3, -2, -1]) {
      ev.push({ time: T(b), kind: 'tick' });
    }
    ev.push({ time: S, kind: 'start' });
    for (let bar = 0; bar < PATTERNS.length; bar++) {
      const chordName = PROGRESSION[bar];
      const base = bar * 4;
      const chord = CHORDS[chordName];
      const root = BASS[chordName];
      ev.push({ time: T(base), kind: 'chord', freqs: chord.map(mtof), dur: SPB * 3.9, gain: 0.032 });
      for (const b of [0, 2]) {
        ev.push({ time: T(base + b), kind: 'bass', freq: mtof(root), dur: SPB * 1.25, gain: 0.12 });
      }
      if (bar >= 4) ev.push({ time: T(base + 3.5), kind: 'bass', freq: mtof(root + 7), dur: SPB * 0.45, gain: 0.06 });
      for (const b of [0, 2]) ev.push({ time: T(base + b), kind: 'kick' });
      for (const b of [1, 3]) ev.push({ time: T(base + b), kind: 'snare' });
      for (let b = 0; b < 4; b += 0.5) {
        ev.push({ time: T(base + b), kind: 'hat', gain: b % 1 === 0 ? 0.022 : 0.032 });
      }
    }
    for (const n of this.chart) {
      ev.push({ time: T(n.beat), kind: 'melody', freq: LANE_FREQ[n.lane], dur: 0.46, gain: 0.14 });
    }
    // ending flourish
    const endBeat = this.totalBeats;
    ev.push({ time: T(endBeat), kind: 'chord', freqs: CHORDS.C.map(mtof), dur: 3.2, gain: 0.045 });
    ev.push({ time: T(endBeat), kind: 'kick' });
    ev.push({ time: T(endBeat), kind: 'bass', freq: mtof(36), dur: 2.2, gain: 0.13 });
    [72, 76, 79, 84, 88].forEach((m, i) => {
      ev.push({ time: T(endBeat) + 0.08 + i * 0.13, kind: 'melody', freq: mtof(m), dur: 1.1, gain: 0.1 });
    });
    ev.push({ time: T(endBeat) + 0.1, kind: 'sparkle' });
    ev.sort((a, b) => a.time - b.time);
    this.events = ev;
    this.eventIndex = 0;
  }

  private scheduleEvent(e: AudioEvent) {
    if (!audio.ctx) return;
    const t = e.time;
    switch (e.kind) {
      case 'tick':
        audio.note(880, t, 0.1, { type: 'sine', gain: 0.1, bus: 'music' });
        audio.note(1320, t + 0.01, 0.1, { type: 'sine', gain: 0.045, bus: 'music' });
        break;
      case 'start':
        audio.chord([523.25, 659.25, 783.99], t, 0.7, 0.06, 'music');
        break;
      case 'kick':
        audio.kick(t, 0.3, 'music');
        break;
      case 'snare':
        audio.snare(t, 0.085, 'music');
        break;
      case 'hat':
        audio.hat(t, e.gain ?? 0.025, 'music');
        break;
      case 'bass':
        audio.note(e.freq!, t, e.dur!, { type: 'triangle', gain: e.gain!, attack: 0.012, release: 0.14, bus: 'music', filter: 480 });
        audio.note(e.freq!, t, e.dur!, { type: 'sine', gain: e.gain! * 0.75, attack: 0.012, release: 0.14, bus: 'music' });
        break;
      case 'chord':
        audio.chord(e.freqs!, t, e.dur!, e.gain ?? 0.035, 'music');
        break;
      case 'melody':
        audio.pluck(e.freq!, t, e.dur ?? 0.45, e.gain ?? 0.14, 'music');
        audio.note(e.freq! * 2, t, 0.22, { type: 'sine', gain: (e.gain ?? 0.14) * 0.22, bus: 'music' });
        break;
      case 'sparkle':
        audio.sfx('sparkle');
        break;
    }
  }

  private clockNow() {
    return audio.ctx ? audio.now : performance.now() / 1000;
  }

  // ------------------------------------------------------------------
  // Lifecycle & interaction
  // ------------------------------------------------------------------

  start() {
    if (this.started) return;
    this.started = true;
    audio.stopMusic();
    this.songStart = this.clockNow() + 3.1;
    this.songTime = -3.1;
    this.buildAudioEvents();
    this.resetHud();
    this.ctx.ui.gameToast('跟着花蜜的节拍，一起点一点吧！', 'music');
    window.setTimeout(() => this.tipEl.classList.add('fade'), 9000);
  }

  private resetHud() {
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    this.updateStat();
    this.comboEl.classList.remove('show');
    this.judgeEl.classList.remove('show');
    this.progressEl.style.width = '0%';
    this.countEl.className = 'rhythm-count';
    this.lastCountText = '';
  }

  private updateStat() {
    this.ctx.ui.setGameStat(`
      <span class="stat-item"><span class="stat-dew">${icon('music', 17)}</span><span class="stat-k">得分 </span><b>${this.score}</b></span>
      <span class="stat-item"><span class="stat-hop">${icon('sparkle', 16)}</span><span class="stat-k">连击 </span><b>${this.combo}</b></span>
    `);
  }

  private pulsePad(lane: number) {
    const pad = this.pads[lane];
    if (!pad) return;
    pad.classList.remove('hit');
    void pad.offsetWidth;
    pad.classList.add('hit');
    window.setTimeout(() => pad.classList.remove('hit'), 150);
  }

  private triggerLane(lane: number) {
    if (!this.started || this.finishing || lane < 0 || lane > 4) return;
    const laneObj = this.lanes[lane];
    if (laneObj) laneObj.pulse = 1;
    this.pulsePad(lane);
    const st = this.songTime;
    if (st < -0.4) {
      audio.pluck(LANE_FREQ[lane], this.clockNow(), 0.18, 0.06, 'sfx');
      return;
    }
    let best: ChartNote | null = null;
    let bestDiff = Infinity;
    const windows = RhythmGame.ASSIST_WINDOWS[this.assistLevel];
    for (const n of this.chart) {
      if (n.lane !== lane || n.resolved) continue;
      const diff = Math.abs(n.time - st);
      if (diff <= windows.good && diff < bestDiff) {
        best = n;
        bestDiff = diff;
      }
    }
    const now = this.clockNow();
    if (!best) {
      audio.pluck(LANE_FREQ[lane], now, 0.16, 0.055, 'sfx');
      this.spawnRingParticles(lane, 4);
      return;
    }
    best.resolved = true;
    best.hit = true;
    best.group.visible = false;
    const judgement: Judgement = bestDiff <= windows.perfect ? 'perfect' : bestDiff <= windows.great ? 'great' : 'good';
    this.trackAssist(true);
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    const base = judgement === 'perfect' ? 300 : judgement === 'great' ? 200 : 100;
    this.score += base + Math.min(30, this.combo) * 5;
    this.counts[judgement]++;
    this.showJudge(judgement);
    this.updateStat();
    this.updateCombo();
    // sound feedback
    audio.pluck(LANE_FREQ[lane] * 2, now, 0.25, 0.085, 'sfx');
    if (judgement === 'perfect') audio.sfx('bubble');
    // visuals
    const pos = new THREE.Vector3(this.laneX[lane], TARGET_Y, 0.65);
    this.sparkles.spawn(pos, this.lanes[lane].color, judgement === 'perfect' ? 26 : 18, {
      speed: judgement === 'perfect' ? 3.4 : 2.6,
      gravity: 0.7,
      size: 0.42,
      life: 0.9,
      spread: 0.2,
    });
    if (judgement === 'perfect') {
      this.sparkles.spawn(pos, 0xfff6c8, 12, { speed: 2.2, gravity: 0.2, size: 0.5, life: 1.1, spread: 0.3 });
    }
    if (this.combo > 0 && this.combo % 10 === 0) {
      this.bee.cheer();
      this.ctx.ui.gameToast(`${this.combo} 连击！甜甜转了个圈～`, 'sparkle');
    }
  }

  private spawnRingParticles(lane: number, count: number) {
    const pos = new THREE.Vector3(this.laneX[lane], TARGET_Y, 0.65);
    this.sparkles.spawn(pos, this.lanes[lane].color, count, { speed: 1.1, gravity: 0.3, size: 0.24, life: 0.5, spread: 0.4 });
  }

  private showJudge(j: Judgement) {
    const text = j === 'perfect' ? '太棒啦！' : j === 'great' ? '真准！' : '不错哦～';
    this.judgeEl.textContent = text;
    this.judgeEl.className = `rhythm-judge show ${j}`;
    window.clearTimeout(this.judgeTimer);
    this.judgeTimer = window.setTimeout(() => this.judgeEl.classList.remove('show'), 520);
  }

  private updateCombo() {
    if (this.combo >= 3) {
      this.comboEl.innerHTML = `<span>连击</span><b>× ${this.combo}</b>`;
      this.comboEl.classList.add('show');
      this.comboEl.classList.remove('pop');
      void this.comboEl.offsetWidth;
      this.comboEl.classList.add('pop');
    } else if (this.combo === 0) {
      this.comboEl.classList.remove('show');
    }
  }

  private missNote(note: ChartNote) {
    note.resolved = true;
    note.hit = false;
    note.group.visible = false;
    this.counts.miss++;
    this.trackAssist(false);
    if (this.combo > 0) {
      this.combo = 0;
      this.updateCombo();
      this.updateStat();
    }
  }

  /**
   * 适龄自适应难度：追踪最近 16 个音符的命中情况，
   * 命中率低时自动放宽判定窗口，让孩子始终能获得正反馈。
   */
  private trackAssist(hit: boolean) {
    this.recentHits.push(hit);
    if (this.recentHits.length > 16) this.recentHits.shift();
    if (this.recentHits.length < 8) return;
    const hits = this.recentHits.filter(Boolean).length;
    const rate = hits / this.recentHits.length;
    if (rate < 0.3 && this.assistLevel < 2) {
      this.assistLevel++;
      this.recentHits.length = 0; // 重新统计
    } else if (rate > 0.75 && this.assistLevel > 0) {
      this.assistLevel--;
      this.recentHits.length = 0;
    }
  }

  private finishSong() {
    if (this.finishing) return;
    this.finishing = true;
    this.finished = true;
    this.countEl.classList.remove('show');
    this.judgeEl.classList.remove('show');
    this.bee.cheer();
    audio.sfx('magic');
    this.ctx.ui.flash('#ffeab8');
    this.ctx.ui.celebrate();
    for (let i = 0; i < 4; i++) {
      const lane = Math.floor(Math.random() * 5);
      const pos = new THREE.Vector3(this.laneX[lane], TARGET_Y + 0.4, 0.7);
      this.sparkles.spawn(pos, LANE_COLORS[lane], 40, { speed: 4.2, gravity: -0.4, size: 0.5, life: 2.2, spread: 0.5 });
    }
    const total = this.chart.length;
    const acc = (this.counts.perfect * 1 + this.counts.great * 0.82 + this.counts.good * 0.55) / total;
    const stars = acc >= 0.72 ? 3 : acc >= 0.4 ? 2 : 1;
    const message =
      stars === 3
        ? '整座花园都跟着你的节拍亮起来啦！甜甜说你是最棒的小小鼓手！'
        : stars === 2
          ? '花蜜音符跳得真好听，花园里的灯都为你亮啦！'
          : '你和甜甜一起完成了第一场花园音乐会，真勇敢！再来一次会更闪亮哦。';
    window.setTimeout(() => {
      this.ctx.onFinish({
        stars,
        message,
        statText: `得分 ${this.score}  ·  最高连击 ${this.maxCombo}  ·  太棒 ${this.counts.perfect} / 真准 ${this.counts.great} / 不错 ${this.counts.good}`,
      });
    }, 1900);
  }

  // ------------------------------------------------------------------
  // Update & render
  // ------------------------------------------------------------------

  update(dt: number, _t: number) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.sparkles.update(dt);
    this.bee.update(this.t, dt);
    if (this.started) {
      this.songTime = this.clockNow() - this.songStart;
      // schedule audio ahead
      const horizon = this.clockNow() + 0.35;
      while (this.eventIndex < this.events.length && this.events[this.eventIndex].time <= horizon) {
        this.scheduleEvent(this.events[this.eventIndex]);
        this.eventIndex++;
      }
    }
    const st = this.songTime;

    // countdown display
    if (this.started && !this.finishing) {
      let text = '';
      let cls = 'rhythm-count';
      if (st < 0) {
        text = String(Math.min(3, Math.ceil(-st)));
      } else if (st < 0.85) {
        text = '开始！';
        cls += ' go';
      }
      if (text !== this.lastCountText) {
        this.lastCountText = text;
        this.countEl.textContent = text;
        this.countEl.className = text ? `${cls} show` : 'rhythm-count';
        if (text) {
          void this.countEl.offsetWidth;
          this.countEl.classList.add('pop');
          if (text === '开始！') audio.sfx('chime');
        }
      }
    }

    // notes
    const noteScale = this.noteScale;
    for (const n of this.chart) {
      if (n.resolved) {
        n.group.visible = false;
        continue;
      }
      const y = TARGET_Y + (n.time - st) * FALL_SPEED;
      const show = this.started && !this.finishing && y <= NOTE_TOP + 0.2 && y >= TARGET_Y - 0.25;
      n.group.visible = show;
      if (show) {
        n.group.position.set(this.laneX[n.lane], y, 0.55);
        n.group.scale.setScalar(noteScale * (0.92 + 0.08 * Math.sin(this.t * 6 + n.beat)));
        n.group.rotation.y = Math.sin(this.t * 2 + n.beat) * 0.25;
      }
      if (this.started && !n.resolved && st > n.time + 0.38) {
        this.missNote(n);
      }
    }

    // progress
    if (this.started) {
      const p = clamp(st / Math.max(0.1, this.lastNoteTime), 0, 1);
      if (Math.abs(p - this.progress) > 0.004) {
        this.progress = p;
        this.progressEl.style.width = `${(p * 100).toFixed(1)}%`;
      }
      if (!this.finishing && st > this.lastNoteTime + 1.9) this.finishSong();
    }

    // lane visuals & beat pulse
    const beat = this.started && st >= -0.2 ? st / SPB : this.t * 0.9;
    const beatFrac = beat - Math.floor(beat);
    const beatPulse = Math.exp(-beatFrac * 5.5);
    this.lanes.forEach((ln, i) => {
      ln.pulse = damp(ln.pulse, 0, 7, dt);
      const x = this.laneX[i];
      ln.flower.position.x = x;
      ln.head.scale.setScalar(1 + ln.pulse * 0.16 + beatPulse * 0.025);
      ln.head.rotation.y += dt * 0.25;
      ln.ring.position.x = x;
      ln.shock.position.x = x;
      ln.disc.position.x = x;
      ln.glow.position.x = x;
      ln.guide.position.x = x;
      const rs = 1 + ln.pulse * 0.32 + beatPulse * 0.05;
      ln.ring.scale.setScalar(rs);
      (ln.ring.material as THREE.MeshBasicMaterial).opacity = 0.55 + beatPulse * 0.25 + ln.pulse * 0.4;
      // shock ring expands after hit
      const sp = ln.pulse;
      ln.shock.scale.setScalar(1 + (1 - sp) * 1.1);
      (ln.shock.material as THREE.MeshBasicMaterial).opacity = sp * 0.75;
      (ln.disc.material as THREE.MeshBasicMaterial).opacity = 0.12 + beatPulse * 0.1 + ln.pulse * 0.25;
      ln.guideMat.opacity = 0.22 + beatPulse * 0.12 + ln.pulse * 0.3;
      (ln.glow.material as THREE.SpriteMaterial).opacity = 0.25 + beatPulse * 0.15 + ln.pulse * 0.4;
    });
    // backdrop & ambience
    this.bloom.strength = 0.4 + beatPulse * 0.1 + (this.finishing ? 0.18 : 0);
    const targetY = 3.3 + Math.sin(this.t * 2.2) * 0.12 + beatPulse * 0.05;
    this.bee.group.position.y = targetY;
    this.bee.group.position.x =
      -5.2 * lerp(1, 0.56, this.fit) + Math.sin(this.t * 1.1) * 0.45 * (1 - this.fit * 0.7);
    this.bee.group.rotation.z = Math.sin(this.t * 2.2) * 0.08;
    this.honeycomb.rotation.z += dt * 0.03;
    this.updaters.forEach((fn) => fn(this.t, dt));
    (this.motes.material as THREE.ShaderMaterial).uniforms.uTime.value = this.t;
    for (const p of this.petals) {
      p.s.position.y -= p.speed * dt;
      if (p.s.position.y < 1) p.s.position.y = 9.5;
      p.s.position.x = p.baseX + Math.sin(this.t * 0.4 + p.phase) * 0.6;
      (p.s.material as THREE.SpriteMaterial).rotation += dt * 0.5;
    }

    // camera breathing
    const camX = Math.sin(this.t * 0.35) * 0.16 + (Math.random() - 0.5) * beatPulse * 0.02;
    const camY = lerp(5.2, 6.2, this.fit) + Math.sin(this.t * 0.6) * 0.05;
    this.camera.position.x = camX;
    this.camera.position.y = camY;
    this.camera.lookAt(0, lerp(3.9, 3.8, this.fit), 0);
  }

  render() {
    this.composer.render();
  }

  resize(w: number, h: number) {
    this.ctx.stage.resize(w, h);
    const aspect = w / h;
    this.fit = clamp((1.25 - aspect) / 0.8, 0, 1);
    this.camera.aspect = aspect;
    this.camera.fov = lerp(44, 48, this.fit);
    this.camera.updateProjectionMatrix();
    this.camera.position.z = lerp(12.8, 19.4, this.fit);
    this.camera.position.y = lerp(5.2, 6.2, this.fit);
    const scale = lerp(1, 0.62, this.fit);
    this.laneX = this.laneBaseX.map((x) => x * scale);
    this.noteScale = 1 + this.fit * 0.28;
    // move lanes objects
    this.lanes.forEach((ln, i) => {
      const x = this.laneX[i];
      ln.flower.position.x = x;
      ln.ring.position.x = x;
      ln.shock.position.x = x;
      ln.disc.position.x = x;
      ln.glow.position.x = x;
      ln.guide.position.x = x;
      ln.leaves.forEach((l) => (l.mesh.position.x = x + l.side * 0.34));
    });
    for (const n of this.chart) {
      n.group.position.x = this.laneX[n.lane];
      n.group.scale.setScalar(this.noteScale);
    }
    resizeComposer(this.composer, this.bloom, this.ctx.stage, w, h);
    this.sparkles.setScale(this.ctx.stage.dpr);
  }

  dispose() {
    window.removeEventListener('keydown', this.keyHandler);
    window.clearTimeout(this.judgeTimer);
    this.ctx.ui.hudRoot.innerHTML = '';
    this.ctx.ui.setGameStat(null);
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.composer.dispose();
  }
}

void easeOutCubic;
void rand;
