import * as THREE from 'three';
import type { Game, Stage } from '../core/stage';
import {
  createComposer,
  createMotes,
  glowSprite,
  mergeStaticMeshes,
  mesh,
  RoundedBoxGeometry,
  resizeComposer,
  SparkleBurst,
  starSprite,
  toon,
} from '../core/threekit';
import {
  PALETTE,
  createBalloon,
  createBunting,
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
  createTree,
  createWindmill,
  type SkyHandle,
} from '../core/garden';
import { BugCharacter, createBug } from '../core/bugs';
import { GAMES, type GameId, type GameMeta } from '../data/games';
import { UI } from '../ui/ui';
import { icon } from '../ui/icons';
import { Save } from '../core/save';
import { audio } from '../core/audio';
import { Tweens, clamp, damp, dampVec, easeOutBack, lerp, pick, rand } from '../core/utils';

interface HubOptions {
  stage: Stage;
  ui: UI;
  save: Save;
  onSelectGame: (id: GameId) => void;
}

interface Station {
  meta: GameMeta;
  group: THREE.Group;
  orb: THREE.Group;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  orbInner: THREE.Group;
  hit: THREE.Mesh;
  bug: BugCharacter;
  bugHit: THREE.Mesh;
  bugPlate: THREE.Group;
  baseY: number;
  hoverK: number;
  hoverTarget: number;
  label: HTMLButtonElement;
  labelWidth: number;
  anchor: THREE.Vector3;
  phase: number;
}

interface Bubble {
  group: THREE.Group;
  mesh: THREE.Mesh;
  hit: THREE.Mesh;
  base: THREE.Vector3;
  phase: number;
  speed: number;
  alive: boolean;
  respawn: number;
}

const BUG_LINES: Record<string, string[]> = {
  ladybug: [
    '点点把露珠当镜子照，今天的自己也亮晶晶！',
    '一跳一跳，荷叶会接住我的。你要不要也来试试？',
    '听说远处的莲池里，藏着好多晨光露珠呢。',
  ],
  bee: [
    '嗡嗡嗡～我闻到甜甜的花蜜啦！',
    '节拍响起来的时候，我的翅膀就停不下来。',
    '悄悄告诉你，跟着花瓣掉下来的节奏点头，会更容易哦。',
  ],
  firefly: [
    '嘘，我的屁股会发光，晚上可以给你带路！',
    '月亮升起来以后，花园里会多出好多小星星。',
    '找东西的秘诀是：慢慢地转个圈，让眼睛休息一下。',
  ],
  worm: [
    '扭一扭，画一画，彩虹就从土里长出来啦。',
    '画得不像也没关系，那是只有你能画出来的花。',
    '我最喜欢看颜色混在一起，会变出新的颜色哦！',
  ],
  snail: [
    '慢慢来，才不会错过路边的小花。',
    '我的壳里装着一整个小小的天空，你信不信？',
    '树屋要搭得稳稳的，先从最喜欢的房间开始吧。',
  ],
  butterfly: [
    '我的翅膀上有月光，摸一摸会闪哦。',
    '把碎片拼回原来的样子，蝴蝶就会醒过来。',
    '每一块颜色都有自己的位置，就像每个小朋友一样。',
  ],
};

const GAME_HINTS: Record<GameId, string> = {
  hop: '去荷塘边找点点吧！',
  rhythm: '舞台上的甜甜正在等你。',
  puzzle: '美美的月光亭里有发光的碎片。',
  draw: '粉宝的彩虹画架已经支好啦。',
  hunt: '闪闪躲在灯笼旁边呢。',
  build: '卷卷在树屋下面打瞌睡。',
};

/** Extra lift (world units) for floating name tags on portrait tablets to avoid touching each other. */
const LABEL_LIFT: Record<GameId, number> = {
  hop: 0,
  rhythm: 0,
  puzzle: 0.02,
  draw: 0.08,
  hunt: 0.32,
  build: 0.12,
};

export class HubWorld implements Game {
  private stage: Stage;
  private renderer: THREE.WebGLRenderer;
  private ui: UI;
  private save: Save;
  private onSelectGame: (id: GameId) => void;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  private composer: ReturnType<typeof createComposer>['composer'];
  private bloom: ReturnType<typeof createComposer>['bloom'];
  private t = 0;
  private tweens = new Tweens();
  private stations = new Map<GameId, Station>();
  private labelsBuilt = false;
  private interactive: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(0, 0);
  private pointerTarget = new THREE.Vector2(0, 0);
  private hovered: Station | null = null;
  private bubbles: Bubble[] = [];
  private sparkles = new SparkleBurst(700);
  private sky: SkyHandle;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private fill!: THREE.DirectionalLight;
  private rim!: THREE.DirectionalLight;
  private fogDay = new THREE.Color(0xffc7e0);
  private fogNight = new THREE.Color(0x2a2d58);
  private nightTarget = 0;
  private nightK = 0;
  private motes!: THREE.Points;
  private fireflies!: THREE.Group;
  private petals: THREE.Sprite[] = [];
  private petalData: { speed: number; phase: number; radius: number; angle: number; y: number }[] = [];
  private carousel!: THREE.Group;
  private carouselSpin!: THREE.Group;
  private carouselHit!: THREE.Mesh;
  private carouselSpeed = 0.32;
  private carouselBoost = 0;
  private carouselSeats: THREE.Group[] = [];
  private carouselBulbs: THREE.Mesh[] = [];
  private leaving = false;
  private cameraBase = new THREE.Vector3(0, 8.4, 16.4);
  private cameraLook = new THREE.Vector3(0, 2.0, -0.8);
  private cameraLookBase = new THREE.Vector3(0, 2.0, -0.8);
  private xScale = 1;
  private fit = 0;
  private toastCooldown = 0;
  private wanderTarget = new THREE.Vector2();
  private wanderTimer = 2;
  private logoTime = 0;

  constructor(opts: HubOptions) {
    this.stage = opts.stage;
    this.renderer = opts.stage.renderer;
    this.ui = opts.ui;
    this.save = opts.save;
    this.onSelectGame = opts.onSelectGame;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(this.fogDay.clone(), 42, 125);
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 240);
    this.camera.position.set(0, 11, 24);
    this.camera.lookAt(0, 2, -1);

    this.sky = createSky(this.scene, {
      top: 0x3fa8f7,
      horizon: 0xffb9de,
      bottom: 0xffb4c7,
      sun: 0xfff2bf,
      sunDir: new THREE.Vector3(-0.35, 0.42, -0.7),
      nightTop: 0x0f1434,
      nightHorizon: 0x44356e,
    });

    this.buildLights();
    this.buildIsland();
    this.buildSkyDecor();
    this.buildCarousel();
    this.buildStations();
    this.buildBugs();
    this.buildBubbles();
    this.buildAmbient();
    this.buildPetals();
    this.scene.add(this.sparkles.points);
    this.sparkles.setScale(this.stage.dpr);

    // collect self-animating props (pond water, windmill blades, ...)
    this.scene.traverse((obj) => {
      const fn = obj.userData.update as ((t: number) => void) | undefined;
      if (typeof fn === 'function') this.updaters.push((t) => fn.call(obj, t));
    });

    const { composer, bloom } = createComposer(this.renderer, this.scene, this.camera, {
      strength: 0.42,
      radius: 0.55,
      threshold: 1.05,
      vignette: 0.18,
      saturation: 1.08,
    });
    this.composer = composer;
    this.bloom = bloom;

    this.buildLabels();
    this.bindEvents();
    this.resize(window.innerWidth, window.innerHeight);

