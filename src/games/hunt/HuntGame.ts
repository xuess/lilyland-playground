import * as THREE from 'three';
import type { Game } from '../../core/stage';
import type { GameContext } from '../types';
import { createComposer, createMotes, glowSprite, mesh, resizeComposer, SparkleBurst, starSprite, toon } from '../../core/threekit';
import {
  PALETTE,
  createFlower,
  createGrassTuft,
  createLantern,
  createLilyPad,
  createMushroom,
  createPond,
  createSky,
  createSteppingStone,
  createTree,
  type SkyHandle,
} from '../../core/garden';
import { createBug, type BugCharacter } from '../../core/bugs';
import { audio } from '../../core/audio';
import { clamp, damp, easeInOutCubic, lerp } from '../../core/utils';
import { icon } from '../../ui/icons';

const HIDEOUTS: { angle: number; r: number; y: number; decor: 'flower' | 'tree' | 'pond' | 'vine' | 'mushroom' | 'bush' | 'lantern' }[] = [
  { angle: 0.06, r: 6.5, y: 2.55, decor: 'flower' },
  { angle: 0.96, r: 7.8, y: 3.65, decor: 'tree' },
  { angle: 1.72, r: 6.3, y: 1.7, decor: 'pond' },
  { angle: 2.56, r: 6.1, y: 4.15, decor: 'vine' },
  { angle: 3.44, r: 7.2, y: 2.25, decor: 'mushroom' },
  { angle: 4.34, r: 7.6, y: 3.0, decor: 'bush' },
  { angle: 5.25, r: 6.2, y: 2.3, decor: 'lantern' },
];
const TREASURES = ['露珠宝石', '蜂蜜糖', '星星纽扣', '月光铃铛', '迷你蘑菇', '彩虹羽毛', '梦境钥匙'];
const CATCH_FREQ = [659.25, 739.99, 830.61, 880.0, 987.77, 1108.73, 1318.51];

interface Hideout {
  base: THREE.Vector3;
  angle: number;
}

interface Firefly {
  group: THREE.Group;
  halo: THREE.Sprite;
  halo2: THREE.Sprite;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  hit: THREE.Mesh;
  resolved: boolean;
  phase: number;
  base: THREE.Vector3;
  index: number;
}

interface Wisp {
  sprite: THREE.Sprite;
  from: THREE.Vector3;
  ctrl: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
}

export class HuntGame implements Game {
  private ctx: GameContext;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: ReturnType<typeof createComposer>['composer'];
  private bloom: ReturnType<typeof createComposer>['bloom'];
  private sky: SkyHandle;
  private sparkles = new SparkleBurst(800);
  private guide: BugCharacter;
  private fireflies: Firefly[] = [];
  private hits: THREE.Mesh[] = [];
  private hideouts: Hideout[] = [];
  private windows: { mat: THREE.MeshBasicMaterial; glow: THREE.Sprite; frame: THREE.Mesh }[] = [];
  private lanternGroup!: THREE.Group;
  private lanternLight!: THREE.PointLight;
  private lanternBeam!: THREE.Mesh;
  private lanternHalo!: THREE.Sprite;
  private topsprite!: THREE.Sprite;
  private pondLight!: THREE.PointLight;
  private motes!: THREE.Points;
  private moonly!: THREE.Mesh;
  private beacon!: THREE.Mesh;
  private beaconStar!: THREE.Sprite;
  private beaconBaseY = 0;
  private updaters: ((t: number, dt: number) => void)[] = [];
  private ambientWisps: { s: THREE.Sprite; base: THREE.Vector3; phase: number; radius: number }[] = [];

  private t = 0;
  private started = false;
  private completed = false;
  private finished = false;
  private completeT = 0;
  private caught = 0;
  private hintsUsed = 0;
  private fit = 0;

  private yaw = 0.18;
  private targetYaw = 0.18;
  private camRadius = 12.8;
  private camHeight = 4.8;
  private camLookY = 2.5;
  private activePointer: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private downX = 0;
  private downY = 0;
  private downTime = 0;
  private moved = 0;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  private guideState: 'idle' | 'to' | 'stay' | 'back' = 'idle';
  private guideT = 0;
  private guideFrom = new THREE.Vector3();
  private guideTo = new THREE.Vector3();
  private guideHome = new THREE.Vector3();
  private hintTimer = 0;
  private hintIndex = -1;

  private hudEl!: HTMLElement;
  private hintBtn!: HTMLButtonElement;
  private dotsEl!: HTMLElement;
  private tipEl!: HTMLElement;
  private wispPool: Wisp[] = [];

  private keyHandler!: (e: KeyboardEvent) => void;

  constructor(ctx: GameContext) {
    this.ctx = ctx;
    const { stage } = ctx;
    this.renderer = stage.renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x1b1f4c, 24, 64);
    this.camera = new THREE.PerspectiveCamera(46, stage.width / stage.height, 0.1, 420);
    this.camera.position.set(2.3, 4.8, 12.6);

    this.sky = createSky(this.scene, {
      top: 0x0c1034,
      horizon: 0x41386f,
      bottom: 0x252755,
      sun: 0xfff1b8,
      sunDir: new THREE.Vector3(0.5, -0.2, -0.7),
      nightTop: 0x0b0f34,
      nightHorizon: 0x443a76,
    });
    this.sky.setNight(1);

    this.buildLights();
    this.buildGround();
    this.buildSkyDecor();
    this.buildLantern();
    this.buildGarden();
    this.buildFireflies();
    this.buildBeacon();

    this.guide = createBug('firefly', 0.58, true);
    this.guide.group.position.set(-3, 4, 6);
    this.scene.add(this.guide.group);

    this.motes = createMotes(150, 0xd9ff90, 0.3, 22, 7, 0.6);
    this.motes.position.y = 0.6;
    this.scene.add(this.motes);

    this.scene.add(this.sparkles.points);
    this.sparkles.setScale(stage.dpr);

    const { composer, bloom } = createComposer(this.renderer, this.scene, this.camera, {
      strength: 0.72,
      radius: 0.62,
      threshold: 1.0,
      vignette: 0.26,
      saturation: 1.08,
    });
    this.composer = composer;
    this.bloom = bloom;

