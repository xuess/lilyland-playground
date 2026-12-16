import * as THREE from 'three';
import type { Game } from '../../core/stage';
import type { GameContext } from '../types';
import {
  addOutline,
  cloudSprite,
  createComposer,
  createMotes,
  glowSprite,
  mesh,
  RoundedBoxGeometry,
  resizeComposer,
  SparkleBurst,
  starSprite,
  toon,
} from '../../core/threekit';
import {
  PALETTE,
  createBalloon,
  createClouds,
  createDistantIsland,
  createFence,
  createFlower,
  createGrassTuft,
  createLantern,
  createLilyPad,
  createMushroom,
  createPond,
  createRainbow,
  createSky,
  createSteppingStone,
  type SkyHandle,
} from '../../core/garden';
import { createBug, type BugCharacter } from '../../core/bugs';
import { audio } from '../../core/audio';
import { clamp, damp, easeOutBack, easeOutCubic, lerp, rand } from '../../core/utils';
import { icon } from '../../ui/icons';

type ItemId = 'room' | 'lantern' | 'slide' | 'swing' | 'flower' | 'bird' | 'pinwheel' | 'flag' | 'mushroom' | 'star';

interface ItemDef {
  id: ItemId;
  name: string;
  emoji: string;
  wish?: 'lantern' | 'slide' | 'flower';
}

const ITEMS: ItemDef[] = [
  { id: 'room', name: '小房间', emoji: '🏠' },
  { id: 'lantern', name: '小灯笼', emoji: '🏮', wish: 'lantern' },
  { id: 'slide', name: '滑滑梯', emoji: '🛝', wish: 'slide' },
  { id: 'swing', name: '秋千', emoji: '🎠' },
  { id: 'flower', name: '花盆', emoji: '🪴', wish: 'flower' },
  { id: 'bird', name: '鸟屋', emoji: '🐦' },
  { id: 'pinwheel', name: '小风车', emoji: '🎡' },
  { id: 'flag', name: '小彩旗', emoji: '🚩' },
  { id: 'mushroom', name: '蘑菇凳', emoji: '🍄' },
  { id: 'star', name: '星星灯', emoji: '⭐' },
];

const SLOTS: [number, number, number][] = [
  [-2.8, 3.0, 0.7],
  [2.8, 3.05, 0.7],
  [-4.0, 5.2, 0.35],
  [4.0, 5.25, 0.35],
  [-2.0, 7.4, 0.5],
  [2.0, 7.4, 0.5],
  [0, 9.1, 0.35],
  [-5.2, 6.85, -0.2],
  [5.2, 6.85, -0.2],
];

type Layout = (ItemId | null)[];

interface SlotObj {
  pos: THREE.Vector3;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  plus: THREE.Sprite;
  disc: THREE.Mesh;
  hit: THREE.Mesh;
}

interface Placed {
  slot: number;
  item: ItemId;
  group: THREE.Group;
  popT: number;
  tick?: (t: number, dt: number) => void;
}

interface Wish {
  key: 'lantern' | 'slide' | 'flower';
  label: string;
  need: number;
  emoji: string;
}

const WISHES: Wish[] = [
  { key: 'lantern', label: '灯笼', need: 3, emoji: '🏮' },
  { key: 'slide', label: '滑梯', need: 1, emoji: '🛝' },
  { key: 'flower', label: '花盆', need: 2, emoji: '🪴' },
];

const ITEM_IDS = ITEMS.map((i) => i.id);