    this.nightK = this.nightTarget = this.save.state.night ? 1 : 0;
    this.applyNight();
    this.camera.position.copy(this.cameraBase).add(new THREE.Vector3(0, 3.5, 7));
  }

  // ------------------------------------------------------------------
  // Scene construction
  // ------------------------------------------------------------------

  private buildLights() {
    this.hemi = new THREE.HemisphereLight(0xfff3e6, 0x94cfa8, 0.92);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1cf, 1.8);
    this.sun.position.set(-9, 16, 10);
    this.sun.castShadow = true;
    const shadowSize = this.stage.isTouch ? 1024 : 2048;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.camera.left = -20;
    this.sun.shadow.camera.right = 20;
    this.sun.shadow.camera.top = 20;
    this.sun.shadow.camera.bottom = -20;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 55;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.fill = new THREE.DirectionalLight(0xa8d8ff, 0.22);
    this.fill.position.set(10, 7, 4);
    this.scene.add(this.fill);
    this.rim = new THREE.DirectionalLight(0xffb0d0, 0.22);
    this.rim.position.set(2, 5, -12);
    this.scene.add(this.rim);
  }

  private buildIsland() {
    const island = new THREE.Group();
    island.position.y = 0.15;
    this.scene.add(island);

    // scalloped grassy top
    const shape = new THREE.Shape();
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = 14.6 + Math.sin(a * 9) * 0.22 + Math.cos(a * 15) * 0.1;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const grassGeo = new THREE.ShapeGeometry(shape);
    const grass = new THREE.Mesh(grassGeo, toon(PALETTE.grass));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = 0.2;
    grass.receiveShadow = true;
    island.add(grass);

    const skirt = mesh(new THREE.CylinderGeometry(14.45, 14.2, 0.45, 100), toon(PALETTE.grassDark));
    skirt.position.y = 0;
    skirt.receiveShadow = true;
    island.add(skirt);

    const soil = mesh(new THREE.CylinderGeometry(14.2, 7.2, 4.6, 64, 1), toon(PALETTE.soil));
    soil.position.y = -2.5;
    soil.receiveShadow = true;
    island.add(soil);
    const deep = mesh(new THREE.ConeGeometry(7.2, 4.6, 32, 2), toon(PALETTE.soilDark));
    deep.rotation.x = Math.PI;
    deep.position.y = -7.1;
    island.add(deep);

    // grass fringe
    for (let i = 0; i < 54; i++) {
      const a = (i / 54) * Math.PI * 2;
      const r = 14.45;
      const tuft = createGrassTuft(i % 3 ? 0x8bda9b : 0x74c98b, 0.35 + Math.random() * 0.35, 3);
      tuft.position.set(Math.cos(a) * r, -0.08, Math.sin(a) * r);
      tuft.rotation.y = Math.random() * 6;
      island.add(tuft);
    }

    // hanging vines & roots
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.2;
      const start = new THREE.Vector3(Math.cos(a) * 13.8, -0.05, Math.sin(a) * 13.8);
      const curves = [
        start.clone().add(new THREE.Vector3(Math.cos(a) * 0.5, -1.4, Math.sin(a) * 0.5)),
        start.clone().add(new THREE.Vector3(Math.cos(a) * 1.0, -2.6 - Math.random() * 1.4, Math.sin(a) * 1.0)),
        start.clone().add(new THREE.Vector3(Math.cos(a) * 1.3, -3.6 - Math.random() * 1.8, Math.sin(a) * 1.3)),
      ];
      const curve = new THREE.CatmullRomCurve3(curves);
      const vine = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 10, 0.035, 5, false),
        toon(0x6fbd84),
      );
      island.add(vine);
      for (let k = 1; k < 4; k++) {
        const p = curve.getPoint(k / 4);
        const leaf = mesh(new THREE.SphereGeometry(0.16, 8, 6), toon(0x88d69a));
        leaf.scale.set(0.5, 0.16, 1.1);
        leaf.position.copy(p);
        leaf.rotation.y = Math.random() * 3;
        island.add(leaf);
      }
    }

    // patches on grass
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 11;
      const patch = new THREE.Mesh(
        new THREE.CircleGeometry(0.8 + Math.random() * 1.6, 18),
        toon(Math.random() > 0.5 ? PALETTE.grassLight : 0x8ddc9e, { transparent: true, opacity: 0.6 }),
      );
      patch.rotation.x = -Math.PI / 2;
      patch.rotation.z = Math.random() * 6;
      patch.position.set(Math.cos(a) * r, 0.215, Math.sin(a) * r);
      patch.scale.y = 0.6 + Math.random() * 0.6;
      island.add(patch);
    }

    // path stones toward carousel
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const z = 9.4 - t * 7.6;
      const x = Math.sin(t * Math.PI * 2) * 0.85;
      const stone = createSteppingStone(0.62 - t * 0.13, i % 3 === 0 ? 0xffe6c7 : 0xfff1d8);
      stone.position.set(x, 0.26, z);
      stone.rotation.y = Math.random();
      island.add(stone);
    }
    // radial little stones
    for (const g of GAMES) {
      const [x, , z] = g.station;
      const inner = new THREE.Vector3(-x, 0, -z).normalize();
      const end = new THREE.Vector3(x + inner.x * 2.1, 0, z + inner.z * 2.1);
      const start = new THREE.Vector3(inner.x * 2.3, 0, inner.z * 1.6);
      for (let i = 1; i < 3; i++) {
        const p = start.clone().lerp(end, i / 3);
        const st = createSteppingStone(0.3, 0xffe9cb);
        st.position.set(p.x, 0.25, p.z);
        st.scale.setScalar(0.8);
        island.add(st);
      }
    }

    // flowers & mushrooms
    const flowerColors = [0xffa7c7, 0xffc98f, 0xfff1a8, 0xbfa8ff, 0xa8e5ff, 0xff9d9d];
    const placed: THREE.Vector3[] = [];
    const freeSpot = (minR: number, maxR: number) => {
      for (let tries = 0; tries < 30; tries++) {
        const a = Math.random() * Math.PI * 2;
        const r = minR + Math.random() * (maxR - minR);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (Math.abs(x) < 2.4 && z > -3 && z < 9) continue;
        let ok = true;
        for (const g of GAMES) {
          if (Math.hypot(x - g.station[0], z - g.station[2]) < 3.5) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        if (placed.some((p) => p.distanceTo(new THREE.Vector3(x, 0, z)) < 1.2)) continue;
        placed.push(new THREE.Vector3(x, 0, z));
        return { x, z };
      }
      return null;
    };

    for (let i = 0; i < 36; i++) {
      const spot = freeSpot(3.2, 13.4);
      if (!spot) continue;
      const h = 0.7 + Math.random() * 1.25;
      const flower = createFlower({
        color: pick(flowerColors),
        center: 0xffd86b,
        height: h,
        size: 0.28 + Math.random() * 0.22,
        petalCount: Math.random() > 0.5 ? 6 : 7,
        bell: Math.random() > 0.78,
      });
      flower.position.set(spot.x, 0.22, spot.z);
      flower.rotation.y = Math.random() * 6;
      island.add(flower);
      if (i % 4 === 0) {
        const tuft = createGrassTuft(0x76c98b, 0.4, 4);
        tuft.position.set(spot.x + 0.35, 0.22, spot.z + 0.2);
        island.add(tuft);
      }
    }
    for (let i = 0; i < 13; i++) {
      const spot = freeSpot(4, 13.2);
      if (!spot) continue;
      const m = createMushroom(0.55 + Math.random() * 0.7, i % 3 === 0 ? 0xffc58a : 0xff8d87);
      m.position.set(spot.x, 0.2, spot.z);
      m.rotation.y = Math.random() * 6;
      island.add(m);
    }

    // trees
    const treeSpots: [number, number, number][] = [
      [-11.3, 0, -5.8],
      [11.5, 0, -6.4],
      [-9.2, 0, -9.2],
      [8.8, 0, -9.6],
      [-12.6, 0, 2.2],
      [12.4, 0, 1.6],
    ];
    treeSpots.forEach(([x, y, z], i) => {
      const tree = createTree({
        height: 2.6 + (i % 3) * 0.45,
        foliage: i % 2 ? 0x6ec27c : 0x82d386,
        scale: 0.95 + (i % 2) * 0.2,
        lanterns: i === 1 || i === 2,
        fruit: i === 4,
      });
      tree.position.set(x, y + 0.18, z);
      tree.rotation.y = Math.random() * 6;
      island.add(tree);
    });

    // fences
    for (const [x, z, rot] of [
      [-11.6, 7.2, 0.2],
      [11.6, 7.2, -0.2],
      [-4.2, -11.4, 0.1],
      [4.2, -11.4, -0.1],
    ]) {
      const fence = createFence(3.2);
      fence.position.set(x, 0.2, z);
      fence.rotation.y = rot;
      island.add(fence);
    }

    // lantern posts along the path
    for (const [x, z, light] of [
      [-3.6, 7.4, true],
      [3.9, 6.4, false],
      [-5.2, -3.4, true],
      [5.4, -2.2, false],
    ] as [number, number, boolean][]) {
      const post = new THREE.Group();
      const pole = mesh(new THREE.CylinderGeometry(0.075, 0.1, 2.7, 7), toon(PALETTE.woodDark));
      pole.position.y = 1.35;
      post.add(pole);
      const arm = mesh(new RoundedBoxGeometry(0.75, 0.09, 0.1, 2, 0.03), toon(PALETTE.woodDark));
      arm.position.set(0.3, 2.62, 0);
      post.add(arm);
      const lantern = createLantern(0.75, 0xffd58e, light);
      lantern.position.set(0.62, 2.32, 0);
      post.add(lantern);
      const cap = mesh(new THREE.ConeGeometry(0.2, 0.24, 8), toon(0xff9ec7));
      cap.position.y = 2.8;
      post.add(cap);
      post.position.set(x, 0.2, z);
      island.add(post);
    }

    // bunting behind carousel
    const poleL = mesh(new THREE.CylinderGeometry(0.06, 0.09, 4.4, 6), toon(PALETTE.woodDark));
    poleL.position.set(-7.6, 2.4, -8.7);
    island.add(poleL);
    const poleR = poleL.clone();
    poleR.position.x = 7.6;
    island.add(poleR);
    island.add(createBunting(new THREE.Vector3(-7.6, 4.5, -8.7), new THREE.Vector3(7.6, 4.5, -8.7), 14));

    // balloons
    for (const [x, z, color, s] of [
      [-8.2, 5.3, 0xff9ec7, 0.9],
      [8.6, 4.4, 0xffd166, 0.75],
      [7.8, -4.6, 0xbfa8ff, 0.65],
    ] as [number, number, number, number][]) {
      const b = createBalloon(color, s);
      b.position.set(x, 3.2, z);
      b.userData.baseY = b.position.y;
      b.userData.phase = Math.random() * 6;
      island.add(b);
      (island as THREE.Group & { __balloons?: THREE.Group[] }).__balloons ??= [];
      (island as THREE.Group & { __balloons?: THREE.Group[] }).__balloons!.push(b);
    }

    // windmill off to one side
    const windmill = createWindmill(0.8);
    windmill.position.set(-13.2, 0.2, 4.8);
    windmill.rotation.y = 0.4;
    island.add(windmill);

    const balloons = (island as THREE.Group & { __balloons?: THREE.Group[] }).__balloons;
    if (balloons) {
      this.updaters.push((t) => {
        balloons.forEach((b, i) => {
          b.position.y = (b.userData.baseY as number) + Math.sin(t * 0.7 + b.userData.phase) * 0.4;
          b.rotation.z = Math.sin(t * 0.5 + i) * 0.06;
        });
      });
    }

    // pond near hop station as part of the scenery
    const pond = createPond(2.4);
    pond.scale.setScalar(0.6);
    pond.position.set(-9.7, 0.2, 7.3);
    island.add(pond);

    // 岛上绝大多数花草树木都是静态装饰，合并后可将数百个 draw call 压到几十个。
    mergeStaticMeshes(island);
    this.island = island;
  }

  private island!: THREE.Group;
  private desiredCam = new THREE.Vector3();
  private desiredLook = new THREE.Vector3();

  private buildSkyDecor() {
    const clouds = createClouds(12, 62, 18);
    this.scene.add(clouds);
    this.updaters.push((t) => (clouds.userData.update as (t: number) => void)?.(t));

    const rainbow = createRainbow(new THREE.Vector3(23, 1, -62), 1.8, 0.3);
    rainbow.rotation.z = 0.1;
    this.scene.add(rainbow);

    const islands: [number, number, number, number][] = [
      [-35, 1, -72, 0.85],
      [38, 6, -84, 0.95],
      [-24, -6, -60, 0.55],
      [30, -5, -66, 0.6],
    ];
    for (const [x, y, z, s] of islands) {
      const isle = createDistantIsland(s);
      isle.position.set(x, y, z);
      isle.rotation.y = Math.random() * 6;
      mergeStaticMeshes(isle);
      this.scene.add(isle);
      this.islandFloat.push({ obj: isle, base: y, phase: Math.random() * 6 });
    }

    // cloud sea below the island
    const under = createClouds(14, 44, 0);
    under.position.y = -10;
    under.children.forEach((c) => {
      c.position.y = -8 - Math.random() * 6;
    });
    this.scene.add(under);
  }

  private islandFloat: { obj: THREE.Object3D; base: number; phase: number }[] = [];

  private buildCarousel() {
    const group = new THREE.Group();
    group.position.set(0, 0.22, -1.2);
    this.scene.add(group);
    this.carousel = group;

    const base = mesh(new THREE.CylinderGeometry(2.85, 3.05, 0.42, 48), toon(0xffd9e5));
    base.position.y = 0.21;
    base.receiveShadow = true;
    group.add(base);
    const baseTop = mesh(new THREE.CylinderGeometry(2.72, 2.72, 0.16, 48), toon(0xfff4df));
    baseTop.position.y = 0.5;
    group.add(baseTop);
    const rim = mesh(new THREE.TorusGeometry(2.9, 0.09, 8, 64), toon(0xffc06b, { emissive: 0xffb347, emissiveIntensity: 0.15 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.5;
    group.add(rim);

    const spin = new THREE.Group();
    spin.position.y = 0.58;
    group.add(spin);
    this.carouselSpin = spin;

    const pole = mesh(new THREE.CylinderGeometry(0.17, 0.22, 3.5, 12), toon(0xffe5ad));
    pole.position.y = 1.75;
    spin.add(pole);
    for (let i = 0; i < 7; i++) {
      const ring = mesh(new THREE.TorusGeometry(0.2, 0.025, 5, 14), toon(0xffb3c9));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.5 + i * 0.42;
      spin.add(ring);
    }

    // striped canopy
    const stripe = document.createElement('canvas');
    stripe.width = 512;
    stripe.height = 64;
    const sctx = stripe.getContext('2d')!;
    const cols = ['#ff92b8', '#fff0d4', '#ffca79', '#fff0d4'];
    for (let i = 0; i < 16; i++) {
      sctx.fillStyle = cols[i % cols.length];
      sctx.fillRect((512 / 16) * i, 0, 512 / 16 + 1, 64);
    }
    const tex = new THREE.CanvasTexture(stripe);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    const canopyMat = new THREE.MeshToonMaterial({ map: tex, gradientMap: (toon(0xffffff).gradientMap as THREE.Texture) });
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(3.15, 1.65, 32, 1, true), canopyMat);
    canopy.position.y = 3.75;
    canopy.castShadow = true;
    spin.add(canopy);
    const capTop = mesh(new THREE.SphereGeometry(0.28, 16, 12), toon(0xffd166));
    capTop.position.y = 4.6;
    spin.add(capTop);
    const flagpole = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), toon(0xfff0cf));
    flagpole.position.y = 5.15;
    spin.add(flagpole);
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 3), toon(0xff8fb8, { side: THREE.DoubleSide }));
    flag.position.set(0.25, 5.45, 0);
    flag.rotation.z = Math.PI / 2;
    spin.add(flag);

    // scalloped trim + lights
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const trim = mesh(new THREE.SphereGeometry(0.16, 10, 8), toon(i % 2 ? 0xfff2d8 : 0xffa8c5));
      trim.position.set(Math.cos(a) * 3.0, 3.28, Math.sin(a) * 3.0);
      trim.scale.y = 0.7;
      spin.add(trim);
      const bulb = mesh(
        new THREE.SphereGeometry(0.075, 8, 6),
        toon(0xffe58a, { emissive: 0xffd166, emissiveIntensity: 1.2 }),
      );
      bulb.position.set(Math.cos(a) * 3.0, 3.18, Math.sin(a) * 3.0);
      spin.add(bulb);
      this.carouselBulbs.push(bulb);
    }

    // flower seats on poles
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const seat = new THREE.Group();
      seat.position.set(Math.cos(a) * 1.75, 0, Math.sin(a) * 1.75);
      const rod = mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.3, 7), toon(0xd9b57e));
      rod.position.y = 1.55;
      seat.add(rod);
      const cup = mesh(new THREE.SphereGeometry(0.5, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), toon(i % 2 ? 0xffb3cf : 0x9fe3d1));
      cup.rotation.x = Math.PI;
      cup.position.y = 0.75;
      cup.scale.y = 0.7;
      seat.add(cup);
      const cushion = mesh(new THREE.TorusGeometry(0.4, 0.09, 8, 20), toon(0xfff1d8));
      cushion.rotation.x = Math.PI / 2;
      cushion.position.y = 0.53;
      seat.add(cushion);
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        const petal = mesh(new THREE.SphereGeometry(0.24, 10, 8), toon(i % 2 ? 0xffe4ef : 0xe3fbf4));
        petal.scale.set(0.7, 0.16, 1.2);
        petal.position.set(Math.cos(pa) * 0.48, 0.75, Math.sin(pa) * 0.48);
        petal.rotation.y = -pa;
        seat.add(petal);
      }
      const glow = glowSprite(i % 2 ? 0xffb3cf : 0x9fe3d1, 1.1, 0.3);
      glow.position.y = 0.9;
      seat.add(glow);
      seat.userData.baseY = 0;
      seat.userData.phase = i * 1.7;
      spin.add(seat);
      this.carouselSeats.push(seat);
    }

    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(3.25, 12, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hit.position.y = 2.2;
    hit.userData = { kind: 'carousel' };
    group.add(hit);
    this.carouselHit = hit;
    this.interactive.push(hit);

    // 底座不旋转；旋转部分排除会单独运动的座椅、灯泡和小旗。
    mergeStaticMeshes(group, { skip: [spin, hit] });
    mergeStaticMeshes(spin, { skip: [...this.carouselSeats, ...this.carouselBulbs, flag] });

    this.updaters.push((t, dt) => {
      this.carouselBoost = Math.max(0, this.carouselBoost - dt * 0.75);
      const smooth = 1 - Math.exp(-dt * 3);
      this.carouselSpeed += (0.3 + this.carouselBoost - this.carouselSpeed) * smooth;
      spin.rotation.y += this.carouselSpeed * dt;
      this.carouselSeats.forEach((seat, i) => {
        seat.position.y = Math.sin(t * 1.8 + i * 1.7) * 0.16;
        seat.rotation.y = Math.sin(t * 0.9 + i) * 0.2;
      });
      flag.rotation.y = Math.sin(t * 2.1) * 0.25;
      this.carouselBulbs.forEach((bulb, i) => {
        const pulse = 0.9 + Math.sin(t * 3 + i * 0.7) * 0.15;
        bulb.scale.setScalar(pulse);
      });
    });
  }

  private buildStations() {
    GAMES.forEach((meta, index) => {
      const stationGroup = new THREE.Group();
      stationGroup.position.set(meta.station[0], 0.2, meta.station[2]);
      this.scene.add(stationGroup);

      const base = this.createPetalBase(meta);
      stationGroup.add(base);

      const themed = this.createThemedStation(meta);
      stationGroup.add(themed);

      // light column
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.95, 3.1, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color: meta.color,
          transparent: true,
          opacity: 0.05,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      beam.position.y = 1.9;
      stationGroup.add(beam);

      const groundGlow = glowSprite(meta.color, 3.2, 0.24);
      groundGlow.position.y = 0.35;
      stationGroup.add(groundGlow);

      // floating dream orb
      const orb = new THREE.Group();
      orb.position.y = 3.55;
      // 整个光球都在旋转/浮动，合并时跳过它和它的子树。
      orb.userData.dynamic = true;
      stationGroup.add(orb);

      const ringA = mesh(
        new THREE.TorusGeometry(0.98, 0.045, 8, 40),
        toon(0xffe5a3, { emissive: 0xffc85e, emissiveIntensity: 0.65 }),
      );
      ringA.rotation.x = Math.PI / 2;
      orb.add(ringA);
      const ringB = mesh(
        new THREE.TorusGeometry(0.86, 0.03, 8, 36),
        toon(meta.color2, { emissive: meta.color2, emissiveIntensity: 0.4 }),
      );
      ringB.rotation.set(0.7, 0.3, 0.5);
      orb.add(ringB);

      const glassMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uColor: { value: new THREE.Color(meta.color) },
          uColor2: { value: new THREE.Color(meta.color2) },
        },
        vertexShader: `
          varying vec3 vNormal; varying vec3 vView; varying vec2 vUv;
          void main(){
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(position,1.0);
            vNormal = normalize(normalMatrix * normal);
            vView = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform vec3 uColor, uColor2;
          varying vec3 vNormal; varying vec3 vView; varying vec2 vUv;
          void main(){
            float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.2);
            vec3 col = mix(uColor, uColor2, vUv.y * 0.7 + 0.15 * sin(vUv.x * 20.0));
            col = mix(col, vec3(1.0), f * 0.3);
            float a = 0.04 + f * 0.3;
            gl_FragColor = vec4(col, a);
          }`,
      });
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.84, 28, 20), glassMat);
      orb.add(glass);

      const inner = new THREE.Group();
      inner.scale.setScalar(1.04);
      inner.add(this.createOrbIcon(meta));
      orb.add(inner);

      const orbGlow = glowSprite(meta.color, 1.8, 0.16);
      orb.add(orbGlow);
      const star = starSprite(0xfff1ba, 0.5, 0.5);
      star.position.set(0.9, 0.8, 0.2);
      orb.add(star);

      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(1.35, 10, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.userData = { kind: 'station', id: meta.id };
      stationGroup.add(hit);
      hit.position.y = 3.55;
      this.interactive.push(hit);

      const label = document.createElement('button');
      label.className = 'hub-label';
      label.type = 'button';
      label.style.setProperty('--c', meta.color);
      label.style.setProperty('--c2', meta.color2);
      label.style.setProperty('--cd', meta.deep);
      label.style.setProperty('--cd2', meta.deep2);
      label.innerHTML = `<span class="label-icon" aria-hidden="true">${icon(meta.icon, 15)}</span><span>${meta.title}</span><span class="label-char"> ${meta.character}</span><span class="sr-only">，和${meta.character}一起进入游戏</span>`;
      label.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectStation(meta.id);
      });
      this.ui.labelsEl.appendChild(label);

      // 合并游乐屋的静态部分（底座、装饰），光球与拾取区域保持独立。
      mergeStaticMeshes(stationGroup, { skip: [orb, hit] });

      const station: Station = {
        meta,
        group: stationGroup,
        orb,
        ringA,
        ringB,
        orbInner: inner,
        hit,
        bug: null as unknown as BugCharacter,
        bugHit: null as unknown as THREE.Mesh,
        bugPlate: new THREE.Group(),
        baseY: 3.55,
        hoverK: 0,
        hoverTarget: 0,
        label,
        labelWidth: 140,
        anchor: new THREE.Vector3(),
        phase: index * 1.37,
      };
      this.stations.set(meta.id, station);
    });
  }

  private createPetalBase(meta: GameMeta) {
    const group = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const petal = mesh(new THREE.SphereGeometry(0.78, 16, 10), toon(i % 2 ? meta.soft : 0xfff5e4));
      petal.scale.set(0.95, 0.16, 1.6);
      petal.position.set(Math.cos(a) * 1.08, 0.09, Math.sin(a) * 1.08);
      petal.rotation.y = -a;
      petal.rotation.x = 0.05;
      group.add(petal);
    }
    const disc = mesh(new THREE.CylinderGeometry(1.55, 1.7, 0.24, 32), toon(meta.soft));
    disc.position.y = 0.17;
    disc.receiveShadow = true;
    group.add(disc);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.62, 0.035, 6, 48),
      new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: 0.55 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.3;
    group.add(ring);
    return group;
  }

  private createThemedStation(meta: GameMeta) {
    const group = new THREE.Group();
    group.position.y = 0.28;
    switch (meta.id) {
      case 'hop': {
        const pond = createPond(1.55);
        pond.position.y = 0.02;
        group.add(pond);
        const padSpots: [number, number, number, number][] = [
          [-0.42, 0.05, -0.28, 0.9],
          [0.55, 0.05, 0.25, 0.7],
          [0.1, 0.05, -0.6, 0.55],
        ];
        padSpots.forEach(([x, y, z, s], i) => {
          const pad = createLilyPad(s, i === 0 ? 0x8fe09a : 0x7fd28c, i === 1 ? 0xffc0d8 : null);
          pad.position.set(x, y, z);
          group.add(pad);
        });
        const reed = new THREE.Group();
        for (let i = 0; i < 3; i++) {
          const stalk = mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.9 + i * 0.3, 5), toon(0x7dbd7a));
          stalk.position.set(0.55 + i * 0.1, (0.9 + i * 0.3) / 2, -0.65);
          stalk.rotation.z = -0.1 + i * 0.08;
          reed.add(stalk);
          const cat = mesh(new THREE.CapsuleGeometry(0.07, 0.18, 3, 8), toon(0x9a6f56));
          cat.position.set(stalk.position.x + 0.02, 0.9 + i * 0.3, -0.65);
          reed.add(cat);
        }
        group.add(reed);
        const drop = mesh(new THREE.SphereGeometry(0.18, 14, 10), toon(0xbff8ff, { emissive: 0x8eeaff, emissiveIntensity: 1.2 }));
        drop.scale.set(0.8, 1.2, 0.8);
        drop.position.set(-0.55, 0.45, -0.1);
        group.add(drop);
        group.add(glowSprite(0x8eeaff, 1.2, 0.5));
        break;
      }
      case 'rhythm': {
        const stage = mesh(new THREE.CylinderGeometry(1.45, 1.55, 0.22, 28), toon(0xffe9b8));
        stage.position.y = 0.2;
        group.add(stage);
        const colors = [0xff8db4, 0xffc45c, 0x8fe3c8, 0x8fd4ff, 0xc3a5ff];
        colors.forEach((c, i) => {
          const tile = mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 12), toon(c));
          tile.position.set((i - 2) * 0.48, 0.34, 0.1);
          group.add(tile);
        });
        colors.forEach((c, i) => {
          const height = 0.75 + i * 0.18;
          const fl = createFlower({ color: c, height, size: 0.24, petalCount: 5, bell: true, center: 0xfff0b0 });
          fl.position.set((i - 2) * 0.5, 0.35, -0.95 + Math.abs(i - 2) * 0.1);
          group.add(fl);
        });
        const notePositions: [number, number, number][] = [
          [-0.8, 1.9, 0.2],
          [0.4, 2.3, -0.1],
          [1.0, 1.7, 0.3],
        ];
        notePositions.forEach(([x, y, z], i) => {
          const note = this.makeMusicNote(i === 1 ? 0xffc45c : 0xff8db4, 0.5);
          note.position.set(x, y, z);
          note.userData.baseY = y;
          note.userData.phase = i * 1.4;
          group.add(note);
          this.updaters.push((t) => {
            note.position.y = (note.userData.baseY as number) + Math.sin(t * 1.6 + (note.userData.phase as number)) * 0.12;
            note.rotation.y = t * 0.5 + i;
          });
        });
        const drum = mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.3, 16), toon(0xffb07d));
        drum.position.set(-0.95, 0.42, 0.5);
        group.add(drum);
        break;
      }
      case 'puzzle': {
        const postGeo = new THREE.CylinderGeometry(0.09, 0.12, 2.1, 8);
        const postMat = toon(0xfff2da);
        for (const sx of [-1, 1]) {
          const post = mesh(postGeo, postMat);
          post.position.set(sx * 1.0, 1.2, -0.6);
          group.add(post);
          const top = mesh(new THREE.SphereGeometry(0.16, 12, 8), toon(0xffc6dd));
          top.position.set(sx * 1.0, 2.28, -0.6);
          group.add(top);
        }
        const arch = mesh(new THREE.TorusGeometry(1.0, 0.1, 8, 28, Math.PI), toon(0xfff2da));
        arch.position.set(0, 2.2, -0.6);
        group.add(arch);
        // stained glass panes
        const paneColors = [0xff8db4, 0xffd166, 0x8fe3c8, 0x8fd4ff, 0xc3a5ff];
        for (let i = 0; i < 5; i++) {
          const a0 = Math.PI - (i / 5) * Math.PI;
          const a1 = Math.PI - ((i + 1) / 5) * Math.PI;
          const shape = new THREE.Shape();
          shape.moveTo(0, 0);
          shape.lineTo(Math.cos(a0) * 0.85, Math.sin(a0) * 0.85);
          shape.lineTo(Math.cos(a1) * 0.85, Math.sin(a1) * 0.85);
          shape.closePath();
          const pane = new THREE.Mesh(
            new THREE.ShapeGeometry(shape),
            new THREE.MeshBasicMaterial({
              color: paneColors[i],
              transparent: true,
              opacity: 0.78,
              side: THREE.DoubleSide,
            }),
          );
          pane.position.set(0, 2.2, -0.58);
          group.add(pane);
        }
        const star = starSprite(0xfff4bc, 1.6, 0.8);
        star.position.set(0, 2.2, -0.3);
        group.add(star);
        for (let i = 0; i < 8; i++) {
          const tile = mesh(new THREE.BoxGeometry(0.26, 0.05, 0.26), toon(paneColors[i % 5]));
          const a = Math.random() * Math.PI * 2;
          const r = 0.5 + Math.random() * 0.9;
          tile.position.set(Math.cos(a) * r, 0.32, Math.sin(a) * r + 0.2);
          tile.rotation.y = Math.random() * 3;
          group.add(tile);
        }
        break;
      }
      case 'draw': {
        const easel = new THREE.Group();
        easel.position.set(0, 0.25, 0.2);
        easel.rotation.y = -0.18;
        group.add(easel);
        for (const sx of [-1, 0, 1]) {
          const leg = mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.55, 6), toon(PALETTE.wood));
          leg.position.set(sx * 0.52, 0.65, sx === 0 ? -0.28 : 0.05);
          leg.rotation.z = sx * 0.2;
          leg.rotation.x = sx === 0 ? -0.3 : 0;
          easel.add(leg);
        }
        const board = mesh(new RoundedBoxGeometry(1.3, 0.95, 0.08, 3, 0.05), toon(0xfff8e7));
        board.position.set(0, 1.35, 0.1);
        board.rotation.x = -0.12;
        easel.add(board);
        const splashes = [0xff8db4, 0xffd166, 0x8fe3c8, 0x8fd4ff, 0xc3a5ff];
        splashes.forEach((c, i) => {
          const splash = mesh(new THREE.CircleGeometry(0.08 + Math.random() * 0.14, 12), toon(c, { side: THREE.DoubleSide }));
          splash.position.set((i - 2) * 0.22, 1.25 + Math.sin(i * 2) * 0.2, 0.16);
          splash.rotation.x = -0.12;
          easel.add(splash);
        });
        const brush = new THREE.Group();
        const handle = mesh(new THREE.CylinderGeometry(0.045, 0.06, 1.1, 8), toon(0xc28a5e));
        handle.position.y = 0.55;
        brush.add(handle);
        const ferrule = mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.16, 8), toon(0xffd166));
        ferrule.position.y = 1.15;
        brush.add(ferrule);
        const bristle = mesh(new THREE.ConeGeometry(0.16, 0.42, 10), toon(0xff8db4));
        bristle.position.y = 1.42;
        brush.add(bristle);
        brush.position.set(0.95, 0.2, 0.85);
        brush.rotation.z = -0.45;
        brush.rotation.x = 0.1;
        group.add(brush);
        const potColors = [0xff8db4, 0x8fd4ff, 0xffd166];
        potColors.forEach((c, i) => {
          const pot = mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.25, 10), toon(0xf7e4cc));
          pot.position.set(-1.0 + i * 0.35, 0.3, 0.75);
          group.add(pot);
          const paint = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 10), toon(c, { emissive: c, emissiveIntensity: 0.2 }));
          paint.position.set(-1.0 + i * 0.35, 0.44, 0.75);
          group.add(paint);
        });
        break;
      }
      case 'hunt': {
        const base = mesh(new THREE.CylinderGeometry(1.15, 1.3, 0.18, 20), toon(0x6e7b9e));
        base.position.y = 0.16;
        group.add(base);
        const log = mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.4, 10), toon(0x8e6b58));
        log.position.set(-0.2, 0.42, 0.55);
        log.rotation.z = Math.PI / 2;
        log.rotation.y = 0.2;
        group.add(log);
        // lantern on a crooked post
        const post = mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.9, 6), toon(0x5d5870));
        post.position.set(0.7, 1.15, -0.55);
        post.rotation.z = 0.12;
        group.add(post);
        const lantern = createLantern(0.7, 0xffd88e, true);
        lantern.position.set(0.82, 2.05, -0.5);
        group.add(lantern);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const leaf = mesh(new THREE.ConeGeometry(0.22, 1.1 + (i % 3) * 0.4, 4), toon(0x5e8c74));
          leaf.position.set(Math.cos(a) * 1.15, 0.8, Math.sin(a) * 1.05);
          leaf.rotation.z = Math.cos(a) * 0.28;
          group.add(leaf);
        }
        for (let i = 0; i < 3; i++) {
          const mush = createMushroom(0.28 + i * 0.06, 0x9fbfe8);
          mush.position.set(-0.8 + i * 0.35, 0.3, -0.1 - i * 0.2);
          group.add(mush);
        }
        for (let i = 0; i < 5; i++) {
          const glow = glowSprite(0xdcff86, 0.8 + Math.random() * 0.6, 0.6);
          glow.position.set(rand(-1.2, 1.2), rand(0.7, 2.1), rand(-1, 1));
          group.add(glow);
          this.updaters.push((t) => {
            glow.position.y += Math.sin(t * 1.7 + i) * 0.0008;
          });
        }
        break;
      }
      case 'build': {
        const stump = mesh(new THREE.CylinderGeometry(1.15, 1.3, 0.55, 16), toon(0x9e7355));
        stump.position.y = 0.35;
        group.add(stump);
        const rings = mesh(new THREE.TorusGeometry(1.05, 0.035, 5, 32), toon(0xc99a72));
        rings.rotation.x = Math.PI / 2;
        rings.position.y = 0.63;
        group.add(rings);
        const tree = new THREE.Group();
        const trunk = mesh(new THREE.CylinderGeometry(0.2, 0.3, 1.5, 8), toon(PALETTE.woodDark));
        trunk.position.y = 1.1;
        tree.add(trunk);
        const foliage = mesh(new THREE.IcosahedronGeometry(0.85, 1), toon(0x88d69a));
        foliage.position.y = 2.1;
        tree.add(foliage);
        const foliage2 = mesh(new THREE.IcosahedronGeometry(0.55, 1), toon(0x9fe3a2));
        foliage2.position.set(0.55, 1.8, 0.1);
        tree.add(foliage2);
        // tiny platform + house
        const platform = mesh(new RoundedBoxGeometry(1.3, 0.12, 0.9, 2, 0.03), toon(PALETTE.wood));
        platform.position.set(-0.25, 1.25, 0.25);
        tree.add(platform);
        const house = mesh(new RoundedBoxGeometry(0.6, 0.5, 0.55, 3, 0.06), toon(0xfff0d4));
        house.position.set(-0.25, 1.56, 0.25);
        tree.add(house);
        const roof = mesh(new THREE.ConeGeometry(0.52, 0.36, 4), toon(0xff8db4));
        roof.position.set(-0.25, 1.99, 0.25);
        roof.rotation.y = Math.PI / 4;
        tree.add(roof);
        const door = mesh(new THREE.BoxGeometry(0.16, 0.24, 0.02), toon(0xb98055));
        door.position.set(-0.25, 1.48, 0.53);
        tree.add(door);
        const window = mesh(new THREE.BoxGeometry(0.13, 0.13, 0.02), toon(0xffe58a, { emissive: 0xffd166, emissiveIntensity: 0.6 }));
        window.position.set(-0.05, 1.63, 0.53);
        tree.add(window);
        const flagpole = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 5), toon(0xfff4df));
        flagpole.position.set(-0.25, 2.35, 0.25);
        tree.add(flagpole);
        const flag = mesh(new THREE.ConeGeometry(0.12, 0.28, 3), toon(0xffd166, { side: THREE.DoubleSide }));
        flag.position.set(-0.15, 2.47, 0.25);
        flag.rotation.z = Math.PI / 2;
        tree.add(flag);
        group.add(tree);
        break;
      }
    }
    return group;
  }

  private createOrbIcon(meta: GameMeta) {
    const g = new THREE.Group();
    switch (meta.id) {
      case 'hop': {
        const leaf = mesh(new THREE.SphereGeometry(0.52, 16, 10), toon(0x9fe3a2));
        leaf.scale.set(0.55, 0.12, 1);
        leaf.rotation.z = 0.2;
        g.add(leaf);
        const drop = mesh(new THREE.SphereGeometry(0.26, 16, 12), toon(0xc8fbff, { emissive: 0x8eeaff, emissiveIntensity: 1.4 }));
        drop.scale.set(0.8, 1.2, 0.8);
        drop.position.set(0, 0.38, 0);
        g.add(drop);
        break;
      }
      case 'rhythm': {
        const note = this.makeMusicNote(0xfff0b0, 1.25);
        g.add(note);
        const note2 = this.makeMusicNote(0xffb3d0, 0.9);
        note2.position.set(0.35, -0.18, 0.1);
        note2.rotation.z = 0.3;
        g.add(note2);
        break;
      }
      case 'puzzle': {
        for (const side of [-1, 1] as const) {
          const shape = new THREE.Shape();
          shape.moveTo(0, 0);
          shape.bezierCurveTo(side * 0.25, 0.5, side * 0.65, 0.52, side * 0.72, 0.12);
          shape.bezierCurveTo(side * 0.76, -0.28, side * 0.3, -0.34, 0, 0);
          const wing = new THREE.Mesh(
            new THREE.ShapeGeometry(shape, 12),
            toon(side === 1 ? 0xffc6e4 : 0xbfa8ff, { side: THREE.DoubleSide, emissive: side === 1 ? 0xff8db4 : 0x8fd4ff, emissiveIntensity: 0.2 }),
          );
          wing.position.z = 0;
          g.add(wing);
        }
        const body = mesh(new THREE.CapsuleGeometry(0.05, 0.26, 3, 6), toon(0x6b4a86));
        body.rotation.z = Math.PI / 2;
        g.add(body);
        break;
      }
      case 'draw': {
        const colors = [0xff8db4, 0xffd166, 0x8fe3c8, 0x8fd4ff, 0xc3a5ff];
        for (let i = 0; i < 5; i++) {
          const arc = mesh(new THREE.TorusGeometry(0.4 + i * 0.06, 0.035, 6, 20, Math.PI), toon(colors[i], { emissive: colors[i], emissiveIntensity: 0.3 }));
          arc.rotation.z = 0.2;
          g.add(arc);
        }
        const brush = new THREE.Group();
        const handle = mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.6, 6), toon(0xfff0d4));
        handle.rotation.z = 0.7;
        brush.add(handle);
        const tip = mesh(new THREE.ConeGeometry(0.1, 0.22, 8), toon(0xff8db4));
        tip.position.set(0.3, 0.3, 0);
        tip.rotation.z = -0.9;
        brush.add(tip);
        brush.position.set(0.1, -0.2, 0.3);
        g.add(brush);
        break;
      }
      case 'hunt': {
        const lantern = createLantern(0.8, 0xffe4a0, true);
        g.add(lantern);
        break;
      }
      case 'build': {
        const house = mesh(new RoundedBoxGeometry(0.56, 0.45, 0.5, 2, 0.06), toon(0xfff0d4));
        house.position.y = 0.05;
        g.add(house);
        const roof = mesh(new THREE.ConeGeometry(0.48, 0.36, 4), toon(0xff8db4));
        roof.position.y = 0.45;
        roof.rotation.y = Math.PI / 4;
        g.add(roof);
        const trunk = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 7), toon(PALETTE.woodDark));
        trunk.position.y = -0.4;
        g.add(trunk);
        const leaf = mesh(new THREE.IcosahedronGeometry(0.3, 1), toon(0x88d69a));
        leaf.position.set(0.42, 0.1, 0.1);
        g.add(leaf);
        break;
      }
    }
    return g;
  }

  private makeMusicNote(color: number, scale = 1) {
    const g = new THREE.Group();
    const head = mesh(new THREE.SphereGeometry(0.2, 12, 9), toon(color), 0, 0, 0);
    head.scale.set(1.2, 0.8, 0.5);
    head.rotation.z = -0.3;
    g.add(head);
    const stem = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 5), toon(color));
    stem.position.set(0.21, 0.3, 0);
    g.add(stem);
    const flag = mesh(new THREE.SphereGeometry(0.16, 10, 8), toon(color));
    flag.scale.set(0.9, 0.55, 0.2);
    flag.position.set(0.32, 0.58, 0);
    flag.rotation.z = 0.6;
    g.add(flag);
    g.scale.setScalar(scale);
    return g;
  }

  private buildBugs() {
    for (const meta of GAMES) {
      const station = this.stations.get(meta.id)!;
      const sx = meta.station[0];
      const sz = meta.station[2];
      const inward = new THREE.Vector3(-sx, 0, -sz).normalize();
      const bug = createBug(meta.bug, 1.2, meta.bug === 'firefly');
      bug.group.position.set(sx + inward.x * 1.5, 0.22, sz + inward.z * 1.5 + 0.55);
      bug.group.rotation.y = Math.atan2(this.camera.position.x - bug.group.position.x, this.camera.position.z - bug.group.position.z);
      this.scene.add(bug.group);
      station.bug = bug;

      const plate = new THREE.Group();
      const disc = mesh(new THREE.CylinderGeometry(0.58, 0.66, 0.13, 20), toon(0xfff2d8));
      plate.add(disc);
      const rim = mesh(new THREE.TorusGeometry(0.6, 0.03, 6, 24), toon(meta.color));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.07;
      plate.add(rim);
      plate.position.copy(bug.group.position).add(new THREE.Vector3(0, 0.06, 0));
      this.scene.add(plate);
      station.bugPlate = plate;

      const bugHit = new THREE.Mesh(
        new THREE.SphereGeometry(0.72, 10, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      bugHit.position.copy(bug.group.position).add(new THREE.Vector3(0, 1.0, 0));
      bugHit.userData = { kind: 'bug', id: meta.id };
      this.scene.add(bugHit);
      this.interactive.push(bugHit);
      station.bugHit = bugHit;
    }

    this.updaters.push((t, dt) => {
      let i = 0;
      for (const station of this.stations.values()) {
        station.bug.update(t, dt);
        station.bug.group.position.y = 0.22 + Math.sin(t * 1.4 + i * 1.1) * 0.015;
        station.bugPlate.position.x = station.bug.group.position.x;
        station.bugPlate.position.z = station.bug.group.position.z;
        station.bugHit.position.x = station.bug.group.position.x;
        station.bugHit.position.z = station.bug.group.position.z;
        i++;
      }
    });

    this.bugCheerTimer = 0;
  }

  private bugCheerTimer = 0;
  private updaters: ((t: number, dt: number) => void)[] = [];

  private buildBubbles() {
    const positions: [number, number, number, number][] = [
      [-4.2, 3.2, 7.8, 0.36],
      [3.4, 4.4, 8.4, 0.27],
      [0.9, 5.6, 6.8, 0.22],
      [-6.6, 5.1, 5.2, 0.3],
      [6.8, 3.0, 6.2, 0.25],
      [-2.2, 2.6, 9.1, 0.2],
      [5.0, 6.0, 3.1, 0.34],
    ];
    positions.forEach(([x, y, z, r], i) => {
      const group = new THREE.Group();
      group.position.set(x, y, z);
      const bubbleMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color(i % 2 ? 0xbfe9ff : 0xffc7e5) } },
        vertexShader: `
          varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){
            vec4 mv = modelViewMatrix * vec4(position,1.0);
            vN = normalize(normalMatrix * normal);
            vV = normalize(-mv.xyz);
            vP = position;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform vec3 uColor;
          varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){
            float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
            float band = 0.5 + 0.5 * sin(vP.y * 22.0 + vP.x * 9.0);
            vec3 col = mix(uColor, vec3(1.0), fres * 0.8) * (0.8 + band * 0.2);
            gl_FragColor = vec4(col, 0.12 + fres * 0.55);
          }`,
      });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), bubbleMat);
      group.add(ball);
      const shine = mesh(new THREE.SphereGeometry(r * 0.18, 8, 6), toon(0xffffff, { transparent: true, opacity: 0.65 }));
      shine.position.set(-r * 0.3, r * 0.35, r * 0.65);
      group.add(shine);
      this.scene.add(group);
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(r * 1.3, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.userData = { kind: 'bubble', index: i };
      group.add(hit);
      this.interactive.push(hit);
      this.bubbles.push({
        group,
        mesh: ball,
        hit,
        base: new THREE.Vector3(x, y, z),
        phase: Math.random() * 7,
        speed: 0.7 + Math.random() * 0.6,
        alive: true,
        respawn: 0,
      });
    });

    this.updaters.push((t, dt) => {
      for (const b of this.bubbles) {
        if (!b.alive) {
          b.respawn -= dt;
          if (b.respawn <= 0) {
            b.alive = true;
            b.group.visible = true;
            b.group.scale.setScalar(0.01);
            b.base.set(rand(-6.5, 6.5), rand(2.4, 6.2), rand(5, 9));
            this.tweens.add(0.6, (v) => b.group.scale.setScalar(v), { ease: easeOutBack });
          }
          continue;
        }
        b.group.position.y = b.base.y + Math.sin(t * b.speed + b.phase) * 0.32;
        b.group.position.x = b.base.x + Math.sin(t * 0.31 + b.phase) * 0.25;
        b.group.rotation.y = t * 0.1 + b.phase;
      }
    });
  }

  private buildAmbient() {
    this.motes = createMotes(150, 0xffefb4, 0.34, 31, 11, 0.6);
    this.motes.position.y = 0.4;
    this.scene.add(this.motes);

    this.fireflies = new THREE.Group();
    this.scene.add(this.fireflies);
    for (let i = 0; i < 24; i++) {
      const float = glowSprite(i % 3 === 0 ? 0xfff08a : 0xd6ff82, 0.6 + Math.random() * 0.7, 0.85);
      const a = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 10;
      const base = new THREE.Vector3(Math.cos(a) * r, 0.8 + Math.random() * 5, Math.sin(a) * r - 1);
      float.position.copy(base);
      float.userData = { base, phase: Math.random() * 8, speed: 0.4 + Math.random() * 0.7 };
      this.fireflies.add(float);
    }
    this.updaters.push((t) => {
      for (const f of this.fireflies.children) {
        const d = f.userData as { base: THREE.Vector3; phase: number; speed: number };
        f.position.set(
          d.base.x + Math.sin(t * d.speed + d.phase) * 0.9,
          d.base.y + Math.sin(t * d.speed * 1.4 + d.phase) * 0.6,
          d.base.z + Math.cos(t * d.speed * 0.8 + d.phase) * 0.9,
        );
      }
      const stars = this.sky.stars as THREE.Points & { __update?: (t: number) => void };
      stars.__update?.(t);
      (this.motes.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
      for (const f of this.islandFloat) {
        f.obj.position.y = f.base + Math.sin(t * 0.22 + f.phase) * 0.5;
        f.obj.rotation.y += 0.0006;
      }
    });
  }

  private buildPetals() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(1, 'rgba(255,170,205,0.9)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(32, 32, 13, 25, 0.6, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.7, depthWrite: false });
      const s = new THREE.Sprite(mat);
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 11;
      s.position.set(Math.cos(a) * r, 2 + Math.random() * 8, Math.sin(a) * r);
      s.scale.setScalar(0.22 + Math.random() * 0.22);
      this.scene.add(s);
      this.petals.push(s);
      this.petalData.push({
        speed: 0.15 + Math.random() * 0.3,
        phase: Math.random() * 10,
        radius: r,
        angle: a,
        y: s.position.y,
      });
    }
    this.updaters.push((t) => {
      this.petals.forEach((p, i) => {
        const d = this.petalData[i];
        const angle = d.angle + t * 0.02 * d.speed;
        p.position.x = Math.cos(angle) * d.radius + Math.sin(t * 0.5 + d.phase) * 0.5;
        p.position.z = Math.sin(angle) * d.radius;
        p.position.y = ((d.y - t * d.speed * 0.8 + 15) % 12) + 0.8;
        const mat = p.material as THREE.SpriteMaterial;
        mat.rotation = Math.sin(t * 0.5 + d.phase) * 1.4;
      });
    });
  }

  private buildLabels() {
    this.labelsBuilt = true;
  }

  // ------------------------------------------------------------------
  // Interaction
  // ------------------------------------------------------------------

  private bindEvents() {
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave);
  }

  private updatePointer(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerTarget.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.leaving || this.ui.root.dataset.mode !== 'hub') return;
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointerTarget, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactive, false);
    if (!hits.length) return;
    const kind = hits[0].object.userData.kind as string;
    if (kind === 'station') {
      this.selectStation(hits[0].object.userData.id as GameId);
    } else if (kind === 'bug') {
      const id = hits[0].object.userData.id as GameId;
      const station = this.stations.get(id);
      if (!station) return;
      const lines = BUG_LINES[station.meta.bug];
      const lineIdx = Math.floor(Math.random() * lines.length);
      const line = lines[lineIdx];
      const hint = this.toastCooldown <= 0 ? `${line}\n${GAME_HINTS[id]}` : line;
      this.ui.say(`${station.meta.character} · ${station.meta.title}`, hint, station.meta.bug, station.meta.color);
      audio.voice(station.meta.bug);
      audio.narrate(`bug_${station.meta.bug}_${lineIdx}`).catch(() => undefined);
      station.bug.cheer();
      this.sparkles.spawn(station.bug.group.position.clone().add(new THREE.Vector3(0, 1.2, 0)), station.meta.color, 18, { speed: 1.8 });
      this.toastCooldown = 8;
    } else if (kind === 'carousel') {
      this.carouselBoost = Math.min(7, this.carouselBoost + 4.5);
      audio.sfx('giggle');
      audio.sfx('sparkle');
      this.sparkles.spawn(new THREE.Vector3(0, 3, -1.2), 0xffc6e4, 36, { speed: 3, spread: 2 });
      for (let i = 0; i < 5; i++) {
        this.tweens.add(0.7, (v) => {
          this.carouselSpeed = 0.3 + 4.5 * (1 - v);
        });
      }
      this.ui.toast('转呀转，梦幻木马飞起来啦！', 'sparkle');
    } else if (kind === 'bubble') {
      this.popBubble(hits[0].object.userData.index as number);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.ui.root.dataset.mode !== 'hub') return;
    this.updatePointer(e);
    this.pointer.x = this.pointerTarget.x;
    this.pointer.y = this.pointerTarget.y;
    if (this.leaving) return;
    this.raycaster.setFromCamera(this.pointerTarget, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactive, false);
    let hover: Station | null = null;
    let cursor = '';
    if (hits.length) {
      const kind = hits[0].object.userData.kind as string;
      if (kind === 'station') hover = this.stations.get(hits[0].object.userData.id as GameId) ?? null;
      cursor = 'pointer';
    }
    this.renderer.domElement.style.cursor = cursor;
    this.stations.forEach((s) => (s.hoverTarget = s === hover ? 1 : 0));
    this.hovered = hover;
    if (this.ui.labelsEl.childElementCount) {
      this.stations.forEach((s) => s.label.classList.toggle('hot', s === hover));
    }
  };

  private onPointerLeave = () => {
    this.pointer.set(0, 0);
    this.pointerTarget.set(0, 0);
    this.renderer.domElement.style.cursor = '';
    this.stations.forEach((s) => (s.hoverTarget = 0));
    this.hovered = null;
  };

  private selectStation(id: GameId) {
    if (this.leaving) return;
    const station = this.stations.get(id);
    if (!station) return;
    this.leaving = true;
    audio.sfx('magic');
    station.bug.cheer();
    station.orb.getWorldPosition(new THREE.Vector3());
    const world = new THREE.Vector3();
    station.orb.getWorldPosition(world);
    this.sparkles.spawn(world, station.meta.color, 50, { speed: 3.6, spread: 0.8 });
    this.ui.flash(station.meta.soft);
    this.stations.forEach((s) => (s.hoverTarget = 0));
    this.onSelectGame(id);
  }

  private popBubble(index: number) {
    const b = this.bubbles[index];
    if (!b || !b.alive) return;
    b.alive = false;
    b.group.visible = false;
    b.respawn = 2 + Math.random() * 2;
    const p = new THREE.Vector3();
    b.group.getWorldPosition(p);
    this.sparkles.spawn(p, 0xbdeeff, 22, { speed: 2, gravity: 0.2, size: 0.28, life: 0.8 });
    audio.sfx('pop');
  }

  // ------------------------------------------------------------------
  // Loop & lifecycle
  // ------------------------------------------------------------------

  update(dt: number, t: number) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    const time = this.t;
    this.tweens.update(dt);
    this.toastCooldown = Math.max(0, this.toastCooldown - dt);

    // camera: smooth parallax and gentle breathing
    this.pointer.x = lerp(this.pointer.x, this.pointerTarget.x, 1 - Math.exp(-dt * 3));
    this.pointer.y = lerp(this.pointer.y, this.pointerTarget.y, 1 - Math.exp(-dt * 3));
    const fit = this.fitFactor();
    const sway = Math.sin(time * 0.11) * 0.18;
    const desired = this.desiredCam.copy(this.cameraBase);
    desired.x += this.pointer.x * lerp(0.65, 0.2, fit) + sway;
    desired.y -= this.pointer.y * lerp(0.3, 0.12, fit);
    dampVec(this.camera.position, desired, 2.4, dt);
    const look = this.desiredLook.copy(this.cameraLookBase);
    look.x += this.pointer.x * 0.12;
    look.y += this.pointer.y * 0.06;
    this.cameraLook.lerp(look, 1 - Math.exp(-dt * 2.5));
    this.camera.lookAt(this.cameraLook);

    // day / night
    if (Math.abs(this.nightK - this.nightTarget) > 0.001) {
      this.nightK = damp(this.nightK, this.nightTarget, 2.2, dt);
      this.applyNight();
    }

    // stations
    for (const [id, st] of this.stations) {
      st.hoverK = damp(st.hoverK, st.hoverTarget, 10, dt);
      const bob = Math.sin(time * 1.35 + st.phase) * 0.11;
      st.orb.position.y = st.baseY + bob;
      st.orb.scale.setScalar(1 + st.hoverK * 0.12);
      st.ringA.rotation.z += dt * 0.35;
      st.ringA.rotation.y += dt * 0.4;
      st.ringB.rotation.x += dt * 0.28;
      st.ringB.rotation.y -= dt * 0.36;
      st.orbInner.rotation.y += dt * (0.5 + st.hoverK * 0.9);
      st.orbInner.position.y = Math.sin(time * 1.1 + st.phase) * 0.06;
      st.orb.traverse((o) => {
        if ((o as THREE.Sprite).isSprite && o !== st.orb) {
          (o as THREE.Sprite).material.opacity = 0.2 + st.hoverK * 0.2;
        }
      });
      st.label.style.left = '';
      // project label (kept inside the viewport and slightly lifted on portrait tablets)
      st.orb.getWorldPosition(st.anchor);
      const anchor = st.anchor;
      const lift = this.fit > 0.25 ? LABEL_LIFT[id] : 0;
      anchor.y += 1.5 + lift;
      anchor.project(this.camera);
      const w = this.stage.width;
      const h = this.stage.height;
      const halfW = Math.max(56, (st.labelWidth || 140) / 2);
      const rawX = (anchor.x * 0.5 + 0.5) * w;
      const rawY = (-anchor.y * 0.5 + 0.5) * h;
      const x = clamp(rawX, halfW + 8, w - halfW - 8);
      const y = clamp(rawY, Math.min(124, h * 0.2), h - 140);
      const on = anchor.z < 1;
      st.label.style.left = `${x}px`;
      st.label.style.top = `${y}px`;
      st.label.style.display = on ? 'flex' : 'none';
    }

    // bug idle + occasional cheer
    this.bugCheerTimer += dt;
    if (this.bugCheerTimer > 5.5) {
      this.bugCheerTimer = -rand(1, 5);
      const bugList = Array.from(this.stations.values());
      pick(bugList).bug.cheer();
    }

    this.updaters.forEach((fn) => fn(time, dt));
    this.sparkles.update(dt);

    // petals / fireflies opacity
    const fireflyOpacity = this.nightK;
    this.fireflies.children.forEach((f, i) => {
      const mat = (f as THREE.Sprite).material as THREE.SpriteMaterial;
      mat.opacity = (0.45 + 0.55 * Math.sin(time * 1.6 + i)) * fireflyOpacity;
      (f as THREE.Sprite).visible = this.nightK > 0.03;
    });
    (this.motes.material as THREE.ShaderMaterial).uniforms.uOpacity.value = lerp(0.55, 0.22, this.nightK);
    this.petals.forEach((p) => {
      (p.material as THREE.SpriteMaterial).opacity = lerp(0.62, 0.3, this.nightK);
    });
  }

  render() {
    this.composer.render();
  }

  private fitFactor() {
    const a = this.stage.width / this.stage.height;
    return clamp((1.35 - a) / 0.9, 0, 1);
  }

  private applyNight() {
    const k = this.nightK;
    this.sky.setNight(k);
    this.scene.fog!.color.copy(this.fogDay).lerp(this.fogNight, k);
    this.hemi.intensity = lerp(0.92, 0.34, k);
    this.hemi.color.copy(new THREE.Color(0xfff3e6)).lerp(new THREE.Color(0x9fb3ff), k);
    this.hemi.groundColor.copy(new THREE.Color(0x94cfa8)).lerp(new THREE.Color(0x3d3f69), k);
    this.sun.intensity = lerp(1.8, 0.5, k);
    this.sun.color.copy(new THREE.Color(0xfff1cf)).lerp(new THREE.Color(0xa9c4ff), k);
    this.fill.intensity = lerp(0.22, 0.2, k);
    this.fill.color.copy(new THREE.Color(0xa8d8ff)).lerp(new THREE.Color(0x7f8cff), k);
    this.rim.intensity = lerp(0.22, 0.16, k);
    this.bloom.strength = lerp(0.42, 0.72, k);
    this.renderer.toneMappingExposure = lerp(0.98, 0.86, k);
  }

  setNight(on: boolean, instant = false) {
    this.nightTarget = on ? 1 : 0;
    if (instant) {
      this.nightK = this.nightTarget;
      this.applyNight();
    } else {
      audio.sfx('magic');
    }
    this.save.setNight(on);
  }

  onShow() {
    this.leaving = false;
    this.pointer.set(0, 0);
    this.pointerTarget.set(0, 0);
    this.hovered = null;
    this.stations.forEach((s) => {
      s.hoverTarget = 0;
      s.hoverK = 0;
    });
    this.renderer.domElement.style.cursor = '';
    this.ui.setStars(this.save.totalStars);
  }

  resize(w: number, h: number) {
    this.stage.resize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    const fit = clamp((1.35 - aspect) / 0.9, 0, 1);
    this.fit = fit;
    this.camera.fov = lerp(42, 53, fit);
    this.camera.updateProjectionMatrix();

    this.cameraBase.set(lerp(0, 0, fit), lerp(8.4, 10.8, fit), lerp(16.4, 20.5, fit));
    this.cameraLookBase.set(0, lerp(2.0, 2.35, fit), lerp(-0.8, 0.1, fit));
    this.cameraLook.copy(this.cameraLookBase);

    this.xScale = lerp(1, 0.43, fit);
    for (const g of GAMES) {
      const station = this.stations.get(g.id);
      if (station) {
        station.group.position.x = g.station[0] * this.xScale;
        station.group.position.z = g.station[2] * (1 - fit * 0.08);
      }
    }
    // move bugs to stay near scaled stations
    for (const meta of GAMES) {
      const st = this.stations.get(meta.id);
      if (!st) continue;
      const sx = meta.station[0] * this.xScale;
      const sz = meta.station[2] * (1 - fit * 0.08);
      const inward = new THREE.Vector3(-sx, 0, -sz).normalize();
      const bx = sx + inward.x * 1.5;
      const bz = sz + inward.z * 1.5 + 0.55;
      st.bug.group.position.x = bx;
      st.bug.group.position.z = bz;
      st.bugPlate.position.x = bx;
      st.bugPlate.position.z = bz;
      st.bugHit.position.x = bx;
      st.bugHit.position.z = bz;
      st.bug.group.rotation.y = Math.atan2(this.cameraBase.x - bx, this.cameraBase.z - bz);
    }

    resizeComposer(this.composer, this.bloom, this.stage, w, h);
    this.sparkles.setScale(this.stage.dpr);
    this.stations.forEach((st) => {
      st.labelWidth = st.label.offsetWidth || 140;
    });
  }

  dispose() {
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.onPointerLeave);
    this.ui.labelsEl.innerHTML = '';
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