    this.buildHud();
    this.bindEvents();
    this.resize(stage.width, stage.height);
    this.updateStat();
  }

  // ------------------------------------------------------------------
  // Scene building
  // ------------------------------------------------------------------

  private buildLights() {
    const hemi = new THREE.HemisphereLight(0x9fb9ff, 0x25304e, 0.74);
    this.scene.add(hemi);
    const moon = new THREE.DirectionalLight(0xbdd4ff, 1.25);
    moon.position.set(-8, 15, 7);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.left = -14;
    moon.shadow.camera.right = 14;
    moon.shadow.camera.top = 14;
    moon.shadow.camera.bottom = -14;
    moon.shadow.camera.near = 0.5;
    moon.shadow.camera.far = 46;
    moon.shadow.bias = -0.0005;
    this.scene.add(moon);
    const fill = new THREE.DirectionalLight(0x9a86ff, 0.32);
    fill.position.set(8, 5, -9);
    this.scene.add(fill);
  }

  private buildGround() {
    const island = new THREE.Group();
    this.scene.add(island);

    const shape = new THREE.Shape();
    for (let i = 0; i <= 100; i++) {
      const a = (i / 100) * Math.PI * 2;
      const r = 10.4 + Math.sin(a * 8) * 0.2;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    const top = new THREE.Mesh(new THREE.ShapeGeometry(shape), toon(0x2f6e7a));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.1;
    top.receiveShadow = true;
    island.add(top);

    const side = mesh(new THREE.CylinderGeometry(10.3, 9.9, 0.5, 80), toon(0x275c6b));
    side.position.y = -0.15;
    island.add(side);
    const soil = mesh(new THREE.CylinderGeometry(9.9, 5.6, 3.4, 48), toon(0x3f4270));
    soil.position.y = -2.1;
    island.add(soil);
    const tip = mesh(new THREE.ConeGeometry(5.6, 3.8, 24), toon(0x2e345f));
    tip.rotation.x = Math.PI;
    tip.position.y = -5.7;
    island.add(tip);

    // grass fringe
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      const tuft = createGrassTuft(i % 2 ? 0x3c8a86 : 0x2f777f, 0.32 + Math.random() * 0.3, 3);
      tuft.position.set(Math.cos(a) * 10.2, 0, Math.sin(a) * 10.2);
      tuft.rotation.y = Math.random() * 6;
      island.add(tuft);
    }

    // patches
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3.6 + Math.random() * 6;
      const patch = new THREE.Mesh(
        new THREE.CircleGeometry(0.8 + Math.random() * 1.4, 16),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0x3c8588 : 0x275f70, transparent: true, opacity: 0.55 }),
      );
      patch.rotation.x = -Math.PI / 2;
      patch.rotation.z = Math.random() * 6;
      patch.position.set(Math.cos(a) * r, 0.115, Math.sin(a) * r);
      patch.scale.y = 0.55 + Math.random() * 0.5;
      island.add(patch);
    }

    // central round stone plaza
    const plaza = mesh(new THREE.CylinderGeometry(3.4, 3.55, 0.12, 48), toon(0x7c7cad));
    plaza.position.y = 0.12;
    plaza.receiveShadow = true;
    island.add(plaza);
    const plazaRing = mesh(new THREE.TorusGeometry(3.42, 0.06, 6, 64), toon(0xa7a4d6, { emissive: 0x8a86d0, emissiveIntensity: 0.2 }));
    plazaRing.rotation.x = Math.PI / 2;
    plazaRing.position.y = 0.19;
    island.add(plazaRing);
    for (let i = 0; i < 7; i++) {
      const a = (i + 0.5) / 7 * Math.PI * 2;
      const tile = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 10), toon(0x9b99c9));
      tile.position.set(Math.sin(a) * 2.2, 0.2, Math.cos(a) * 2.2);
      island.add(tile);
    }
  }

  private buildSkyDecor() {
    // 3D moon
    const moon = new THREE.Mesh(new THREE.SphereGeometry(2.4, 28, 20), new THREE.MeshBasicMaterial({ color: 0xfff3c0 }));
    moon.position.set(-22, 21, -34);
    this.scene.add(moon);
    this.moonly = moon;
    const mglow = glowSprite(0xffe9ad, 16, 0.55);
    mglow.position.copy(moon.position);
    this.scene.add(mglow);
    // craters as faint discs on the moon (facing center)
    for (const [dx, dy, r] of [
      [-0.6, 0.5, 0.55],
      [0.5, -0.4, 0.4],
      [0.4, 0.7, 0.28],
    ] as [number, number, number][]) {
      const crater = new THREE.Mesh(
        new THREE.CircleGeometry(r, 16),
        new THREE.MeshBasicMaterial({ color: 0xf2d993, transparent: true, opacity: 0.65 }),
      );
      crater.position.set(moon.position.x + dx, moon.position.y + dy, moon.position.z + 2.42);
      this.scene.add(crater);
    }

    // far silhouette pines (well outside the camera orbit)
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + Math.random() * 0.12;
      const r = 25 + Math.random() * 9;
      const h = 8 + Math.random() * 6;
      const pine = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.8, 6), new THREE.MeshBasicMaterial({ color: 0x1a2048 }));
      trunk.position.y = 0.9;
      pine.add(trunk);
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(2.7 - k * 0.62, h * 0.5, 7),
          new THREE.MeshBasicMaterial({ color: k % 2 ? 0x1d2756 : 0x192149 }),
        );
        cone.position.y = 1.7 + k * h * 0.27;
        pine.add(cone);
      }
      pine.position.set(Math.sin(a) * r, -1.4, Math.cos(a) * r);
      pine.rotation.y = Math.random() * 6;
      this.scene.add(pine);
    }

    // small hanging lantern strings between two distant posts
    for (const [a, r] of [
      [0.5, 10.8],
      [2.2, 10.8],
      [3.9, 10.8],
      [5.6, 10.8],
    ] as [number, number][]) {
      const post = mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.0, 6), toon(0x564a7c));
      post.position.set(Math.sin(a) * r, 1.5, Math.cos(a) * r);
      this.scene.add(post);
      const l = createLantern(0.6, 0xffd58e);
      l.position.set(Math.sin(a) * r + 0.4, 2.7, Math.cos(a) * r);
      this.scene.add(l);
      const gl = glowSprite(0xffcf80, 1.8, 0.35);
      gl.position.copy(l.position);
      gl.position.y += 0.2;
      this.scene.add(gl);
    }
  }

  private buildLantern() {
    const g = new THREE.Group();
    g.position.set(0, 0.16, 0);
    this.scene.add(g);
    this.lanternGroup = g;

    // pedestal
    const p1 = mesh(new THREE.CylinderGeometry(2.25, 2.5, 0.55, 32), toon(0x77749f));
    p1.position.y = 0.275;
    g.add(p1);
    const p2 = mesh(new THREE.CylinderGeometry(1.82, 2.0, 0.34, 32), toon(0x8e8ab8));
    p2.position.y = 0.7;
    g.add(p2);
    const pRing = mesh(new THREE.TorusGeometry(2.3, 0.08, 8, 56), toon(0xffd27a, { emissive: 0xffc15a, emissiveIntensity: 0.35 }));
    pRing.rotation.x = Math.PI / 2;
    pRing.position.y = 0.56;
    g.add(pRing);

    // body (7 sided)
    const body = mesh(new THREE.CylinderGeometry(1.18, 1.3, 2.35, 7, 1), toon(0x493d78, { emissive: 0x2e2458, emissiveIntensity: 0.5 }));
    body.position.y = 2.28;
    g.add(body);
    // top and bottom gold rings
    for (const [y, r] of [
      [1.1, 1.38],
      [3.45, 1.28],
    ]) {
      const ring = mesh(new THREE.TorusGeometry(r, 0.08, 8, 40), toon(0xffcf7a, { emissive: 0xffb74d, emissiveIntensity: 0.45 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      g.add(ring);
    }
    // corner ribs
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const rib = mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 5), toon(0xffcf7a, { emissive: 0xffb74d, emissiveIntensity: 0.3 }));
      rib.position.set(Math.sin(a) * 1.29, 2.28, Math.cos(a) * 1.29);
      g.add(rib);
    }

    // windows on faces
    for (let i = 0; i < 7; i++) {
      const a = ((i + 0.5) / 7) * Math.PI * 2;
      const wg = new THREE.Group();
      wg.position.set(Math.sin(a) * 1.11, 2.25, Math.cos(a) * 1.11);
      wg.rotation.y = a;
      const mat = new THREE.MeshBasicMaterial({ color: 0x2a2e5e });
      const pane = new THREE.Mesh(new THREE.CircleGeometry(0.31, 22), mat);
      pane.scale.y = 1.25;
      pane.position.z = 0.01;
      wg.add(pane);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 6, 22), toon(0xffd486, { emissive: 0xffb84e, emissiveIntensity: 0.25 }));
      frame.scale.y = 1.25;
      frame.position.z = 0.02;
      wg.add(frame);
      const bars = mesh(new THREE.BoxGeometry(0.025, 0.72, 0.03), toon(0xffd486));
      bars.position.z = 0.035;
      wg.add(bars);
      const glow = glowSprite(0xffdf8a, 2.2, 0);
      glow.position.set(0, 0, 0.35);
      wg.add(glow);
      g.add(wg);
      this.windows.push({ mat, glow, frame });
    }

    // roof
    const roof = mesh(new THREE.ConeGeometry(2.3, 1.2, 7), toon(0xe0729f, { emissive: 0x8a3566, emissiveIntensity: 0.25 }));
    roof.position.y = 4.32;
    roof.rotation.y = Math.PI / 7;
    g.add(roof);
    const roofRing = mesh(new THREE.TorusGeometry(2.16, 0.07, 8, 42), toon(0xffd27a, { emissive: 0xffb74d, emissiveIntensity: 0.4 }));
    roofRing.rotation.x = Math.PI / 2;
    roofRing.position.y = 3.77;
    g.add(roofRing);
    const spire = mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.6, 8), toon(0xffd27a));
    spire.position.y = 5.15;
    g.add(spire);
    const orb = mesh(new THREE.SphereGeometry(0.22, 16, 12), toon(0xffe4a0, { emissive: 0xffc75c, emissiveIntensity: 0.9 }));
    orb.position.y = 5.5;
    g.add(orb);
    this.topsprite = glowSprite(0xffdf96, 2.2, 0.45);
    this.topsprite.position.y = 5.5;
    g.add(this.topsprite);
    // hanging tassels
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.45;
      const cord = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 4), toon(0xffd27a));
      cord.position.set(Math.sin(a) * 2.12, 3.55, Math.cos(a) * 2.12);
      g.add(cord);
      const bead = mesh(new THREE.SphereGeometry(0.09, 10, 8), toon(i % 2 ? 0xff9ec7 : 0xffd166, { emissive: i % 2 ? 0xff6aa8 : 0xffb84e, emissiveIntensity: 0.5 }));
      bead.position.set(Math.sin(a) * 2.12, 3.28, Math.cos(a) * 2.12);
      g.add(bead);
    }

    this.lanternHalo = glowSprite(0xffd48a, 6.5, 0.12);
    this.lanternHalo.position.set(0, 3.0, 0);
    g.add(this.lanternHalo);

    this.lanternLight = new THREE.PointLight(0xffce7c, 2.2, 30, 2);
    this.lanternLight.position.set(0, 3.2, 1.2);
    this.scene.add(this.lanternLight);

    // sky beam (shown on completion)
    const bc = document.createElement('canvas');
    bc.width = 32;
    bc.height = 256;
    const bctx = bc.getContext('2d')!;
    const bg = bctx.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0, 'rgba(255,255,255,0)');
    bg.addColorStop(0.7, 'rgba(255,240,190,0.55)');
    bg.addColorStop(1, 'rgba(255,240,190,0.95)');
    bctx.fillStyle = bg;
    bctx.fillRect(0, 0, 32, 256);
    const beamTex = new THREE.CanvasTexture(bc);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 2.3, 16, 24, 1, true),
      new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0xffe7a8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beam.position.set(0, 11.8, 0);
    beam.visible = false;
    this.scene.add(beam);
    this.lanternBeam = beam;
  }

  private buildGarden() {
    const polar = (a: number, r: number) => new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r);

    // hideout decor & pole markers
    HIDEOUTS.forEach((h, i) => {
      const p = polar(h.angle, h.r);
      const fireflyBase = new THREE.Vector3(p.x * 0.96, h.y, p.z * 0.96);
      this.hideouts.push({ base: fireflyBase, angle: h.angle });

      // stepping stones from plaza to hideout
      const dir = p.clone().normalize();
      for (let s = 0; s < 3; s++) {
        const at = 3.3 + s * ((h.r - 3.4) / 3.3);
        const st = createSteppingStone(0.44 - s * 0.04, 0x8f8dbb);
        st.position.set(dir.x * at + (s % 2 ? 0.35 : -0.3), 0.13, dir.z * at);
        this.scene.add(st);
      }

      switch (h.decor) {
        case 'flower': {
          const fl = createFlower({ color: 0xff7fc0, center: 0xffe08a, height: 2.35, size: 0.82, petalCount: 7, stemColor: 0x4fa896 });
          fl.position.set(p.x * 1.04, 0.05, p.z * 1.04);
          this.scene.add(fl);
          const fglow = glowSprite(0xffb2df, 2.6, 0.22);
          fglow.position.set(p.x * 1.04, 2.4, p.z * 1.04);
          this.scene.add(fglow);
          const leaf = mesh(new THREE.SphereGeometry(0.66, 16, 10), toon(0x4faf95));
          leaf.scale.set(0.55, 0.12, 1.2);
          leaf.position.set(p.x * 0.86, 0.3, p.z * 0.86);
          leaf.rotation.y = -h.angle;
          this.scene.add(leaf);
          break;
        }
        case 'tree': {
          const tr = createTree({ height: 3.8, foliage: 0x3d7f8d, scale: 1.22, lanterns: true });
          tr.position.set(p.x * 1.02, 0.05, p.z * 1.02);
          this.scene.add(tr);
          break;
        }
        case 'pond': {
          const pond = createPond(2.05);
          pond.position.set(p.x, 0.11, p.z);
          this.scene.add(pond);
          const pad1 = createLilyPad(0.62, 0x4ebba0, 0xffb6dc);
          pad1.position.set(p.x - 0.25, 0.16, p.z + 0.2);
          this.scene.add(pad1);
          const pad2 = createLilyPad(0.44, 0x57c5a8, null);
          pad2.position.set(p.x + 0.6, 0.16, p.z - 0.4);
          this.scene.add(pad2);
          const reeds = new THREE.Group();
          for (let k = 0; k < 4; k++) {
            const stalk = mesh(new THREE.CylinderGeometry(0.03, 0.045, 1.3 + k * 0.25, 5), toon(0x3d8f8f));
            stalk.position.set(p.x - 1.2 + k * 0.2, 0.7 + k * 0.1, p.z - 1.0 + k * 0.18);
            reeds.add(stalk);
            const cat = mesh(new THREE.CapsuleGeometry(0.09, 0.26, 3, 8), toon(0x7f5f86));
            cat.position.set(p.x - 1.2 + k * 0.2, 1.42 + k * 0.25, p.z - 1.0 + k * 0.18);
            reeds.add(cat);
          }
          this.scene.add(reeds);
          this.pondLight = new THREE.PointLight(0x68e4d8, 8, 10, 2);
          this.pondLight.position.set(p.x, 1.4, p.z);
          this.scene.add(this.pondLight);
          const pglow = glowSprite(0x7fe8ff, 3.8, 0.22);
          pglow.position.set(p.x, 1.0, p.z);
          this.scene.add(pglow);
          break;
        }
        case 'vine': {
          const tr = createTree({ height: 4.3, foliage: 0x346f8a, scale: 1.08, lanterns: false });
          tr.position.set(p.x * 1.04, 0.05, p.z * 1.04);
          this.scene.add(tr);
          // hanging vines
          for (let k = 0; k < 3; k++) {
            const vx = p.x + (k - 1) * 0.5;
            const curve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(vx, 4.4, p.z),
              new THREE.Vector3(vx + 0.12, 3.6, p.z + 0.15),
              new THREE.Vector3(vx - 0.08, 2.75, p.z + 0.2),
            ]);
            const vine = mesh(new THREE.TubeGeometry(curve, 10, 0.035, 5, false), toon(0x4f9e8d));
            this.scene.add(vine);
          }
          const ll = createLantern(0.7, 0xffd48e);
          ll.position.set(p.x + 0.75, 3.45, p.z + 0.2);
          this.scene.add(ll);
          break;
        }
        case 'mushroom': {
          const m1 = createMushroom(2.1, 0x8fb6ff);
          m1.position.set(p.x, 0.05, p.z);
          this.scene.add(m1);
          const m2 = createMushroom(1.15, 0xc5a3ff);
          m2.position.set(p.x + 1.1, 0.05, p.z - 0.3);
          this.scene.add(m2);
          const mglow = glowSprite(0xa8c8ff, 3.2, 0.3);
          mglow.position.set(p.x, 1.4, p.z);
          this.scene.add(mglow);
          break;
        }
        case 'bush': {
          const bush = new THREE.Group();
          for (const [dx, dy, dz, r, c] of [
            [0, 0.55, 0, 0.85, 0x2f6f7c],
            [0.7, 0.45, 0.2, 0.62, 0x3b8388],
            [-0.65, 0.42, -0.1, 0.58, 0x2a687a],
            [0.1, 1.05, -0.2, 0.55, 0x448f8a],
          ] as [number, number, number, number, number][]) {
            const b = mesh(new THREE.IcosahedronGeometry(r, 1), toon(c));
            b.position.set(p.x + dx, dy, p.z + dz);
            bush.add(b);
          }
          this.scene.add(bush);
          for (let k = 0; k < 5; k++) {
            const berry = mesh(new THREE.SphereGeometry(0.1, 8, 6), toon(0xffb0dc, { emissive: 0xff7cc0, emissiveIntensity: 0.9 }));
            berry.position.set(p.x + Math.cos(k * 1.6) * 0.7, 0.7 + Math.sin(k * 2.1) * 0.3, p.z + Math.sin(k * 1.6) * 0.5);
            this.scene.add(berry);
          }
          break;
        }
        case 'lantern': {
          const post = mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.9, 7), toon(0x5d5288));
          post.position.set(p.x * 1.06, 1.45, p.z * 1.06);
          this.scene.add(post);
          const arm = mesh(new THREE.BoxGeometry(0.75, 0.08, 0.08), toon(0x5d5288));
          arm.position.set(p.x * 1.06 - 0.28, 2.85, p.z * 1.06);
          this.scene.add(arm);
          const ll = createLantern(0.8, 0xffd48e);
          ll.position.set(p.x * 1.06 - 0.6, 2.5, p.z * 1.06);
          this.scene.add(ll);
          const lglow = glowSprite(0xffd48e, 2.2, 0.4);
          lglow.position.copy(ll.position);
          this.scene.add(lglow);
          break;
        }
      }
      void i;
    });

    // low flower & mushroom ring between hideouts (kept low so the view stays open)
    for (let i = 0; i < HIDEOUTS.length; i++) {
      const mid = (HIDEOUTS[i].angle + HIDEOUTS[(i + 1) % HIDEOUTS.length].angle) / 2;
      const angle = i === HIDEOUTS.length - 1 ? mid + Math.PI : mid;
      const p = polar(angle, 9.0);
      if (i % 2 === 0) {
        const fl = createFlower({
          color: [0x9f8cff, 0x7fb8ff, 0xff8ec8, 0xffa6c9][i % 4],
          center: 0xffe58a,
          height: 1.5 + (i % 3) * 0.35,
          size: 0.62,
          petalCount: 7,
        });
        fl.position.set(p.x, 0.05, p.z);
        this.scene.add(fl);
        const g = glowSprite(0xffe6a0, 1.5, 0.3);
        g.position.set(p.x, 1.9 + (i % 3) * 0.35, p.z);
        this.scene.add(g);
      } else {
        const bush = new THREE.Group();
        for (const [dx, dz, r, c] of [
          [0, 0, 0.7, 0x2f6f7c],
          [0.55, 0.2, 0.48, 0x3b8388],
          [-0.5, -0.1, 0.44, 0x2a687a],
        ] as [number, number, number, number][]) {
          const b = mesh(new THREE.IcosahedronGeometry(r, 1), toon(c));
          b.position.set(p.x + dx, r * 0.7, p.z + dz);
          b.scale.y = 0.8;
          bush.add(b);
        }
        this.scene.add(bush);
      }
      const mp = polar(angle + 0.28, 8.2);
      const mush = createMushroom(0.7 + (i % 3) * 0.22, i % 2 ? 0x9f8cff : 0x8fc8ff);
      mush.position.set(mp.x, 0.05, mp.z);
      this.scene.add(mush);
    }

    // scattered little flowers and glowing mushrooms
    const cols = [0x8fa8ff, 0xc28cff, 0xff8ec8, 0x7fe0d0, 0xffa6b8];
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3.9 + Math.random() * 5.6;
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      // keep paths mostly clear
      if (i % 3 === 0) {
        const fl = createFlower({
          color: cols[i % cols.length],
          height: 0.6 + Math.random() * 0.9,
          size: 0.28 + Math.random() * 0.15,
          petalCount: 6,
          center: 0xffe58a,
        });
        fl.position.set(x, 0.1, z);
        this.scene.add(fl);
      } else if (i % 3 === 1) {
        const m = createMushroom(0.35 + Math.random() * 0.4, cols[(i + 2) % cols.length]);
        m.position.set(x, 0.1, z);
        this.scene.add(m);
      } else {
        const g = glowSprite(cols[i % cols.length], 1.3, 0.45);
        g.position.set(x, 0.6 + Math.random() * 0.4, z);
        this.scene.add(g);
      }
    }

    // ambient drifting wisps (decorative, kept small)
    for (let i = 0; i < 10; i++) {
      const s = glowSprite(i % 2 ? 0xd6ff88 : 0xfff0a8, 0.34 + Math.random() * 0.26, 0.4);
      const a = Math.random() * Math.PI * 2;
      const r = 3.8 + Math.random() * 4.6;
      const base = new THREE.Vector3(Math.sin(a) * r, 1.2 + Math.random() * 3.2, Math.cos(a) * r);
      s.position.copy(base);
      this.scene.add(s);
      this.ambientWisps.push({ s, base, phase: Math.random() * 10, radius: 0.6 + Math.random() * 1.2 });
    }
  }

  private buildFireflies() {
    HIDEOUTS.forEach((_, i) => {
      const base = this.hideouts[i].base.clone();
      const group = new THREE.Group();
      group.position.copy(base);
      const halo = glowSprite(0xe2ff82, 2.4, 0.85);
      group.add(halo);
      const halo2 = glowSprite(0xfff6b8, 0.95, 0.95);
      group.add(halo2);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 9), new THREE.MeshBasicMaterial({ color: 0xf6ffc2 }));
      group.add(core);
      const wingMat = new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
      const wingGeo = new THREE.CircleGeometry(0.24, 12);
      const wingL = new THREE.Mesh(wingGeo, wingMat);
      wingL.position.set(-0.22, 0.14, 0);
      wingL.scale.set(1.15, 0.6, 1);
      group.add(wingL);
      const wingR = new THREE.Mesh(wingGeo, wingMat);
      wingR.position.set(0.22, 0.14, 0);
      wingR.scale.set(1.15, 0.6, 1);
      group.add(wingR);
      const star = starSprite(0xfff1b8, 0.6, 0.85);
      star.position.set(0.35, 0.45, 0.2);
      group.add(star);
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(1.2, 10, 8),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.userData.index = i;
      group.add(hit);
      this.scene.add(group);
      const f: Firefly = {
        group,
        halo,
        halo2,
        wingL,
        wingR,
        hit,
        resolved: false,
        phase: i * 1.7 + 0.4,
        base,
        index: i,
      };
      this.fireflies.push(f);
      this.hits.push(hit);
    });
    this.updaters.push((t) => {
      for (const f of this.fireflies) {
        if (f.resolved) continue;
        const ph = f.phase;
        const hinting = this.hintIndex === f.index && this.hintTimer > 0;
        const amp = hinting ? 0.18 : 0.36;
        f.group.position.set(
          f.base.x + Math.sin(t * 0.85 + ph) * amp,
          f.base.y + Math.sin(t * 1.3 + ph * 1.7) * 0.24,
          f.base.z + Math.cos(t * 0.72 + ph) * amp,
        );
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.6 + ph);
        const boost = hinting ? 1.7 + 0.3 * Math.sin(t * 9) : 1;
        f.halo.scale.setScalar((2.1 + pulse * 0.55) * boost);
        (f.halo.material as THREE.SpriteMaterial).opacity = (0.7 + pulse * 0.25) * (hinting ? 1 : 0.92);
        f.halo2.scale.setScalar(0.85 + pulse * 0.2);
        f.wingL.rotation.z = 0.4 + Math.sin(t * 26 + ph) * 0.55;
        f.wingR.rotation.z = -0.4 - Math.sin(t * 26 + ph) * 0.55;
        f.group.rotation.y = Math.sin(t * 0.4 + ph) * 0.3;
      }
    });
  }

  private buildBeacon() {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255, 240, 150, 0)');
    g.addColorStop(0.6, 'rgba(255, 240, 150, 0.45)');
    g.addColorStop(1, 'rgba(255, 250, 200, 0.9)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 128);
    const tex = new THREE.CanvasTexture(c);
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 1.15, 7, 18, 1, true),
      new THREE.MeshBasicMaterial({
        map: tex,
        color: 0xffefad,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beacon.visible = false;
    this.scene.add(beacon);
    this.beacon = beacon;
    this.beaconStar = starSprite(0xfff3b0, 1.6, 0.95);
    this.beaconStar.visible = false;
    this.scene.add(this.beaconStar);
  }

  // ------------------------------------------------------------------
  // HUD & input
  // ------------------------------------------------------------------

  private buildHud() {
    // night mood for ambient music
    audio.setMood('night');

    this.hudEl = document.createElement('div');
    this.hudEl.className = 'hunt-hud';
    this.hudEl.innerHTML = `
      <div class="hunt-dots">${HIDEOUTS.map(() => '<i></i>').join('')}</div>
      <div class="hunt-bottom">
        <button class="hunt-arrow left" type="button" aria-label="向左看一看">${icon('arrowLeft', 28)}</button>
        <button class="hunt-hint" type="button">${icon('hint', 22)}<span>请闪闪带路</span></button>
        <button class="hunt-arrow right" type="button" aria-label="向右看一看">${icon('arrowRight', 28)}</button>
      </div>
      <div class="hunt-tip">拖动屏幕转一转，点亮躲猫猫的萤火虫</div>
    `;
    this.ctx.ui.hudRoot.appendChild(this.hudEl);
    this.hintBtn = this.hudEl.querySelector('.hunt-hint') as HTMLButtonElement;
    this.dotsEl = this.hudEl.querySelector('.hunt-dots') as HTMLElement;
    this.tipEl = this.hudEl.querySelector('.hunt-tip') as HTMLElement;
    this.hudEl.querySelector('.hunt-arrow.left')!.addEventListener('click', () => {
      this.targetYaw += Math.PI / 3.2;
      audio.sfx('whoosh');
    });
    this.hudEl.querySelector('.hunt-arrow.right')!.addEventListener('click', () => {
      this.targetYaw -= Math.PI / 3.2;
      audio.sfx('whoosh');
    });
    this.hintBtn.addEventListener('click', () => this.useHint());
  }

  private bindEvents() {
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.addEventListener('pointerdown', this.onDown);
    this.renderer.domElement.addEventListener('pointermove', this.onMove);
    this.renderer.domElement.addEventListener('pointerup', this.onUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onUp);
    this.keyHandler = (e: KeyboardEvent) => {
      if (!this.started || this.completed) return;
      if (e.key === 'ArrowLeft') {
        this.targetYaw += Math.PI / 5;
      } else if (e.key === 'ArrowRight') {
        this.targetYaw -= Math.PI / 5;
      } else if (e.key === 'Enter' || e.key === ' ') {
        const t = e.target as HTMLElement | null;
        if (t && typeof t.closest === 'function' && t.closest('button')) return;
        e.preventDefault();
        this.tryCatchCenter();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  private tryCatchCenter() {
    this.pointerNdc.set(0, 0);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hits, false);
    if (hits.length) {
      this.catchFirefly(hits[0].object.userData.index as number);
    } else {
      this.ctx.ui.gameToast('把萤火虫转到画面正中间，再按回车键试试～', 'hint');
    }
  }

  private getPos(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, rect };
  }

  private onDown = (e: PointerEvent) => {
    if (!this.started || this.completed || this.activePointer !== null) return;
    this.activePointer = e.pointerId;
    const { x, y } = this.getPos(e);
    this.lastX = x;
    this.lastY = y;
    this.downX = x;
    this.downY = y;
    this.downTime = this.t;
    this.moved = 0;
    try {
      this.renderer.domElement.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onMove = (e: PointerEvent) => {
    if (!this.started || this.completed) return;
    const { x, y, rect } = this.getPos(e);
    if (this.activePointer === e.pointerId) {
      const dx = x - this.lastX;
      const dy = y - this.lastY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      this.targetYaw -= dx * 0.0065;
      this.lastX = x;
      this.lastY = y;
      return;
    }
    // hover feedback
    this.pointerNdc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hits, false);
    this.renderer.domElement.style.cursor = hits.length ? 'pointer' : 'grab';
  };

  private onUp = (e: PointerEvent) => {
    if (this.activePointer !== e.pointerId) return;
    this.activePointer = null;
    const { x, y, rect } = this.getPos(e);
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.renderer.domElement.style.cursor = 'grab';
    if (this.completed) return;
    const quickTap = this.moved < 10 && this.t - this.downTime < 0.6;
    if (!quickTap) return;
    this.pointerNdc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hits, false);
    if (hits.length) {
      const idx = hits[0].object.userData.index as number;
      this.catchFirefly(idx);
    }
  };

  private useHint() {
    if (!this.started || this.completed || this.hintTimer > 0) return;
    const candidates = this.fireflies.filter((f) => !f.resolved);
    if (!candidates.length) return;
    // choose the uncaught firefly closest to the current view direction
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    candidates.sort((a, b) => {
      const da = a.base.clone().setY(0).normalize().dot(forward);
      const db = b.base.clone().setY(0).normalize().dot(forward);
      return db - da;
    });
    const target = candidates[0];
    this.hintsUsed++;
    this.hintIndex = target.index;
    this.hintTimer = 4.6;
    this.hintBtn.classList.add('busy');
    this.hintBtn.disabled = true;
    audio.sfx('sparkle');
    this.ctx.ui.gameToast('闪闪飞过去带路啦，跟着光转一转～', 'hint');
    // beacon
    this.beacon.visible = true;
    this.beaconStar.visible = true;
    this.beacon.position.set(target.base.x, target.base.y + 3.6, target.base.z);
    this.beaconStar.position.set(target.base.x, target.base.y + 7.2, target.base.z);
    // guide flight
    this.guideState = 'to';
    this.guideT = 0;
    this.guideFrom.copy(this.guide.group.position);
    this.guideTo.set(target.base.x + 0.7, target.base.y + 1.3, target.base.z + 0.4);
  }

  private catchFirefly(index: number) {
    const f = this.fireflies[index];
    if (!f || f.resolved || this.completed) return;
    f.resolved = true;
    f.group.visible = false;
    this.hits = this.hits.filter((h) => h.userData.index !== index);
    this.caught++;
    if (this.hintIndex === index) {
      this.hintTimer = 0;
      this.beacon.visible = false;
      this.beaconStar.visible = false;
      this.hintBtn.classList.remove('busy');
      this.hintBtn.disabled = false;
      if (this.guideState === 'to' || this.guideState === 'stay') {
        this.guideState = 'back';
        this.guideT = 0;
        this.guideFrom.copy(this.guide.group.position);
      }
    }
    const pos = new THREE.Vector3();
    f.group.getWorldPosition(pos);
    this.sparkles.spawn(pos, 0xdffc8c, 34, { speed: 3.2, gravity: 0.3, size: 0.42, life: 1.25, spread: 0.4 });
    this.sparkles.spawn(pos, 0xfff2b0, 20, { speed: 2.4, gravity: -0.3, size: 0.5, life: 1.4, spread: 0.5 });
    this.ctx.ui.sparkleAt(window.innerWidth / 2, window.innerHeight * 0.45, '#e6ff9a');
    this.ctx.ui.flash('#fff3c2');

    // musical catch chime
    const now = audio.now;
    const freq = CATCH_FREQ[index % CATCH_FREQ.length];
    audio.pluck(freq, now, 0.7, 0.15, 'sfx');
    audio.note(freq * 2, now + 0.07, 0.5, { type: 'sine', gain: 0.07, bus: 'sfx' });
    audio.sfx('sparkle');

    // wisp flies to the lantern
    this.spawnWisp(pos, new THREE.Vector3(0, 3.1, 0));
    this.lightWindow(index);

    this.guide.cheer();
    this.ctx.ui.gameToast(`找到「${TREASURES[index % TREASURES.length]}」！灯笼亮了一格 ✨`, 'sparkle');
    this.updateStat();

    if (this.caught >= this.fireflies.length) this.onComplete();
  }

  private lightWindow(index: number) {
    const w = this.windows[index % this.windows.length];
    w.mat.color.set(0xffe08a);
    (w.frame.material as THREE.MeshToonMaterial).emissiveIntensity = 0.8;
    w.glow.material.opacity = 0.85;
    w.glow.scale.setScalar(2.6);
    this.lanternLight.intensity = 2.2 + this.caught * 1.8;
    this.lanternHalo.material.opacity = 0.1 + this.caught * 0.035;
    this.lanternHalo.scale.setScalar(6.5 + this.caught * 0.35);
    this.topsprite.material.opacity = 0.45 + this.caught * 0.06;
  }

  private spawnWisp(from: THREE.Vector3, to: THREE.Vector3) {
    const s = glowSprite(0xf2ffb0, 2.2, 0.9);
    s.position.copy(from);
    this.scene.add(s);
    const ctrl = from.clone().lerp(to, 0.5);
    ctrl.y += 3.2;
    this.wispPool.push({ sprite: s, from: from.clone(), ctrl, to: to.clone(), t: 0 });
  }

  private onComplete() {
    if (this.completed) return;
    this.completed = true;
    this.completeT = 0;
    audio.sfx('magic');
    audio.sfx('success');
    this.ctx.ui.flash('#fff4c4');
    this.ctx.ui.celebrate();
    this.ctx.ui.gameToast('七只萤火虫都回家啦，月光大灯笼亮起来啦！', 'sparkle');
    // beacon off
    this.hintTimer = 0;
    this.beacon.visible = false;
    this.beaconStar.visible = false;
    this.hintBtn.classList.add('busy');
    // lantern beam & glow
    this.lanternBeam.visible = true;
    (this.lanternBeam.material as THREE.MeshBasicMaterial).opacity = 0.42;
    this.lanternLight.intensity = 15;
    this.lanternHalo.material.opacity = 0.4;
    this.lanternHalo.scale.setScalar(9);
    this.windows.forEach((w) => {
      w.mat.color.set(0xffe8a8);
      w.glow.material.opacity = 0.8;
      w.glow.scale.setScalar(1.9);
    });
    // bursts
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const p = new THREE.Vector3(Math.sin(a) * 3, 3.4 + Math.random() * 2, Math.cos(a) * 3);
      this.sparkles.spawn(p, i % 2 ? 0xffeb9a : 0xffb4e0, 40, { speed: 4.5, gravity: -0.3, size: 0.5, life: 2.2, spread: 0.8 });
    }
    this.sparkles.spawn(new THREE.Vector3(0, 6, 0), 0xfff3b8, 70, { speed: 5.5, gravity: 0.2, size: 0.55, life: 2.4, spread: 0.6 });
  }

  start() {
    if (this.started) return;
    this.started = true;
    audio.setMood('night');
    audio.sfx('magic');
    this.ctx.ui.gameToast('月光花园的 7 只萤火虫躲起来啦，旋转花园去找找吧！', 'lantern');
    window.setTimeout(() => this.tipEl.classList.add('fade'), 8000);
  }

  private updateStat() {
    this.ctx.ui.setGameStat(`
      <span class="stat-item"><span class="stat-dew">${icon('sparkle', 17)}</span><span class="stat-k">点亮 </span><b>${this.caught}</b><small>/${this.fireflies.length}</small></span>
    `);
    const dots = this.dotsEl.querySelectorAll('i');
    dots.forEach((d, i) => d.classList.toggle('on', this.fireflies[i]?.resolved ?? false));
  }

  // ------------------------------------------------------------------
  // Update
  // ------------------------------------------------------------------

  update(dt: number, _t: number) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.sparkles.update(dt);

    // camera orbit
    if (!this.started) this.targetYaw += dt * 0.1;
    this.yaw = damp(this.yaw, this.targetYaw, 4.2, dt);
    const radius = lerp(12.8, 16.6, this.fit);
    const height = lerp(5.2, 6.4, this.fit);
    const desiredX = Math.sin(this.yaw) * radius;
    const desiredZ = Math.cos(this.yaw) * radius;
    this.camera.position.x = damp(this.camera.position.x, desiredX, 6, dt);
    this.camera.position.y = damp(this.camera.position.y, height + Math.sin(this.t * 0.5) * 0.08, 3, dt);
    this.camera.position.z = damp(this.camera.position.z, desiredZ, 6, dt);
    const lookY = lerp(2.5, 2.75, this.fit);
    this.camera.lookAt(0, lookY, 0);
    this.camera.updateMatrixWorld();

    // guide firefly
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.guideHome
      .copy(this.camera.position)
      .addScaledVector(fwd, lerp(7.3, 8.0, this.fit))
      .addScaledVector(right, -lerp(3.1, 1.3, this.fit));
    this.guideHome.y = this.camera.position.y - lerp(1.05, 0.85, this.fit) + Math.sin(this.t * 2.1) * 0.12;

    let guidePos = this.guide.group.position;
    if (this.guideState === 'idle') {
      guidePos.x = damp(guidePos.x, this.guideHome.x, 4, dt);
      guidePos.y = damp(guidePos.y, this.guideHome.y, 4, dt);
      guidePos.z = damp(guidePos.z, this.guideHome.z, 4, dt);
    } else if (this.guideState === 'to') {
      this.guideT += dt;
      const k = clamp(this.guideT / 1.05, 0, 1);
      const e = easeInOutCubic(k);
      const ctrl = this.guideFrom.clone().lerp(this.guideTo, 0.5);
      ctrl.y += 3.2;
      this.quadBezier(guidePos, this.guideFrom, ctrl, this.guideTo, e);
      if (k >= 1) {
        this.guideState = 'stay';
        this.guideT = 0;
        this.guide.cheer();
      }
    } else if (this.guideState === 'stay') {
      this.guideT += dt;
      guidePos.x = this.guideTo.x + Math.sin(this.t * 2.2) * 0.25;
      guidePos.y = this.guideTo.y + Math.sin(this.t * 3.1) * 0.16;
      guidePos.z = this.guideTo.z + Math.cos(this.t * 1.8) * 0.25;
      if (this.guideT > 3.4 || this.hintTimer <= 0) {
        this.guideState = 'back';
        this.guideT = 0;
        this.guideFrom.copy(guidePos);
      }
    } else {
      this.guideT += dt;
      const k = clamp(this.guideT / 1.1, 0, 1);
      const e = easeInOutCubic(k);
      const ctrl = this.guideFrom.clone().lerp(this.guideHome, 0.5);
      ctrl.y += 2.4;
      this.quadBezier(guidePos, this.guideFrom, ctrl, this.guideHome, e);
      if (k >= 1) this.guideState = 'idle';
    }
    this.guide.update(this.t, dt);
    this.guide.group.rotation.y = Math.atan2(
      this.camera.position.x - guidePos.x,
      this.camera.position.z - guidePos.z,
    );

    // hint timer + beacon
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      this.beacon.rotation.y += dt * 0.6;
      (this.beacon.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.25 * Math.sin(this.t * 6);
      this.beacon.scale.x = 0.9 + 0.15 * Math.sin(this.t * 5);
      this.beacon.scale.z = this.beacon.scale.x;
      this.beaconStar.scale.setScalar(1.5 + 0.25 * Math.sin(this.t * 6));
      if (this.hintTimer <= 0) {
        this.beacon.visible = false;
        this.beaconStar.visible = false;
        this.hintBtn.classList.remove('busy');
        this.hintBtn.disabled = false;
      }
    }

    // ambient wisps
    for (const w of this.ambientWisps) {
      w.s.position.set(
        w.base.x + Math.sin(this.t * 0.4 + w.phase) * w.radius,
        w.base.y + Math.sin(this.t * 0.8 + w.phase * 1.4) * 0.5,
        w.base.z + Math.cos(this.t * 0.33 + w.phase) * w.radius,
      );
      (w.s.material as THREE.SpriteMaterial).opacity = 0.35 + 0.35 * Math.sin(this.t * 1.8 + w.phase);
    }

    // wisp flights
    for (let i = this.wispPool.length - 1; i >= 0; i--) {
      const w = this.wispPool[i];
      w.t += dt / 1.05;
      const k = clamp(w.t, 0, 1);
      this.quadBezier(w.sprite.position, w.from, w.ctrl, w.to, easeInOutCubic(k));
      w.sprite.scale.setScalar(lerp(2.0, 0.8, k));
      (w.sprite.material as THREE.SpriteMaterial).opacity = 0.95 * (1 - k * 0.4);
      if (k >= 1) {
        this.sparkles.spawn(w.to, 0xffeaa0, 14, { speed: 2.2, gravity: 0.2, size: 0.38, life: 0.8, spread: 0.3 });
        this.scene.remove(w.sprite);
        w.sprite.material.dispose();
        this.wispPool.splice(i, 1);
      }
    }

    this.updaters.forEach((fn) => fn(this.t, dt));
    (this.motes.material as THREE.ShaderMaterial).uniforms.uTime.value = this.t;
    const stars = this.sky.stars as THREE.Points & { __update?: (t: number) => void };
    stars.__update?.(this.t);
    this.moonly.rotation.y += dt * 0.05;

    // completion sequence
    if (this.completed) {
      this.completeT += dt;
      const k = clamp(this.completeT / 2.2, 0, 1);
      (this.lanternBeam.material as THREE.MeshBasicMaterial).opacity = 0.4 * (0.75 + 0.25 * Math.sin(this.t * 4));
      this.lanternBeam.rotation.y += dt * 0.3;
      this.lanternBeam.scale.set(1 + k * 0.3, 1, 1 + k * 0.3);
      this.bloom.strength = 0.72 + k * 0.12;
      // slow celebratory orbit
      this.targetYaw += dt * 0.14;
      if (!this.finished && this.completeT > 2.6) {
        this.finished = true;
        this.ctx.onFinish({
          stars: 3,
          message: '七只萤火虫都回家了，月光大灯笼把整座花园照得像梦一样亮！',
          statText: `点亮 7 只萤火虫  ·  ${this.hintsUsed ? `请闪闪带了 ${this.hintsUsed} 次路` : '一次都没有请闪闪帮忙，太厉害了！'}`,
        });
      }
    }
  }

  private quadBezier(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number) {
    const u = 1 - t;
    out.set(
      u * u * a.x + 2 * u * t * b.x + t * t * c.x,
      u * u * a.y + 2 * u * t * b.y + t * t * c.y,
      u * u * a.z + 2 * u * t * b.z + t * t * c.z,
    );
    return out;
  }

  render() {
    this.composer.render();
  }

  resize(w: number, h: number) {
    this.ctx.stage.resize(w, h);
    const aspect = w / h;
    this.fit = clamp((1.15 - aspect) / 0.7, 0, 1);
    this.camera.aspect = aspect;
    this.camera.fov = lerp(46, 52, this.fit);
    this.camera.updateProjectionMatrix();
    resizeComposer(this.composer, this.bloom, this.ctx.stage, w, h);
    this.sparkles.setScale(this.ctx.stage.dpr);
  }

  dispose() {
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown);
    this.renderer.domElement.removeEventListener('pointermove', this.onMove);
    this.renderer.domElement.removeEventListener('pointerup', this.onUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('keydown', this.keyHandler);
    this.renderer.domElement.style.touchAction = '';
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

void PALETTE;