function starShape(outer: number, inner: number, points = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function createPlusTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.shadowColor = '#ffe9a0';
  ctx.shadowBlur = 16;
  ctx.fillStyle = 'rgba(255, 252, 238, 0.95)';
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ff9d6e';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(64, 42);
  ctx.lineTo(64, 86);
  ctx.moveTo(42, 64);
  ctx.lineTo(86, 64);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class BuildGame implements Game {
  private ctx: GameContext;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: ReturnType<typeof createComposer>['composer'];
  private bloom: ReturnType<typeof createComposer>['bloom'];
  private sky: SkyHandle;
  private sparkles = new SparkleBurst(700);
  private slots: SlotObj[] = [];
  private placed: Placed[] = [];
  private layout: Layout = new Array(SLOTS.length).fill(null);
  private history: Layout[] = [];
  private selected: ItemId = 'room';
  private charm: BugCharacter;
  private motes!: THREE.Points;
  private ambientUpdaters: ((t: number, dt: number) => void)[] = [];
  private petals: { s: THREE.Sprite; baseX: number; speed: number; phase: number }[] = [];
  private clouds!: THREE.Group;
  private hitMeshes: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointer = new THREE.Vector2();
  private pointerTarget = new THREE.Vector2();
  private hoverSlot = -1;
  private t = 0;
  private started = false;
  private finished = false;
  private fit = 0;
  private clearArmed = false;
  private clearTimer = 0;
  private finishTimer = 0;
  private completedWishes = new Set<string>();
  private prevWishes = new Set<string>();
  private plusTex = createPlusTexture();
  private camBase = new THREE.Vector3(0.8, 7.2, 19.6);
  private camLook = new THREE.Vector3(0, 6.3, 0);

  private hudEl!: HTMLElement;
  private slotButtons: HTMLButtonElement[] = [];
  private wishEls: HTMLElement[] = [];
  private clearBtn!: HTMLButtonElement;
  private tipEl!: HTMLElement;
  private formEl!: HTMLElement;
  private keyHandler!: (e: KeyboardEvent) => void;

  constructor(ctx: GameContext) {
    this.ctx = ctx;
    const { stage } = ctx;
    this.renderer = stage.renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffdfc9, 44, 120);
    this.camera = new THREE.PerspectiveCamera(40, stage.width / stage.height, 0.1, 420);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(this.camLook);

    this.sky = createSky(this.scene, {
      top: 0x56b8ff,
      horizon: 0xc6e2ff,
      bottom: 0xffd9cd,
      sun: 0xfff2c0,
      sunDir: new THREE.Vector3(-0.4, 0.38, -0.78),
    });

    this.buildLights();
    this.buildIsland();
    this.buildSkyDecor();
    this.buildTree();
    this.buildBaseHouse();
    this.buildSlots();
    this.buildDecor();

    this.charm = createBug('snail', 0.82, false);
    this.charm.group.position.set(-1.42, 4.2, 1.32);
    this.charm.group.rotation.y = 0.16;
    this.scene.add(this.charm.group);

    this.motes = createMotes(120, 0xfff0ba, 0.3, 28, 11, 0.55);
    this.motes.position.y = 0.5;
    this.scene.add(this.motes);
    for (let i = 0; i < 16; i++) {
      const s = starSprite(i % 2 ? 0xffd0e6 : 0xfff2bc, rand(0.16, 0.32), 0.7);
      const baseX = rand(-9, 9);
      s.position.set(baseX, rand(2, 11), rand(-3, 5));
      this.scene.add(s);
      this.petals.push({ s, baseX, speed: rand(0.2, 0.5), phase: Math.random() * 10 });
    }

    this.scene.add(this.sparkles.points);
    this.sparkles.setScale(stage.dpr);

    const { composer, bloom } = createComposer(this.renderer, this.scene, this.camera, {
      strength: 0.4,
      radius: 0.55,
      threshold: 1.05,
      vignette: 0.16,
      saturation: 1.08,
    });
    this.composer = composer;
    this.bloom = bloom;

    // load saved layout
    const saved = this.ctx.save.state.build;
    if (Array.isArray(saved) && saved.length === SLOTS.length) {
      for (let i = 0; i < SLOTS.length; i++) {
        const v = saved[i];
        this.layout[i] = typeof v === 'string' && ITEM_IDS.includes(v as ItemId) ? (v as ItemId) : null;
      }
    }

    this.buildHud();
    this.bindEvents();
    this.resize(stage.width, stage.height);
    this.rebuildItems(false);
    this.updateWishes(false);
    this.updateStat();
  }

  // ------------------------------------------------------------------
  // Scene building
  // ------------------------------------------------------------------

  private buildLights() {
    const hemi = new THREE.HemisphereLight(0xfff4e6, 0x8fca9b, 0.92);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff0cf, 1.82);
    sun.position.set(-8, 16, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -14;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 55;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xa9d8ff, 0.24);
    fill.position.set(9, 6, 5);
    this.scene.add(fill);
    const warm = new THREE.PointLight(0xffc48a, 5, 14, 2);
    warm.position.set(0, 5.2, 2.6);
    this.scene.add(warm);
  }

  private buildIsland() {
    const island = new THREE.Group();
    this.scene.add(island);
    const top = mesh(new THREE.CylinderGeometry(7.9, 8.1, 0.5, 56), toon(PALETTE.grass));
    top.position.y = -0.2;
    top.receiveShadow = true;
    island.add(top);
    const rim = mesh(new THREE.TorusGeometry(7.95, 0.16, 8, 64), toon(PALETTE.grassDark));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    island.add(rim);
    const soil = mesh(new THREE.CylinderGeometry(7.9, 3.8, 3.0, 44), toon(PALETTE.soil));
    soil.position.y = -1.9;
    island.add(soil);
    const tip = mesh(new THREE.ConeGeometry(3.8, 3.2, 22), toon(PALETTE.soilDark));
    tip.rotation.x = Math.PI;
    tip.position.y = -4.9;
    island.add(tip);
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      const tuft = createGrassTuft(i % 2 ? 0x79cd8a : 0x66bd80, 0.3 + Math.random() * 0.25, 3);
      tuft.position.set(Math.cos(a) * 7.75, 0.02, Math.sin(a) * 7.75);
      tuft.rotation.y = Math.random() * 6;
      island.add(tuft);
    }
    // soft patches
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.8 + Math.random() * 5.3;
      const patch = new THREE.Mesh(
        new THREE.CircleGeometry(0.5 + Math.random() * 0.9, 16),
        toon(i % 2 ? PALETTE.grassLight : 0x7bd18b, { transparent: true, opacity: 0.5 }),
      );
      patch.rotation.x = -Math.PI / 2;
      patch.rotation.z = Math.random() * 6;
      patch.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
      patch.scale.y = 0.6;
      island.add(patch);
    }
    // path stones
    const pts: [number, number][] = [
      [0.2, 7.3],
      [0.6, 6.1],
      [1.0, 5.0],
      [1.4, 3.9],
      [1.8, 2.9],
      [2.1, 2.0],
    ];
    pts.forEach(([x, z], i) => {
      const st = createSteppingStone(0.6 - i * 0.04, i % 2 ? 0xffeccf : 0xfff4dd);
      st.position.set(x, 0.04, z);
      st.rotation.y = i;
      island.add(st);
    });

    // pond front-left
    const pond = createPond(1.8);
    pond.scale.setScalar(0.78);
    pond.position.set(-4.6, 0.05, 3.4);
    island.add(pond);
    const pad = createLilyPad(0.72, 0x82d99a, 0xffb6d8);
    pad.position.set(-4.9, 0.08, 3.7);
    island.add(pad);
    const pad2 = createLilyPad(0.48, 0x77d090, null);
    pad2.position.set(-3.8, 0.08, 2.8);
    island.add(pad2);

    // flowers around the edge
    const flowerCols = [0xff9fc7, 0xffcf7e, 0xffe98a, 0xb9a2ff, 0x9fd8ff, 0xffa2a2];
    for (const [x, z, s, h] of [
      [-6.5, 1.6, 0.34, 1.1],
      [-6.2, 4.9, 0.3, 0.9],
      [-3.1, 6.0, 0.26, 0.7],
      [3.3, 6.3, 0.3, 0.85],
      [6.4, 4.4, 0.34, 1.05],
      [6.7, 1.4, 0.28, 0.8],
      [-5.6, -3.6, 0.3, 0.9],
      [5.7, -3.6, 0.3, 0.9],
      [-6.6, -1.2, 0.26, 0.8],
      [6.4, -1.0, 0.28, 0.85],
      [2.6, 5.9, 0.24, 0.65],
      [-1.6, 6.5, 0.22, 0.6],
    ] as [number, number, number, number][]) {
      const fl = createFlower({
        color: flowerCols[Math.floor(Math.abs(x * 3 + z)) % flowerCols.length],
        height: h,
        size: s,
        petalCount: 6,
      });
      fl.position.set(x, 0.03, z);
      fl.rotation.y = x;
      island.add(fl);
    }
    for (const [x, z, sc, c] of [
      [-6.4, 3.3, 0.7, 0xff9bb0],
      [6.0, 5.5, 0.6, 0xffc27a],
      [4.9, 2.8, 0.42, 0xff9fc0],
      [-5.5, 5.5, 0.45, 0xffc27a],
    ] as [number, number, number, number][]) {
      const m = createMushroom(sc, c);
      m.position.set(x, 0.03, z);
      island.add(m);
    }
    for (const [x, z, rot] of [
      [-6.7, 0.0, 0.35],
      [6.8, 0.2, -0.35],
    ] as [number, number, number][]) {
      const fence = createFence(2.8);
      fence.position.set(x, 0.03, z);
      fence.rotation.y = rot;
      island.add(fence);
    }
    // little mailbox by the path
    const mailbox = new THREE.Group();
    const mpost = mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.9, 6), toon(PALETTE.woodDark));
    mpost.position.y = 0.45;
    mailbox.add(mpost);
    const mbox = mesh(new RoundedBoxGeometry(0.42, 0.32, 0.34, 2, 0.08), toon(0xff9fc0));
    mbox.position.y = 1.02;
    mailbox.add(mbox);
    const mflag = mesh(new THREE.BoxGeometry(0.04, 0.2, 0.04), toon(0xffe07a));
    mflag.position.set(0.24, 1.1, 0);
    mailbox.add(mflag);
    mailbox.position.set(-0.9, 0.02, 6.1);
    mailbox.rotation.y = 0.4;
    island.add(mailbox);
  }

  private buildSkyDecor() {
    this.clouds = createClouds(10, 68, 24);
    this.scene.add(this.clouds);
    this.ambientUpdaters.push((t) => (this.clouds.userData.update as (t: number) => void)?.(t));
    // fluffy clouds placed low on the horizon so they sit behind the tree
    for (const [x, y, z, sx, sy, o] of [
      [-15, 11.4, -24, 12, 5.6, 0.72],
      [16, 12.8, -27, 13, 6.0, 0.68],
      [-9, 8.4, -34, 10, 4.6, 0.55],
      [22, 8.0, -22, 8, 3.8, 0.6],
      [-24, 9.2, -20, 8, 3.8, 0.55],
    ] as [number, number, number, number, number, number][]) {
      const cloud = cloudSprite(o);
      cloud.position.set(x, y, z);
      cloud.scale.set(sx, sy, 1);
      this.scene.add(cloud);
    }
    const rainbow = createRainbow(new THREE.Vector3(27, 2, -64), 1.6, 0.3);
    this.scene.add(rainbow);
    for (const [x, y, z, s] of [
      [-26, 6, -52, 1.05],
      [25, 11, -58, 0.9],
      [5, 17, -74, 0.8],
    ] as [number, number, number, number][]) {
      const isle = createDistantIsland(s);
      isle.position.set(x, y, z);
      isle.rotation.y = Math.random() * 6;
      this.scene.add(isle);
      this.ambientUpdaters.push((t) => {
        isle.position.y = y + Math.sin(t * 0.25 + x) * 0.5;
        isle.rotation.y += 0.0008;
      });
    }
    for (const [x, y, z, c, s] of [
      [-7.6, 7.2, -1.6, 0xff9ec7, 0.9],
      [7.8, 8.0, -1.4, 0xffd166, 0.8],
      [6.4, 10.2, -3.2, 0xbfa8ff, 0.6],
    ] as [number, number, number, number, number][]) {
      const b = createBalloon(c, s);
      b.position.set(x, y, z);
      this.scene.add(b);
      this.ambientUpdaters.push((t) => {
        b.position.y = y + Math.sin(t * 0.7 + x) * 0.35;
        b.rotation.z = Math.sin(t * 0.5 + x) * 0.06;
      });
    }
  }

  private buildTree() {
    const tree = new THREE.Group();
    this.scene.add(tree);
    const brown = toon(0xb57c55);
    const brownDark = toon(0x8f5f45);

    // roots
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const root = mesh(new THREE.ConeGeometry(0.32, 1.6, 6), brownDark);
      root.position.set(Math.cos(a) * 0.95, 0.35, Math.sin(a) * 0.95 - 0.15);
      root.rotation.z = -Math.cos(a) * 1.2;
      root.rotation.x = Math.sin(a) * 1.2;
      tree.add(root);
    }
    // trunk segments
    const t1 = mesh(new THREE.CylinderGeometry(0.56, 0.82, 3.3, 12), brown, 0, 1.65, -0.18, true);
    t1.rotation.z = 0.025;
    tree.add(t1);
    const t2 = mesh(new THREE.CylinderGeometry(0.43, 0.58, 3.3, 12), brown, -0.06, 4.8, -0.22, true);
    t2.rotation.z = -0.03;
    tree.add(t2);
    const t3 = mesh(new THREE.CylinderGeometry(0.27, 0.44, 3.0, 12), brown, 0.02, 7.9, -0.18, true);
    t3.rotation.z = 0.03;
    tree.add(t3);
    // bark rings
    for (const [y, r] of [
      [2.7, 0.65],
      [4.5, 0.56],
      [6.3, 0.46],
      [8.0, 0.38],
    ] as [number, number][]) {
      const knot = mesh(new THREE.TorusGeometry(r, 0.06, 6, 20), brownDark);
      knot.rotation.x = Math.PI / 2;
      knot.position.set(0, y, -0.2);
      tree.add(knot);
    }
    const hollow = mesh(new THREE.CircleGeometry(0.24, 16), toon(0x5c3a35));
    hollow.position.set(0.32, 2.4, 0.42);
    hollow.rotation.y = 0.55;
    tree.add(hollow);

    // branches
    const branches: [THREE.Vector3, THREE.Vector3, THREE.Vector3, number][] = [
      [new THREE.Vector3(0, 2.7, -0.15), new THREE.Vector3(-1.5, 2.45, 0.3), new THREE.Vector3(-2.65, 2.7, 0.55), 0.2],
      [new THREE.Vector3(0, 2.8, -0.15), new THREE.Vector3(1.5, 2.5, 0.3), new THREE.Vector3(2.65, 2.75, 0.55), 0.2],
      [new THREE.Vector3(-0.05, 4.4, -0.2), new THREE.Vector3(-2.0, 4.3, 0.15), new THREE.Vector3(-3.75, 4.9, 0.25), 0.19],
      [new THREE.Vector3(0.05, 4.45, -0.2), new THREE.Vector3(2.0, 4.35, 0.15), new THREE.Vector3(3.75, 4.95, 0.25), 0.19],
      [new THREE.Vector3(0, 6.5, -0.2), new THREE.Vector3(-1.1, 6.5, 0.1), new THREE.Vector3(-1.9, 7.1, 0.35), 0.15],
      [new THREE.Vector3(0, 6.5, -0.2), new THREE.Vector3(1.1, 6.5, 0.1), new THREE.Vector3(1.9, 7.1, 0.35), 0.15],
      [new THREE.Vector3(-0.05, 5.8, -0.22), new THREE.Vector3(-2.8, 5.85, -0.05), new THREE.Vector3(-4.9, 6.55, -0.15), 0.16],
      [new THREE.Vector3(0.05, 5.85, -0.22), new THREE.Vector3(2.8, 5.9, -0.05), new THREE.Vector3(4.9, 6.55, -0.15), 0.16],
    ];
    for (const [a, b, c, r] of branches) {
      const curve = new THREE.QuadraticBezierCurve3(a, b, c);
      const tube = mesh(new THREE.TubeGeometry(curve, 14, r, 7, false), brown);
      tree.add(tube);
    }
    const topBranch = mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.1, 8), brown);
    topBranch.position.set(0, 8.75, -0.1);
    tree.add(topBranch);

    // foliage clusters (kept behind the building front)
    const leafCols = [0x69c587, 0x83d791, 0x58b982, 0x97e09a];
    const clusters: [number, number, number, number][] = [
      [-3.7, 9.0, -1.9, 1.9],
      [3.7, 9.0, -1.9, 1.9],
      [0, 11.5, -2.7, 2.25],
      [-6.5, 8.0, -1.9, 1.75],
      [6.5, 8.0, -1.9, 1.75],
      [-5.7, 5.7, -2.3, 1.45],
      [5.7, 5.7, -2.3, 1.45],
      [-3.5, 4.6, -2.2, 1.35],
      [3.5, 4.6, -2.2, 1.35],
      [0, 8.2, -2.5, 1.8],
      [-1.6, 10.2, -1.2, 1.15],
      [1.6, 10.2, -1.2, 1.15],
    ];
    clusters.forEach(([x, y, z, r], i) => {
      const blob = mesh(new THREE.IcosahedronGeometry(r, 1), toon(leafCols[i % leafCols.length]));
      blob.position.set(x, y, z);
      blob.scale.y = 0.82;
      blob.rotation.set(Math.random(), Math.random() * 6, Math.random() * 0.4);
      tree.add(blob);
    });
    // blossoms & apples
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.2 + Math.random() * 4.6;
      const x = Math.sin(a) * r;
      const y = 7.6 + Math.random() * 4.2;
      const z = -1.8 + Math.cos(a) * 1.1;
      if (Math.hypot(x, y - 9.2) > 5.2) continue;
      const c = i % 3 === 0 ? 0xff8fa8 : i % 3 === 1 ? 0xfff0b0 : 0xffc0dc;
      const b = mesh(new THREE.SphereGeometry(0.13 + Math.random() * 0.06, 8, 6), toon(c, { emissive: c, emissiveIntensity: 0.25 }));
      b.position.set(x, y, z);
      tree.add(b);
    }
    for (let i = 0; i < 14; i++) {
      const sp = glowSprite(i % 2 ? 0xfff0b0 : 0xffc4e4, 0.6 + Math.random() * 0.4, 0.5);
      sp.position.set(rand(-6, 6), rand(5, 11.5), rand(-3.4, -0.5));
      tree.add(sp);
      const ph = i * 1.4;
      this.ambientUpdaters.push((t) => {
        (sp.material as THREE.SpriteMaterial).opacity = 0.3 + 0.3 * Math.sin(t * 1.6 + ph);
      });
    }
    // hanging vines and swing props on the trunk
    for (const [x, y, z, len] of [
      [-1.1, 8.6, -0.8, 2.0],
      [1.3, 8.8, -0.7, 1.6],
      [-2.4, 7.6, -0.9, 1.2],
    ] as [number, number, number, number][]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(x + 0.2, y - len * 0.5, z + 0.2),
        new THREE.Vector3(x - 0.1, y - len, z + 0.25),
      ]);
      tree.add(mesh(new THREE.TubeGeometry(curve, 10, 0.035, 5, false), toon(0x5db884)));
      for (let k = 0; k < 2; k++) {
        const p = curve.getPoint(0.45 + k * 0.35);
        const leaf = mesh(new THREE.SphereGeometry(0.16, 8, 6), toon(0x7ad092));
        leaf.scale.set(0.5, 0.16, 1.1);
        leaf.position.copy(p);
        leaf.rotation.y = Math.random() * 3;
        tree.add(leaf);
      }
    }
  }

  private buildBaseHouse() {
    const g = new THREE.Group();
    g.position.set(0, 0, 0.2);
    this.scene.add(g);

    // main deck around trunk
    const deck = mesh(new THREE.CylinderGeometry(2.35, 2.5, 0.18, 28), toon(0xc98f63));
    deck.position.y = 4.08;
    deck.receiveShadow = true;
    g.add(deck);
    const deckRing = mesh(new THREE.TorusGeometry(2.36, 0.06, 6, 40), toon(0xffe1ae));
    deckRing.rotation.x = Math.PI / 2;
    deckRing.position.y = 4.17;
    g.add(deckRing);

    // walls
    const walls = mesh(new RoundedBoxGeometry(2.15, 1.75, 1.65, 3, 0.12), toon(0xfff1d6));
    walls.position.set(0, 5.05, 0.15);
    g.add(walls);
    // wooden beams
    for (const [x, y] of [
      [-0.98, 4.28],
      [0.98, 4.28],
      [-0.98, 5.82],
      [0.98, 5.82],
    ] as [number, number][]) {
      const beam = mesh(new RoundedBoxGeometry(0.16, 0.18, 1.74, 2, 0.05), toon(0x9a6a4a));
      beam.position.set(x, y, 0.16);
      g.add(beam);
    }
    // roof
    const roof = mesh(new THREE.ConeGeometry(2.05, 1.35, 4), toon(0xff8fb3), 0, 6.55, 0.16, true);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    const roofTrim = mesh(new THREE.TorusGeometry(1.45, 0.07, 6, 4), toon(0xffe4a6));
    roofTrim.rotation.x = Math.PI / 2;
    roofTrim.rotation.z = Math.PI / 4;
    roofTrim.position.set(0, 5.89, 0.16);
    g.add(roofTrim);
    const roofBall = mesh(new THREE.SphereGeometry(0.2, 14, 10), toon(0xffd56a, { emissive: 0xffbd42, emissiveIntensity: 0.45 }));
    roofBall.position.set(0, 7.24, 0.16);
    g.add(roofBall);

    // chimney
    const chimney = mesh(new RoundedBoxGeometry(0.34, 0.7, 0.34, 2, 0.04), toon(0xd68a6a));
    chimney.position.set(0.62, 6.5, -0.25);
    g.add(chimney);
    const smokeSprites: THREE.Sprite[] = [];
    for (let i = 0; i < 3; i++) {
      const puff = glowSprite(0xfff4e4, 0.5 + i * 0.22, 0.32);
      puff.position.set(0.62, 7.0 + i * 0.35, -0.25);
      g.add(puff);
      smokeSprites.push(puff);
    }
    this.ambientUpdaters.push((t) => {
      smokeSprites.forEach((p, i) => {
        const k = (t * 0.22 + i / 3) % 1;
        p.position.set(0.62 + Math.sin(k * 5 + i) * 0.2, 6.95 + k * 1.5, -0.25);
        (p.material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI) * 0.34;
        p.scale.setScalar(0.42 + k * 0.7);
      });
    });

    // door
    const door = mesh(new RoundedBoxGeometry(0.5, 0.85, 0.1, 2, 0.16), toon(0xb57c55));
    door.position.set(-0.35, 4.85, 1.0);
    g.add(door);
    const knob = mesh(new THREE.SphereGeometry(0.055, 10, 8), toon(0xffd56a));
    knob.position.set(-0.17, 4.85, 1.07);
    g.add(knob);
    // round window glowing
    const win = mesh(new THREE.CircleGeometry(0.25, 24), toon(0xffe9a0, { emissive: 0xffd166, emissiveIntensity: 0.9 }));
    win.position.set(0.45, 5.2, 1.01);
    g.add(win);
    const winFrame = mesh(new THREE.TorusGeometry(0.27, 0.055, 8, 24), toon(0xffe3b0));
    winFrame.position.set(0.45, 5.2, 1.03);
    g.add(winFrame);
    const winCrossV = mesh(new THREE.BoxGeometry(0.035, 0.5, 0.03), toon(0xffe3b0));
    winCrossV.position.set(0.45, 5.2, 1.04);
    g.add(winCrossV);
    const winCrossH = mesh(new THREE.BoxGeometry(0.5, 0.035, 0.03), toon(0xffe3b0));
    winCrossH.position.set(0.45, 5.2, 1.04);
    g.add(winCrossH);
    const winGlow = glowSprite(0xffd98a, 1.6, 0.35);
    winGlow.position.set(0.45, 5.2, 1.18);
    g.add(winGlow);
    // flower box under window
    const box = mesh(new RoundedBoxGeometry(0.72, 0.16, 0.24, 2, 0.05), toon(0xb57c55));
    box.position.set(0.45, 4.78, 1.08);
    g.add(box);
    for (let i = 0; i < 3; i++) {
      const fl = createFlower({ color: [0xff8fc0, 0xffd166, 0xc3a5ff][i], height: 0.18, size: 0.13, petalCount: 5 });
      fl.position.set(0.24 + i * 0.21, 4.88, 1.1);
      g.add(fl);
    }

    // railing posts around the front of the deck
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.12 + (i / 8) * Math.PI * 0.76;
      const px = Math.cos(a) * 2.32;
      const pz = Math.sin(a) * 2.32 + 0.0;
      if (pz > 0.3 && Math.abs(px) < 0.85) continue; // leave room for ladder
      const post = mesh(new RoundedBoxGeometry(0.1, 0.55, 0.1, 2, 0.03), toon(0xb07a56));
      post.position.set(px, 4.42, pz + 0.05);
      g.add(post);
      if (i % 2 === 0) {
        const top = mesh(new THREE.SphereGeometry(0.085, 10, 8), toon(i % 4 === 0 ? 0xffd166 : 0xfff0d6));
        top.position.set(px, 4.74, pz + 0.05);
        g.add(top);
      }
    }

    // ladder from deck to ground at front-right
    const lad = new THREE.Group();
    const lx0 = 1.35;
    const lz0 = 1.15;
    const lx1 = 2.1;
    const lz1 = 2.2;
    for (const sx of [-0.28, 0.28]) {
      const rail = mesh(new THREE.CylinderGeometry(0.05, 0.055, 4.7, 6), toon(0xb98058));
      rail.position.set((lx0 + lx1) / 2 + sx * 0.92, 2.15, (lz0 + lz1) / 2 + sx * 0.12);
      rail.rotation.x = -0.24;
      rail.rotation.z = -0.16;
      lad.add(rail);
    }
    for (let k = 0; k < 8; k++) {
      const y = 0.65 + k * 0.47;
      const rung = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 6), toon(0xffe2ba));
      rung.rotation.z = Math.PI / 2;
      rung.rotation.y = 0.16;
      rung.position.set(lx0 + (lx1 - lx0) * (y / 4.2) + 0.04, y, lz0 + (lz1 - lz0) * (y / 4.2) + 0.02);
      lad.add(rung);
    }
    g.add(lad);

    // hanging little lanterns under deck edge
    for (const [x, z, c] of [
      [-2.1, 1.0, 0xffd58e],
      [2.1, 1.0, 0xffb4d6],
    ] as [number, number, number][]) {
      const arm = mesh(new THREE.BoxGeometry(0.5, 0.06, 0.06), toon(0x9a6a4a));
      arm.position.set(x * 0.9, 4.02, z);
      g.add(arm);
      const l = createLantern(0.42, c);
      l.position.set(x, 3.72, z);
      g.add(l);
    }
  }

  private buildSlots() {
    SLOTS.forEach(([x, y, z], i) => {
      const pos = new THREE.Vector3(x, y, z);
      // platform
      const disc = mesh(new THREE.CylinderGeometry(1.02, 0.96, 0.18, 20), toon(0xc98f63));
      disc.position.set(x, y - 0.11, z);
      disc.receiveShadow = true;
      this.scene.add(disc);
      const rim = mesh(new THREE.TorusGeometry(1.0, 0.055, 6, 28), toon(0xffe3b2));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(x, y - 0.02, z);
      this.scene.add(rim);
      // support bracket under platform
      const bracket = mesh(new THREE.ConeGeometry(0.34, 0.75, 6), toon(0x9a6a4a));
      bracket.position.set(x * 0.88, y - 0.52, z - 0.04);
      bracket.rotation.z = x > 0 ? 0.45 : -0.45;
      this.scene.add(bracket);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfff0a6,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.05, 8, 32), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, y + 0.06, z);
      this.scene.add(ring);

      const plus = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.plusTex, transparent: true, depthWrite: false, opacity: 0.9 }));
      plus.scale.setScalar(0.62);
      plus.position.set(x, y + 1.25, z);
      this.scene.add(plus);

      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(1.12, 10, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.position.set(x, y + 0.95, z + 0.15);
      hit.userData.slot = i;
      this.scene.add(hit);
      this.hitMeshes.push(hit);
      this.slots.push({ pos, ring, ringMat, plus, disc, hit });
    });
    this.ambientUpdaters.push((t) => {
      this.slots.forEach((s, i) => {
        const empty = s.ring.visible;
        const hot = this.hoverSlot === i;
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.6 + i * 1.3);
        s.ring.scale.setScalar(1 + pulse * 0.08 + (hot ? 0.22 : 0));
        s.ringMat.opacity = 0.55 + pulse * 0.3;
        s.plus.position.y = s.pos.y + 1.25 + Math.sin(t * 2 + i) * 0.1;
        s.plus.material.opacity = empty ? 0.7 + pulse * 0.25 : 0;
        s.plus.scale.setScalar((empty ? 0.58 : 0.25) + pulse * 0.06 + (hot ? 0.12 : 0));
      });
    });
  }

  private buildDecor() {
    // bunting from two little poles near the tree
    // (kept simple: small flags on poles front-left/right)
    for (const [x, z, c] of [
      [-6.0, 4.8, 0xff9ec7],
      [6.0, 5.3, 0xffd166],
    ] as [number, number, number][]) {
      const pole = mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.4, 6), toon(PALETTE.woodDark));
      pole.position.set(x, 1.2, z);
      this.scene.add(pole);
      const flag = mesh(new THREE.ConeGeometry(0.24, 0.55, 3), toon(c, { side: THREE.DoubleSide }));
      flag.position.set(x + 0.25, 2.2, z);
      flag.rotation.z = Math.PI / 2;
      this.scene.add(flag);
    }
  }

  // ------------------------------------------------------------------
  // Item builders
  // ------------------------------------------------------------------

  private makeItem(id: ItemId): { group: THREE.Group; tick?: (t: number, dt: number) => void } {
    const g = new THREE.Group();
    let tick: ((t: number, dt: number) => void) | undefined;
    switch (id) {
      case 'room': {
        const walls = mesh(new RoundedBoxGeometry(1.42, 1.05, 1.05, 3, 0.1), toon(0xfff2d8), 0, 0.55, 0, true);
        g.add(walls);
        for (const [x, y] of [
          [-0.64, 0.12],
          [0.64, 0.12],
        ] as [number, number][]) {
          const post = mesh(new RoundedBoxGeometry(0.12, 1.05, 1.1, 2, 0.04), toon(0x9f6e4d));
          post.position.set(x, 0.57, 0);
          g.add(post);
          void y;
        }
        const roof = mesh(new THREE.ConeGeometry(1.3, 0.86, 4), toon(0xff8fb6), 0, 1.5, 0, true);
        roof.rotation.y = Math.PI / 4;
        g.add(roof);
        const ball = mesh(new THREE.SphereGeometry(0.12, 10, 8), toon(0xffd56a));
        ball.position.y = 1.98;
        g.add(ball);
        const door = mesh(new RoundedBoxGeometry(0.36, 0.6, 0.08, 2, 0.12), toon(0xb57c55));
        door.position.set(-0.28, 0.46, 0.55);
        g.add(door);
        const knob = mesh(new THREE.SphereGeometry(0.035, 8, 6), toon(0xffd56a));
        knob.position.set(-0.16, 0.46, 0.6);
        g.add(knob);
        const win = mesh(new THREE.CircleGeometry(0.17, 18), toon(0xffe9a0, { emissive: 0xffd166, emissiveIntensity: 1.0 }));
        win.position.set(0.34, 0.68, 0.56);
        g.add(win);
        const wframe = mesh(new THREE.TorusGeometry(0.185, 0.04, 6, 18), toon(0xffe3b0));
        wframe.position.set(0.34, 0.68, 0.57);
        g.add(wframe);
        const glow = glowSprite(0xffdf96, 1.3, 0.42);
        glow.position.set(0.34, 0.68, 0.7);
        g.add(glow);
        const chimney = mesh(new RoundedBoxGeometry(0.2, 0.44, 0.2, 2, 0.03), toon(0xd68a6a));
        chimney.position.set(0.36, 1.34, -0.2);
        g.add(chimney);
        break;
      }
      case 'lantern': {
        const base = mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.14, 12), toon(0x9a6a4a));
        base.position.y = 0.07;
        g.add(base);
        const pole = mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.65, 7), toon(0x8f5f45));
        pole.position.y = 0.9;
        g.add(pole);
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(0, 1.72, 0),
          new THREE.Vector3(0.16, 1.95, 0),
          new THREE.Vector3(0.46, 1.72, 0),
        );
        g.add(mesh(new THREE.TubeGeometry(curve, 8, 0.035, 6, false), toon(0x8f5f45)));
        const cord = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18, 4), toon(0x8f5f45));
        cord.position.set(0.46, 1.6, 0);
        g.add(cord);
        const lantern = createLantern(0.62, 0xffd78a);
        lantern.position.set(0.46, 1.2, 0);
        g.add(lantern);
        const glow = glowSprite(0xffdc8e, 2.2, 0.5);
        glow.position.set(0.46, 1.22, 0.1);
        g.add(glow);
        tick = (t) => {
          glow.scale.setScalar(2.0 + Math.sin(t * 2.4) * 0.25);
          lantern.rotation.z = Math.sin(t * 1.5) * 0.06;
        };
        break;
      }
      case 'slide': {
        const deck = mesh(new RoundedBoxGeometry(0.95, 0.12, 0.95, 2, 0.04), toon(0xc98f63));
        deck.position.y = 0.06;
        g.add(deck);
        const railMat = toon(0xfff2dd);
        const c1 = 0xffa27c;
        const c2 = 0xffb98f;
        const N = 9;
        for (let i = 0; i < N; i++) {
          const t = (i + 0.5) / N;
          const y = 0.72 - 2.35 * Math.pow(t, 1.75);
          const z = 0.2 + t * 2.75;
          const x = 0.3 * t * t;
          const y2 = 0.72 - 2.35 * Math.pow(Math.min(1, t + 0.05), 1.75);
          const z2 = 0.2 + Math.min(1, t + 0.05) * 2.75;
          const ang = -Math.atan2(y2 - y, z2 - z);
          const seg = mesh(new RoundedBoxGeometry(0.92, 0.1, 0.5, 2, 0.04), toon(i % 2 ? c1 : c2));
          seg.position.set(x, y, z);
          seg.rotation.x = ang;
          g.add(seg);
          for (const sx of [-0.49, 0.49]) {
            const rail = mesh(new RoundedBoxGeometry(0.08, 0.2, 0.5, 2, 0.03), railMat);
            rail.position.set(x + sx, y + 0.12, z);
            rail.rotation.x = ang;
            g.add(rail);
          }
        }
        const endBoard = mesh(new RoundedBoxGeometry(1.0, 0.12, 0.36, 2, 0.05), toon(0xfff2dd));
        endBoard.position.set(0.31, -1.66, 3.05);
        g.add(endBoard);
        // support posts
        for (const sx of [-0.42, 0.42]) {
          const post = mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 6), toon(0x9f6e4d));
          post.position.set(sx * 0.8, 0.15, 0.3);
          g.add(post);
        }
        // little arch at top
        const arch = mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 16, Math.PI), toon(0xffe3b2));
        arch.position.set(0, 1.18, 0.05);
        g.add(arch);
        break;
      }
      case 'swing': {
        const wood = toon(0xc58c60);
        const woodD = toon(0x9f6e4d);
        for (const sx of [-0.72, 0.72]) {
          for (const sz of [-1, 1]) {
            const leg = mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.78, 6), wood);
            leg.position.set(sx, 0.78, sz * 0.28);
            leg.rotation.x = sz * 0.34;
            g.add(leg);
          }
        }
        const beam = mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.9, 7), woodD);
        beam.rotation.z = Math.PI / 2;
        beam.position.y = 1.56;
        g.add(beam);
        const pivot = new THREE.Group();
        pivot.position.set(0, 1.56, 0);
        const seat = mesh(new RoundedBoxGeometry(0.82, 0.09, 0.32, 2, 0.04), toon(0xffd48e));
        seat.position.y = -0.92;
        pivot.add(seat);
        const cushion = mesh(new RoundedBoxGeometry(0.6, 0.06, 0.26, 2, 0.04), toon(0xff9ec7));
        cushion.position.y = -0.85;
        pivot.add(cushion);
        for (const sx of [-0.34, 0.34]) {
          const rope = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.9, 5), toon(0xfff0cf));
          rope.position.set(sx, -0.45, 0);
          pivot.add(rope);
        }
        g.add(pivot);
        const ph = Math.random() * 6;
        tick = (t) => {
          pivot.rotation.x = Math.sin(t * 2.2 + ph) * 0.36;
        };
        break;
      }
      case 'flower': {
        const pot = mesh(new THREE.CylinderGeometry(0.38, 0.27, 0.46, 14), toon(0xd98a6a));
        pot.position.y = 0.23;
        g.add(pot);
        const lip = mesh(new THREE.TorusGeometry(0.37, 0.06, 6, 18), toon(0xe89a7c));
        lip.rotation.x = Math.PI / 2;
        lip.position.y = 0.46;
        g.add(lip);
        const soil = mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.06, 14), toon(0x7a5747));
        soil.position.y = 0.47;
        g.add(soil);
        const f1 = createFlower({ color: 0xff8fc0, center: 0xffe07a, height: 0.92, size: 0.34, petalCount: 6 });
        f1.position.set(-0.05, 0.46, 0);
        g.add(f1);
        const f2 = createFlower({ color: 0xffd166, center: 0xffb347, height: 0.66, size: 0.26, petalCount: 5 });
        f2.position.set(0.2, 0.46, -0.08);
        f2.rotation.z = -0.18;
        g.add(f2);
        for (const [x, z, rot] of [
          [-0.2, 0.08, 0.5],
          [0.18, 0.1, -0.4],
        ] as [number, number, number][]) {
          const leaf = mesh(new THREE.SphereGeometry(0.22, 10, 8), toon(0x6fcf88));
          leaf.scale.set(0.55, 0.12, 1.1);
          leaf.position.set(x, 0.58, z);
          leaf.rotation.y = rot;
          leaf.rotation.z = 0.3;
          g.add(leaf);
        }
        tick = (t) => {
          (f1.userData.head as THREE.Group).rotation.z = Math.sin(t * 1.6) * 0.08;
          (f2.userData.head as THREE.Group).rotation.z = Math.sin(t * 1.9 + 1) * 0.1 - 0.18;
        };
        break;
      }
      case 'bird': {
        const pole = mesh(new THREE.CylinderGeometry(0.05, 0.065, 1.5, 6), toon(0xc58c60));
        pole.position.y = 0.75;
        g.add(pole);
        const house = mesh(new RoundedBoxGeometry(0.62, 0.56, 0.56, 3, 0.08), toon(0xffe6bd), 0, 1.76, 0, true);
        g.add(house);
        const roof = mesh(new THREE.ConeGeometry(0.57, 0.44, 4), toon(0x7fd0c0), 0, 2.25, 0, true);
        roof.rotation.y = Math.PI / 4;
        g.add(roof);
        const hole = mesh(new THREE.CircleGeometry(0.13, 16), toon(0x4d3358));
        hole.position.set(0, 1.78, 0.285);
        g.add(hole);
        const perch = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), toon(0xc58c60));
        perch.rotation.x = Math.PI / 2;
        perch.position.set(0, 1.58, 0.4);
        g.add(perch);
        // little bird
        const bird = new THREE.Group();
        const body = mesh(new THREE.SphereGeometry(0.14, 12, 9), toon(0xffd166));
        body.scale.set(1.1, 0.95, 1.25);
        bird.add(body);
        const head = mesh(new THREE.SphereGeometry(0.1, 10, 8), toon(0xffd166));
        head.position.set(0, 0.1, 0.11);
        bird.add(head);
        const beak = mesh(new THREE.ConeGeometry(0.045, 0.12, 6), toon(0xff9a4d));
        beak.position.set(0, 0.09, 0.23);
        beak.rotation.x = Math.PI / 2;
        bird.add(beak);
        for (const sx of [-1, 1]) {
          const eye = mesh(new THREE.SphereGeometry(0.02, 6, 5), toon(0x3a2348));
          eye.position.set(sx * 0.045, 0.13, 0.19);
          bird.add(eye);
        }
        const tail = mesh(new THREE.ConeGeometry(0.06, 0.22, 5), toon(0xffb347));
        tail.position.set(0, 0.02, -0.2);
        tail.rotation.x = -Math.PI / 2.5;
        bird.add(tail);
        bird.position.set(0, 1.7, 0);
        g.add(bird);
        tick = (t) => {
          bird.position.y = 1.7 + Math.sin(t * 3.1) * 0.035;
          bird.rotation.y = Math.sin(t * 0.9) * 0.35;
        };
        break;
      }
      case 'pinwheel': {
        const pole = mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.9, 6), toon(0xfff0d4));
        pole.position.y = 0.95;
        g.add(pole);
        const spin = new THREE.Group();
        spin.position.set(0, 1.95, 0.06);
        const cols = [0xff8fc0, 0xffd166, 0x7fd9c2, 0x8fcaff, 0xc3a5ff, 0xffa88a];
        const bladeShape = new THREE.Shape();
        bladeShape.moveTo(0, 0);
        bladeShape.lineTo(0.46, 0.14);
        bladeShape.lineTo(0.24, 0.5);
        bladeShape.closePath();
        cols.forEach((c, i) => {
          const blade = new THREE.Mesh(new THREE.ShapeGeometry(bladeShape), toon(c, { side: THREE.DoubleSide }));
          blade.rotation.z = (i / cols.length) * Math.PI * 2;
          blade.castShadow = true;
          spin.add(blade);
        });
        const hub = mesh(new THREE.SphereGeometry(0.1, 10, 8), toon(0xffe07a));
        hub.position.z = 0.03;
        spin.add(hub);
        g.add(spin);
        tick = (t) => {
          spin.rotation.z = -t * 2.4;
        };
        break;
      }
      case 'flag': {
        const base = mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.14, 10), toon(0x9a6a4a));
        base.position.y = 0.07;
        g.add(base);
        const pole = mesh(new THREE.CylinderGeometry(0.035, 0.05, 2.25, 6), toon(0xfff0d4));
        pole.position.y = 1.2;
        g.add(pole);
        const ball = mesh(new THREE.SphereGeometry(0.085, 10, 8), toon(0xffd56a));
        ball.position.y = 2.35;
        g.add(ball);
        const flag = new THREE.Group();
        const flagShape = new THREE.Shape();
        flagShape.moveTo(0, 0.3);
        flagShape.lineTo(0.72, 0.14);
        flagShape.lineTo(0, -0.06);
        flagShape.closePath();
        const fm = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), toon(0xff7fa8, { side: THREE.DoubleSide }));
        fm.position.set(0.02, 0, 0);
        flag.add(fm);
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.27), toon(0xffe07a, { side: THREE.DoubleSide }));
        stripe.position.set(0.13, 0.13, 0.005);
        stripe.rotation.z = 0.22;
        flag.add(stripe);
        flag.position.set(0.03, 1.88, 0);
        g.add(flag);
        const flag2 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 3), toon(0x7fd9c2, { side: THREE.DoubleSide }));
        flag2.position.set(0.18, 1.35, 0);
        flag2.rotation.z = Math.PI / 2;
        g.add(flag2);
        tick = (t) => {
          flag.rotation.y = Math.sin(t * 3.2) * 0.45;
          flag.rotation.z = Math.sin(t * 2.6) * 0.08;
        };
        break;
      }
      case 'mushroom': {
        const m1 = createMushroom(0.88, 0xff9d8a);
        m1.position.set(-0.05, 0, 0);
        g.add(m1);
        const m2 = createMushroom(0.46, 0xffc07a);
        m2.position.set(0.42, 0, 0.14);
        g.add(m2);
        const glow = glowSprite(0xffd6c2, 1.3, 0.22);
        glow.position.set(0, 0.6, 0);
        g.add(glow);
        tick = (t) => {
          m1.rotation.z = Math.sin(t * 1.4) * 0.05;
        };
        break;
      }
      case 'star': {
        const pole = mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.2, 6), toon(0xc58c60));
        pole.position.y = 0.6;
        g.add(pole);
        const shape = starShape(0.62, 0.3);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.05, bevelThickness: 0.05 });
        geo.center();
        const star = mesh(geo, toon(0xffdf6e, { emissive: 0xffc44a, emissiveIntensity: 0.7 }));
        star.position.set(0, 1.55, 0.05);
        g.add(star);
        const face = new THREE.Group();
        for (const sx of [-1, 1]) {
          const eye = mesh(new THREE.SphereGeometry(0.04, 8, 6), toon(0x4a3358));
          eye.position.set(sx * 0.16, 0.06, 0.14);
          face.add(eye);
          eye.scale.z = 0.5;
        }
        face.position.set(0, 1.57, 0);
        g.add(face);
        const starGlow = glowSprite(0xffe490, 2.3, 0.5);
        starGlow.position.set(0, 1.55, 0.12);
        g.add(starGlow);
        const extra = starSprite(0xfff2b0, 0.6, 0.8);
        extra.position.set(0.45, 1.95, 0.2);
        g.add(extra);
        tick = (t) => {
          star.rotation.y = Math.sin(t * 1.6) * 0.45;
          face.position.x = star.position.x + Math.sin(star.rotation.y) * 0.0;
          starGlow.scale.setScalar(2.2 + Math.sin(t * 2.6) * 0.25);
          extra.scale.setScalar(0.5 + 0.2 * Math.sin(t * 3.1));
        };
        break;
      }
    }
    return { group: g, tick };
  }

  // ------------------------------------------------------------------
  // Layout logic
  // ------------------------------------------------------------------

  private rebuildItems(animateNew: boolean) {
    // remove old items
    for (const p of this.placed) {
      this.scene.remove(p.group);
      this.disposeObject(p.group);
    }
    this.placed = [];
    this.layout.forEach((item, slot) => {
      if (!item) return;
      const built = this.makeItem(item);
      const slotObj = this.slots[slot];
      built.group.position.copy(slotObj.pos);
      built.group.rotation.y = slot === 7 ? 0.22 : slot === 8 ? -0.22 : 0;
      this.scene.add(built.group);
      const placed: Placed = { slot, item, group: built.group, popT: animateNew ? 0 : 1 };
      if (animateNew) built.group.scale.setScalar(0.01);
      if (built.tick) {
        const tick = built.tick;
        placed.tick = tick;
      }
      this.placed.push(placed);
    });
    // update slot visuals
    this.slots.forEach((s, i) => {
      const occ = !!this.layout[i];
      s.ring.visible = !occ;
      s.disc.visible = true;
    });
    this.updateStat();
  }

  private disposeObject(root: THREE.Object3D) {
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
  }

  private saveLayout() {
    this.ctx.save.saveBuild([...this.layout]);
  }

  private pushHistory() {
    this.history.push([...this.layout]);
    if (this.history.length > 20) this.history.shift();
  }

  private tapSlot(index: number) {
    if (!this.started || this.finished) return;
    const s = this.slots[index];
    if (!s) return;
    const existing = this.layout[index];
    this.pushHistory();
    if (existing === this.selected) {
      // take it back
      this.layout[index] = null;
      this.rebuildItems(false);
      const p = s.pos.clone().add(new THREE.Vector3(0, 0.8, 0.2));
      this.sparkles.spawn(p, 0xfff0b8, 16, { speed: 1.8, gravity: 0.8, size: 0.35, life: 0.9 });
      audio.sfx('whoosh');
      this.ctx.ui.gameToast('收起来啦，可以换个地方再放～', 'undo');
      this.charm.cheer();
    } else {
      this.layout[index] = this.selected;
      this.rebuildItems(false);
      const placed = this.placed.find((p) => p.slot === index);
      if (placed) {
        placed.popT = 0.001;
        placed.group.scale.setScalar(0.01);
        const p = s.pos.clone().add(new THREE.Vector3(0, 0.9, 0.2));
        this.sparkles.spawn(p, 0xffeaa0, 22, { speed: 2.4, gravity: 1.2, size: 0.4, life: 1.0, spread: 0.5 });
        audio.pluck([523.25, 587.33, 659.25, 783.99, 880.0][(index + 2) % 5], audio.now, 0.35, 0.1, 'sfx');
        this.ctx.ui.sparkleAt(window.innerWidth / 2, window.innerHeight * 0.45, '#ffe9a0');
      }
      this.charm.cheer();
    }
    this.saveLayout();
    this.updateWishes(true);
    this.updateStat();
  }

  private updateStat() {
    const count = this.layout.filter(Boolean).length;
    const done = this.countWishes().done;
    this.ctx.ui.setGameStat(`
      <span class="stat-item"><span class="stat-dew">${icon('treehouse', 17)}</span><span class="stat-k">小家具 </span><b>${count}</b></span>
      <span class="stat-item"><span class="stat-hop">${icon('star', 16)}</span><span class="stat-k">愿望 </span><b>${done}</b><small>/3</small></span>
    `);
  }

  private countWishes() {
    const counts: Record<string, number> = { lantern: 0, slide: 0, flower: 0 };
    for (const id of this.layout) {
      if (!id) continue;
      const def = ITEMS.find((it) => it.id === id);
      if (def?.wish) counts[def.wish]++;
    }
    const doneSet = new Set<string>();
    for (const w of WISHES) if (counts[w.key] >= w.need) doneSet.add(w.key);
    return { counts, doneSet, done: doneSet.size };
  }

  private updateWishes(notify: boolean) {
    const { counts, doneSet } = this.countWishes();
    this.wishEls.forEach((el, i) => {
      const w = WISHES[i];
      const cur = Math.min(w.need, counts[w.key]);
      const done = doneSet.has(w.key);
      el.classList.toggle('done', done);
      el.innerHTML = `<span class="wish-check">${done ? icon('check', 13) : icon('star', 12)}</span><span class="wish-name">${w.emoji} ${w.label}</span><b>${cur}/${w.need}</b>`;
    });
    if (notify) {
      let newly = '';
      for (const w of WISHES) {
        if (doneSet.has(w.key) && !this.completedWishes.has(w.key)) {
          newly = `${w.emoji} ${w.label}`;
          break;
        }
      }
      if (newly) {
        audio.sfx('chime');
        this.ctx.ui.gameToast(`愿望实现啦：${newly}！`, 'sparkle');
        this.sparkles.spawn(new THREE.Vector3(0, 7.5, 2), 0xffe792, 34, { speed: 3.2, gravity: 0.4, size: 0.42, life: 1.3, spread: 2 });
        this.charm.cheer();
      }
      const allNew = doneSet.size === 3 && this.prevWishes.size < 3;
      if (allNew) {
        window.setTimeout(() => {
          if (this.finished) return;
          audio.sfx('magic');
          this.ctx.ui.gameToast('卷卷的三个愿望都实现啦！还可以继续添小家具哦～', 'heart');
          this.ctx.ui.flash('#fff2c0');
        }, 700);
      }
    }
    this.completedWishes = doneSet;
    this.prevWishes = new Set(doneSet);
    this.updateStat();
  }

  // ------------------------------------------------------------------
  // HUD & events
  // ------------------------------------------------------------------

  private buildHud() {
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'build-hud';
    this.hudEl.innerHTML = `
      <div class="build-wishes">
        <span class="build-wishes-title">${icon('heart', 15)} 卷卷的小愿望</span>
        ${WISHES.map((w) => `<div class="build-wish"><span class="wish-check">${icon('star', 12)}</span><span class="wish-name">${w.emoji} ${w.label}</span><b>0/${w.need}</b></div>`).join('')}
      </div>
      <div class="build-tip">先选一件小家具，再点树上的光圈；再点一次就能收起来</div>
      <div class="build-bottom">
        <div class="build-actions">
          <button class="build-round undo-btn" type="button" aria-label="撤销">${icon('undo', 20)}</button>
          <button class="build-round clear-btn" type="button" aria-label="清空">${icon('trash', 20)}</button>
          <button class="build-finish" type="button">${icon('check', 20)}<span>搭好啦</span></button>
        </div>
        <div class="build-palette" role="toolbar" aria-label="选择小家具">
          ${ITEMS.map(
            (it) =>
              `<button class="build-item ${it.id === this.selected ? 'active' : ''}" data-item="${it.id}" type="button" aria-pressed="${it.id === this.selected ? 'true' : 'false'}"><span class="build-emoji" aria-hidden="true">${it.emoji}</span><span class="build-name">${it.name}</span></button>`,
          ).join('')}
        </div>
      </div>
    `;
    this.ctx.ui.hudRoot.appendChild(this.hudEl);
    this.slotButtons = Array.from(this.hudEl.querySelectorAll<HTMLButtonElement>('.build-item'));
    this.wishEls = Array.from(this.hudEl.querySelectorAll<HTMLElement>('.build-wish'));
    this.clearBtn = this.hudEl.querySelector('.clear-btn') as HTMLButtonElement;
    this.tipEl = this.hudEl.querySelector('.build-tip') as HTMLElement;
    this.formEl = this.hudEl.querySelector('.build-palette') as HTMLElement;

    this.hudEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!btn) return;
      if (btn.dataset.item) {
        this.selectItem(btn.dataset.item as ItemId);
      } else if (btn.classList.contains('undo-btn')) {
        this.undo();
      } else if (btn.classList.contains('clear-btn')) {
        this.clearAll();
      } else if (btn.classList.contains('build-finish')) {
        this.finish();
      }
    });
  }

  private selectItem(id: ItemId) {
    if (this.finished) return;
    if (id === this.selected) return;
    this.selected = id;
    this.slotButtons.forEach((b) => {
      const on = b.dataset.item === id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    audio.sfx('click');
    this.formEl.classList.remove('pulse');
    void this.formEl.offsetWidth;
    this.formEl.classList.add('pulse');
  }

  private undo() {
    if (this.finished) return;
    if (!this.history.length) {
      this.wiggle(this.formEl);
      audio.sfx('error');
      return;
    }
    this.layout = this.history.pop()!;
    this.rebuildItems(false);
    this.saveLayout();
    audio.sfx('whoosh');
    this.updateWishes(false);
    this.charm.cheer();
    this.ctx.ui.gameToast('回到上一步啦～', 'undo');
  }

  private clearAll() {
    if (this.finished) return;
    const count = this.layout.filter(Boolean).length;
    if (!count) {
      this.wiggle(this.clearBtn);
      return;
    }
    if (!this.clearArmed) {
      this.clearArmed = true;
      this.clearBtn.classList.add('armed');
      this.ctx.ui.gameToast('再点一次“清空”，树屋就会变回原来的样子（可以撤销哦）', 'trash');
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
    this.pushHistory();
    this.layout = new Array(SLOTS.length).fill(null);
    this.rebuildItems(false);
    this.saveLayout();
    this.updateWishes(false);
    audio.sfx('magic');
    this.ctx.ui.flash('#fff3cf');
    this.charm.cheer();
    this.ctx.ui.gameToast('树屋回到最开始的样子啦，点“撤销”还能找回来', 'sparkle');
  }

  private wiggle(el: HTMLElement) {
    el.classList.remove('wiggle');
    void el.offsetWidth;
    el.classList.add('wiggle');
  }

  private finish() {
    if (this.finished || !this.started) return;
    const count = this.layout.filter(Boolean).length;
    if (count === 0) {
      this.wiggle(this.formEl);
      audio.sfx('error');
      this.ctx.ui.gameToast('先给小树屋添一件小家具吧，卷卷在期待地看着你呢！', 'heart');
      return;
    }
    this.finished = true;
    const { done } = this.countWishes();
    const stars = done === 3 ? 3 : 2;
    audio.sfx('magic');
    this.charm.cheer();
    this.ctx.ui.flash('#fff2c0');
    // little firework above the tree
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Vector3(rand(-4, 4), rand(8, 11.5), rand(-1, 3));
      this.sparkles.spawn(p, [0xffe792, 0xffb0dc, 0x9fe3ff, 0xc3a5ff][i], 28, { speed: 3.4, gravity: 0.4, size: 0.45, life: 1.8, spread: 0.5 });
    }
    const message =
      done === 3
        ? '卷卷的三个小愿望都实现啦！灯笼暖暖的，滑梯弯弯的，整个树屋像梦一样漂亮。'
        : '树屋变得好温馨呀！再添几件小家具，帮卷卷把三个小愿望都实现吧。';
    window.clearTimeout(this.finishTimer);
    this.finishTimer = window.setTimeout(() => {
      this.ctx.onFinish({
        stars,
        message,
        statText: `布置了 ${count} 件小家具  ·  实现了 ${done} / 3 个愿望`,
      });
    }, 700);
  }

  private bindEvents() {
    this.renderer.domElement.addEventListener('pointerdown', this.onDown);
    this.renderer.domElement.addEventListener('pointermove', this.onMove);
    this.renderer.domElement.addEventListener('pointerleave', this.onLeave);
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          this.undo();
        }
        return;
      }
      const t = e.target as HTMLElement | null;
      if (t && typeof t.closest === 'function' && t.closest('input, textarea, [contenteditable="true"]')) return;
      // Keyboard building: 1–9 place the selected item on the matching platform.
      if (e.key >= '1' && e.key <= '9' && this.started && !this.finished) {
        const index = Number(e.key) - 1;
        if (index < SLOTS.length) {
          e.preventDefault();
          this.tapSlot(index);
        }
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  private setNdc(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerTarget.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.pointerNdc.copy(this.pointerTarget);
  }

  private pickSlot(): number {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (!hits.length) return -1;
    return hits[0].object.userData.slot as number;
  }

  private onDown = (e: PointerEvent) => {
    if (!this.started || this.finished) return;
    this.setNdc(e);
    const slot = this.pickSlot();
    if (slot >= 0) {
      this.tapSlot(slot);
    }
  };

  private onMove = (e: PointerEvent) => {
    this.setNdc(e);
    if (!this.started || this.finished) return;
    const slot = this.pickSlot();
    this.hoverSlot = slot;
    this.renderer.domElement.style.cursor = slot >= 0 ? 'pointer' : '';
  };

  private onLeave = () => {
    this.pointerTarget.set(0, 0);
    this.hoverSlot = -1;
    this.renderer.domElement.style.cursor = '';
  };

  start() {
    if (this.started) return;
    this.started = true;
    audio.sfx('magic');
    this.charm.cheer();
    const count = this.layout.filter(Boolean).length;
    this.ctx.ui.gameToast(
      count > 0 ? '欢迎回到你的小树屋，继续添点喜欢的东西吧！' : '挑一件小家具，再点树上发光的光圈吧！',
      'treehouse',
    );
    window.setTimeout(() => this.tipEl.classList.add('fade'), 9000);
  }

  // ------------------------------------------------------------------
  // Loop
  // ------------------------------------------------------------------

  update(dt: number, _t: number) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.pointer.x = damp(this.pointer.x, this.pointerTarget.x, 3, dt);
    this.pointer.y = damp(this.pointer.y, this.pointerTarget.y, 3, dt);
    const fit = this.fit;
    // camera gentle parallax
    this.camera.position.x = this.camBase.x + this.pointer.x * lerp(0.45, 0.15, fit) + Math.sin(this.t * 0.25) * 0.12;
    this.camera.position.y = this.camBase.y - this.pointer.y * lerp(0.22, 0.08, fit) + Math.sin(this.t * 0.4) * 0.05;
    this.camera.position.z = this.camBase.z;
    this.camera.lookAt(this.camLook);

    this.sparkles.update(dt);
    this.charm.update(this.t, dt);
    this.ambientUpdaters.forEach((fn) => fn(this.t, dt));
    (this.motes.material as THREE.ShaderMaterial).uniforms.uTime.value = this.t;
    for (const p of this.petals) {
      p.s.position.y -= p.speed * dt;
      if (p.s.position.y < 1) p.s.position.y = 11.5;
      p.s.position.x = p.baseX + Math.sin(this.t * 0.35 + p.phase) * 0.7;
      (p.s.material as THREE.SpriteMaterial).rotation += dt * 0.4;
    }
    // placed item pops & ticks
    for (const p of this.placed) {
      if (p.popT < 1) {
        p.popT = Math.min(1, p.popT + dt * 3.2);
        p.group.scale.setScalar(Math.max(0.01, easeOutBack(p.popT)));
      }
      p.tick?.(this.t, dt);
    }
  }

  render() {
    this.composer.render();
  }

  resize(w: number, h: number) {
    this.ctx.stage.resize(w, h);
    const aspect = w / h;
    const baseFit = clamp((1.22 - aspect) / 0.82, 0, 1);
    const heightFit = clamp((640 - h) / 640, 0, 1) * 0.7;
    this.fit = clamp(Math.max(baseFit, heightFit), 0, 1);
    this.camera.aspect = aspect;
    this.camera.fov = lerp(41, 46, this.fit);
    this.camera.updateProjectionMatrix();
    this.camBase.set(lerp(0.8, 0.0, this.fit), lerp(7.2, 10.4, this.fit), lerp(19.6, 32.0, this.fit));
    this.camLook.set(0, lerp(6.3, 6.9, this.fit), 0);
    resizeComposer(this.composer, this.bloom, this.ctx.stage, w, h);
    this.sparkles.setScale(this.ctx.stage.dpr);
  }

  dispose() {
    window.clearTimeout(this.clearTimer);
    window.clearTimeout(this.finishTimer);
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.onLeave);
    window.removeEventListener('keydown', this.keyHandler);
    this.renderer.domElement.style.cursor = '';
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
void addOutline;
void WISHES;
