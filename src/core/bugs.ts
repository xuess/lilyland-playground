import * as THREE from 'three';
import { addOutline, glowSprite, mesh, toon } from './threekit';

export type BugKind = 'ladybug' | 'bee' | 'firefly' | 'worm' | 'snail' | 'butterfly';

const INK = 0x4a3358;
const EYE_WHITE = 0xfffdf8;
const BLUSH = 0xff9fba;

function sphere(r: number, color: THREE.ColorRepresentation, seg = 24, outline = false) {
  return mesh(new THREE.SphereGeometry(r, seg, Math.max(12, seg - 4)), toon(color), 0, 0, 0, outline);
}

function eyes(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  spread: number,
  size: number,
  opts: { pupil?: number; highlight?: boolean } = {},
) {
  const eyeGroups: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const group = new THREE.Group();
    group.position.set(x + sx * spread, y, z);
    const white = mesh(new THREE.SphereGeometry(size, 20, 16), toon(EYE_WHITE));
    white.scale.set(1, 1.06, 0.6);
    group.add(white);
    const pupilSize = opts.pupil ?? size * 0.5;
    const pupil = mesh(new THREE.SphereGeometry(pupilSize, 16, 12), toon(INK));
    pupil.position.set(sx * size * 0.06, -size * 0.05, size * 0.52);
    pupil.scale.set(1, 1.12, 0.5);
    group.add(pupil);
    if (opts.highlight !== false) {
      const hi = mesh(new THREE.SphereGeometry(pupilSize * 0.35, 8, 6), toon(0xffffff));
      hi.position.set(sx * size * 0.06 + pupilSize * 0.25, pupilSize * 0.25, size * 0.52 + pupilSize * 0.28);
      group.add(hi);
    }
    parent.add(group);
    eyeGroups.push(group);
  }
  return eyeGroups;
}

function blushMarks(parent: THREE.Group, x: number, y: number, z: number, spread: number, size = 0.065) {
  for (const sx of [-1, 1]) {
    const b = mesh(new THREE.SphereGeometry(size, 12, 8), toon(BLUSH, { transparent: true, opacity: 0.85 }));
    b.scale.set(1.3, 0.7, 0.25);
    b.position.set(x + sx * spread, y, z);
    parent.add(b);
  }
}

function smile(parent: THREE.Group, x: number, y: number, z: number, radius = 0.06) {
  const geo = new THREE.TorusGeometry(radius, radius * 0.22, 8, 18, Math.PI * 0.92);
  const m = mesh(geo, toon(INK), x, y, z);
  m.rotation.z = Math.PI + 0.06;
  parent.add(m);
  return m;
}

function antennae(parent: THREE.Group, baseY: number, baseZ: number, spread: number, height: number, color: THREE.ColorRepresentation, curl = 1) {
  const tips: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * spread * 0.25, baseY, baseZ),
      new THREE.Vector3(sx * spread * 0.7, baseY + height * 0.5, baseZ + 0.02),
      new THREE.Vector3(sx * spread, baseY + height, baseZ + 0.02 + curl * 0.03),
    ]);
    const tube = mesh(new THREE.TubeGeometry(curve, 12, 0.018, 5, false), toon(INK));
    parent.add(tube);
    const tip = mesh(new THREE.SphereGeometry(0.042, 10, 8), toon(color));
    tip.position.copy(curve.getPoint(1));
    parent.add(tip);
    tips.push(tip);
  }
  return tips;
}

function littleArms(parent: THREE.Group, y: number, z: number, spread: number, color: THREE.ColorRepresentation) {
  for (const sx of [-1, 1]) {
    const arm = mesh(new THREE.CapsuleGeometry(0.035, 0.14, 4, 8), toon(color));
    arm.position.set(sx * spread, y, z);
    arm.rotation.z = sx * 0.5;
    parent.add(arm);
    const hand = mesh(new THREE.SphereGeometry(0.05, 10, 8), toon(color));
    hand.position.set(sx * (spread + 0.04), y - 0.12, z + 0.01);
    parent.add(hand);
  }
}

function tinyLegs(parent: THREE.Group, y: number, spread: number, color: THREE.ColorRepresentation, count = 2) {
  for (const sx of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const leg = mesh(new THREE.CapsuleGeometry(0.025, 0.1, 3, 6), toon(color));
      leg.position.set(sx * spread, y, 0.18 - i * 0.28);
      leg.rotation.z = sx * 0.18;
      leg.rotation.x = 0.3;
      parent.add(leg);
      const foot = mesh(new THREE.SphereGeometry(0.045, 8, 6), toon(color));
      foot.scale.set(1.1, 0.6, 1.3);
      foot.position.set(sx * (spread + 0.02), y - 0.12, 0.12 - i * 0.28);
      parent.add(foot);
    }
  }
}

function wingShape(upper: boolean, side: 1 | -1) {
  const s = new THREE.Shape();
  if (upper) {
    s.moveTo(0, 0);
    s.bezierCurveTo(side * 0.28, 0.42, side * 0.72, 0.62, side * 0.95, 0.22);
    s.bezierCurveTo(side * 1.08, -0.08, side * 0.62, -0.18, side * 0.18, -0.14);
    s.bezierCurveTo(side * 0.08, -0.14, 0, -0.08, 0, 0);
  } else {
    s.moveTo(0, 0);
    s.bezierCurveTo(side * 0.4, 0.02, side * 0.78, -0.12, side * 0.82, -0.42);
    s.bezierCurveTo(side * 0.85, -0.7, side * 0.45, -0.78, side * 0.2, -0.5);
    s.bezierCurveTo(side * 0.08, -0.36, side * 0.02, -0.16, 0, 0);
  }
  return s;
}

function flatShape(shape: THREE.Shape, color: THREE.ColorRepresentation, z: number, outlineScale = 1) {
  const geo = new THREE.ShapeGeometry(shape, 18);
  const m = new THREE.Mesh(geo, toon(color, { side: THREE.DoubleSide }));
  m.position.z = z;
  m.scale.setScalar(outlineScale);
  m.castShadow = true;
  return m;
}

function makeButterflyWings(parent: THREE.Group) {
  const groups: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.06, 0.92, 0.02);
    const layers: [boolean, number, number, number][] = [
      // upper/lower, color, z, scale
      [true, 0x2c1b49, -0.012, 1.04],
      [true, 0xb877ff, 0.0, 1],
      [false, 0x2c1b49, -0.012, 1.04],
      [false, 0xff8ec6, 0.0, 1],
    ];
    for (const [upper, color, z, scale] of layers) {
      const wing = flatShape(wingShape(upper, side), color, z, scale);
      pivot.add(wing);
    }
    // stained-glass details
    const detailColor = side === 1 ? 0x7fe8ff : 0xffd166;
    const up = flatShape(wingShape(true, side), detailColor, 0.006, 1);
    up.scale.multiplyScalar(0.6);
    up.position.x = side * 0.06;
    pivot.add(up);
    const lo = flatShape(wingShape(false, side), 0x8fffe4, 0.006, 1);
    lo.scale.multiplyScalar(0.52);
    lo.position.y = -0.02;
    pivot.add(lo);
    const dots = [
      [0.42, 0.22, 0.075, 0xfff3b0],
      [0.62, 0.04, 0.05, 0xffffff],
      [0.42, -0.34, 0.06, 0xffe2f3],
    ];
    for (const [x, y, r, c] of dots) {
      const dot = mesh(new THREE.CircleGeometry(r, 16), toon(c, { side: THREE.DoubleSide }));
      dot.position.set(side * x, y, 0.012);
      pivot.add(dot);
    }
    parent.add(pivot);
    groups.push(pivot);
  }
  return groups;
}

export class BugCharacter {
  kind: BugKind;
  group: THREE.Group;
  inner: THREE.Group;
  private eyeGroups: THREE.Group[] = [];
  private wingPivots: THREE.Group[] = [];
  private phase = Math.random() * 10;
  private blinkTimer = 2 + Math.random() * 2;
  private blink = 0;
  private cheerT = 0;
  private cheerDur = 1.2;
  private segments: { m: THREE.Object3D; base: THREE.Vector3; amp: number }[] = [];
  private baseScale = 1;
  private antennaTips: THREE.Mesh[] = [];
  private glow: THREE.Sprite | null = null;

  constructor(kind: BugKind, opts: { scale?: number; light?: boolean } = {}) {
    this.kind = kind;
    this.group = new THREE.Group();
    this.inner = new THREE.Group();
    this.group.add(this.inner);
    this.baseScale = opts.scale ?? 1;
    this.inner.scale.setScalar(this.baseScale);
    this.build(kind, opts);
  }

  private build(kind: BugKind, opts: { light?: boolean }) {
    switch (kind) {
      case 'ladybug':
        this.buildLadybug();
        break;
      case 'bee':
        this.buildBee();
        break;
      case 'firefly':
        this.buildFirefly(opts.light !== false);
        break;
      case 'worm':
        this.buildWorm();
        break;
      case 'snail':
        this.buildSnail();
        break;
      case 'butterfly':
        this.buildButterfly();
        break;
    }
  }

  private buildLadybug() {
    const g = this.inner;
    const red = 0xf05068;
    const body = sphere(0.66, red, 30, true);
    body.scale.set(1, 0.78, 1.08);
    body.position.y = 0.62;
    g.add(body);

    // shell split + spots
    const split = mesh(new THREE.CapsuleGeometry(0.016, 0.85, 3, 6), toon(0x3b223f));
    split.rotation.x = Math.PI / 2;
    split.position.set(0, 1.13, -0.02);
    split.scale.set(1, 1, 0.7);
    g.add(split);
    const spots: [number, number, number, number][] = [
      [-0.3, 0.88, 0.18, 0.13],
      [0.3, 0.88, 0.18, 0.13],
      [-0.22, 1.02, -0.14, 0.1],
      [0.22, 1.02, -0.14, 0.1],
      [0, 0.85, -0.42, 0.11],
      [0.38, 0.7, -0.28, 0.07],
      [-0.38, 0.7, -0.28, 0.07],
    ];
    for (const [x, y, z, r] of spots) {
      const spot = mesh(new THREE.SphereGeometry(r, 14, 10), toon(0x3b223f));
      spot.scale.set(1, 0.18, 1);
      spot.position.set(x, y, z);
      spot.rotation.x = 0.3;
      g.add(spot);
    }

    const head = sphere(0.37, 0x3b223f, 24, true);
    head.position.set(0, 0.68, 0.62);
    head.scale.set(1, 0.95, 0.9);
    g.add(head);
    this.eyeGroups = eyes(g, 0, 0.73, 0.96, 0.13, 0.105, { pupil: 0.055 });
    smile(g, 0, 0.58, 1.0, 0.06);
    blushMarks(g, 0, 0.63, 0.97, 0.22, 0.055);
    this.antennaTips = antennae(g, 0.9, 0.68, 0.26, 0.34, 0x3b223f);
    littleArms(g, 0.58, 0.5, 0.55, 0x3b223f);
    tinyLegs(g, 0.35, 0.4, 0x3b223f, 2);

    // tiny translucent underskirt wings
    for (const sx of [-1, 1]) {
      const wing = mesh(new THREE.CircleGeometry(0.3, 18), toon(0xffe4ec, { transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
      wing.scale.set(0.8, 1.1, 1);
      wing.position.set(sx * 0.38, 0.62, -0.32);
      wing.rotation.set(0.4, sx * 0.6, sx * 0.4);
      g.add(wing);
    }
  }

  private buildBee() {
    const g = this.inner;
    const yellow = 0xffc93c;
    const dark = 0x4b3347;
    const body = sphere(0.52, yellow, 28, true);
    body.scale.set(0.95, 0.95, 1.3);
    body.position.set(0, 0.72, -0.12);
    g.add(body);
    for (const [z, sc] of [
      [0.08, 1.02],
      [-0.22, 0.98],
      [-0.5, 0.8],
    ] as const) {
      const stripe = mesh(new THREE.SphereGeometry(0.53, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.35), toon(dark));
      stripe.scale.set(0.97 * sc, 0.97 * sc, 0.35);
      stripe.position.set(0, 0.72, z);
      stripe.rotation.x = Math.PI / 2;
      g.add(stripe);
    }

    const head = sphere(0.38, yellow, 24, true);
    head.position.set(0, 0.82, 0.52);
    g.add(head);
    this.eyeGroups = eyes(g, 0, 0.86, 0.84, 0.14, 0.11, { pupil: 0.06 });
    smile(g, 0, 0.71, 0.88, 0.065);
    blushMarks(g, 0, 0.77, 0.86, 0.23, 0.055);
    this.antennaTips = antennae(g, 1.05, 0.55, 0.2, 0.36, dark);
    littleArms(g, 0.68, 0.5, 0.48, dark);

    // wings
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.24, 1.2, -0.12);
      const wingMat = toon(0xcdf6ff, { transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      const w = mesh(new THREE.CircleGeometry(0.34, 20), wingMat);
      w.scale.set(1.15, 0.62, 1);
      w.position.set(sx * 0.34, 0.05, 0);
      w.rotation.z = sx * 0.35;
      pivot.add(w);
      const vein = mesh(new THREE.BoxGeometry(0.56, 0.015, 0.005), toon(0xffffff, { transparent: true, opacity: 0.6 }));
      vein.position.set(sx * 0.31, 0.05, 0.004);
      vein.rotation.z = sx * 0.35;
      pivot.add(vein);
      g.add(pivot);
      this.wingPivots.push(pivot);
    }
    const stinger = mesh(new THREE.ConeGeometry(0.1, 0.28, 10), toon(dark));
    stinger.position.set(0, 0.68, -0.82);
    stinger.rotation.x = -Math.PI / 2;
    g.add(stinger);
    // pollen basket
    const pollen = sphere(0.11, 0xffe48a, 12);
    pollen.position.set(0, 0.58, -0.5);
    g.add(pollen);
    const glow = glowSprite(0xffd166, 1.2, 0.28);
    glow.position.set(0, 0.8, 0);
    g.add(glow);
  }

  private buildFirefly(light: boolean) {
    const g = this.inner;
    const navy = 0x45507c;
    const body = sphere(0.48, navy, 24, true);
    body.scale.set(0.9, 0.9, 1.28);
    body.position.set(0, 0.7, -0.08);
    g.add(body);

    const glowMat = toon(0xd8ff72, { emissive: 0xb8ff3d, emissiveIntensity: 1.8 });
    const buttGlow = mesh(new THREE.SphereGeometry(0.3, 20, 14), glowMat);
    buttGlow.scale.set(0.84, 0.84, 1.25);
    buttGlow.position.set(0, 0.66, -0.6);
    g.add(buttGlow);
    const sprite = glowSprite(0xd8ff72, 2.1, 0.65);
    sprite.position.set(0, 0.66, -0.6);
    g.add(sprite);
    this.glow = sprite;
    if (light) {
      const pl = new THREE.PointLight(0xd8ff72, 3.4, 5, 2);
      pl.position.set(0, 0.8, -0.4);
      g.add(pl);
    }

    const head = sphere(0.34, 0x39405f, 22, true);
    head.position.set(0, 0.82, 0.55);
    g.add(head);
    this.eyeGroups = eyes(g, 0, 0.86, 0.84, 0.13, 0.11, { pupil: 0.058 });
    smile(g, 0, 0.72, 0.87, 0.055);
    blushMarks(g, 0, 0.77, 0.85, 0.2, 0.05);
    this.antennaTips = antennae(g, 1.05, 0.57, 0.22, 0.34, 0x39405f);
    littleArms(g, 0.62, 0.45, 0.47, 0x39405f);
    tinyLegs(g, 0.32, 0.3, 0x39405f, 2);

    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.2, 1.12, -0.05);
      const wing = mesh(
        new THREE.CircleGeometry(0.3, 18),
        toon(0xbfe9ff, { transparent: true, opacity: 0.38, side: THREE.DoubleSide }),
      );
      wing.scale.set(1.2, 0.55, 1);
      wing.position.set(sx * 0.3, 0, 0);
      pivot.add(wing);
      g.add(pivot);
      this.wingPivots.push(pivot);
    }
  }

  private buildWorm() {
    const g = this.inner;
    const pink = 0xff9ec4;
    const segs: [number, number, number, number, number][] = [
      // x,y,z,r,amp
      [0, 1.16, 0, 0.36, 0.02],
      [0.09, 0.9, 0.02, 0.34, 0.035],
      [-0.05, 0.62, 0.03, 0.35, 0.045],
      [0.07, 0.35, 0.01, 0.32, 0.05],
      [-0.02, 0.13, -0.04, 0.24, 0.03],
    ];
    segs.forEach(([x, y, z, r, amp], i) => {
      const s = sphere(r, i === 0 ? 0xffaacb : pink, 24, true);
      s.position.set(x, y, z);
      s.scale.set(1, 0.92, 1);
      g.add(s);
      this.segments.push({ m: s, base: s.position.clone(), amp });
    });
    // sprout on head
    const stem = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 6), toon(0x6fbf73));
    stem.position.set(0.02, 1.59, 0);
    g.add(stem);
    for (const sx of [-1, 1]) {
      const leaf = mesh(new THREE.SphereGeometry(0.1, 10, 8), toon(0x7fd18a));
      leaf.scale.set(0.6, 0.24, 1.1);
      leaf.position.set(sx * 0.08, 1.7, 0);
      leaf.rotation.z = sx * -0.6;
      g.add(leaf);
    }
    this.eyeGroups = eyes(g, 0, 1.23, 0.3, 0.135, 0.105, { pupil: 0.055 });
    smile(g, 0, 1.08, 0.33, 0.06);
    blushMarks(g, 0, 1.15, 0.31, 0.22, 0.055);
    // tiny hands
    for (const sx of [-1, 1]) {
      const arm = mesh(new THREE.CapsuleGeometry(0.032, 0.13, 3, 6), toon(0xe486ad));
      arm.position.set(sx * 0.3, 0.95, 0.06);
      arm.rotation.z = sx * 1.1;
      g.add(arm);
      const hand = mesh(new THREE.SphereGeometry(0.055, 10, 8), toon(0xffb7d2));
      hand.position.set(sx * 0.38, 1.02, 0.06);
      g.add(hand);
    }
    const scarf = mesh(new THREE.TorusGeometry(0.25, 0.055, 8, 20), toon(0x7fd18a));
    scarf.position.set(0, 0.99, 0);
    scarf.rotation.x = Math.PI / 2;
    g.add(scarf);
  }

  private buildSnail() {
    const g = this.inner;
    const bodyColor = 0xbfe3bf;
    const body = sphere(0.5, bodyColor, 26, true);
    body.scale.set(0.95, 0.48, 1.5);
    body.position.set(0, 0.3, 0.06);
    g.add(body);
    const head = sphere(0.36, bodyColor, 24, true);
    head.position.set(0, 0.55, 0.7);
    head.scale.set(0.95, 0.95, 0.9);
    g.add(head);
    // eyestalks
    for (const sx of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.12, 0.83, 0.78),
        new THREE.Vector3(sx * 0.16, 1.05, 0.82),
        new THREE.Vector3(sx * 0.17, 1.16, 0.8),
      ]);
      g.add(mesh(new THREE.TubeGeometry(curve, 8, 0.03, 6, false), toon(bodyColor)));
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(sx * 0.17, 1.19, 0.8);
      const eyeball = mesh(new THREE.SphereGeometry(0.105, 16, 12), toon(EYE_WHITE));
      eyeGroup.add(eyeball);
      const pupil = mesh(new THREE.SphereGeometry(0.052, 12, 8), toon(INK));
      pupil.position.set(0, 0, 0.1);
      eyeGroup.add(pupil);
      const hi = mesh(new THREE.SphereGeometry(0.018, 8, 6), toon(0xffffff));
      hi.position.set(0.025, 0.015, 0.138);
      eyeGroup.add(hi);
      g.add(eyeGroup);
      this.eyeGroups.push(eyeGroup);
    }
    smile(g, 0, 0.5, 0.93, 0.055);
    blushMarks(g, 0, 0.58, 0.92, 0.2, 0.05);

    // spiral shell
    const shell = sphere(0.55, 0xf6c894, 26, true);
    shell.scale.set(1, 1.02, 0.7);
    shell.position.set(0, 0.95, -0.3);
    shell.rotation.x = -0.15;
    g.add(shell);
    const points: THREE.Vector3[] = [];
    const turns = 2.6;
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      const a = t * Math.PI * 2 * turns;
      const r = 0.44 * (1 - t * 0.88);
      points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.12 + t * 0.02));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const spiral = mesh(new THREE.TubeGeometry(curve, 90, 0.035, 6, false), toon(0xe89b6b));
    spiral.position.set(0, 0.95, 0.06);
    g.add(spiral);
    // shell rim
    const rim = mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 32), toon(0xe8aa7e));
    rim.position.set(0, 0.95, -0.24);
    rim.scale.set(1, 1.04, 1);
    g.add(rim);
    // little smile antennae? keep clean

    // tail frill
    for (let i = 0; i < 3; i++) {
      const frill = mesh(new THREE.SphereGeometry(0.1, 10, 8), toon(0xa9d6b0));
      frill.scale.set(0.7, 0.4, 1.3);
      frill.position.set((i - 1) * 0.16, 0.28, -0.6 - i * 0.08);
      g.add(frill);
    }
    const slime = mesh(new THREE.CircleGeometry(0.7, 24), toon(0xc9f7ef, { transparent: true, opacity: 0.25 }));
    slime.rotation.x = -Math.PI / 2;
    slime.position.set(0, 0.02, 0.1);
    slime.scale.set(1, 1.8, 1);
    g.add(slime);
  }

  private buildButterfly() {
    const g = this.inner;
    const wingPivots = makeButterflyWings(g);
    this.wingPivots.push(...wingPivots);
    const body = sphere(0.14, 0x6b4b8d, 18, true);
    body.scale.set(0.9, 2.4, 0.9);
    body.position.set(0, 0.9, 0.05);
    g.add(body);
    const head = sphere(0.24, 0x7d58a3, 20, true);
    head.position.set(0, 1.3, 0.06);
    g.add(head);
    this.eyeGroups = eyes(g, 0, 1.33, 0.26, 0.1, 0.085, { pupil: 0.045 });
    smile(g, 0, 1.22, 0.29, 0.045);
    blushMarks(g, 0, 1.28, 0.27, 0.17, 0.045);
    // curled antennae
    for (const sx of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const a = t * Math.PI * 1.4;
        pts.push(new THREE.Vector3(sx * (0.05 + t * 0.15 + Math.cos(a) * 0.05), 1.48 + t * 0.32 + Math.sin(a) * 0.03, 0.04));
      }
      g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.012, 5, false), toon(0x4a3358)));
      const tip = sphere(0.03, 0xffd166, 8);
      tip.position.copy(pts[pts.length - 1]);
      g.add(tip);
      this.antennaTips.push(tip as THREE.Mesh);
    }
    const shine = glowSprite(0xffb7ec, 1.6, 0.3);
    shine.position.set(0, 1.0, 0);
    g.add(shine);
  }

  update(t: number, dt: number) {
    const time = t + this.phase;
    this.inner.position.y = Math.sin(time * 2.1) * 0.045;
    this.inner.rotation.z = Math.sin(time * 1.3) * 0.02;

    if (this.cheerT > 0) {
      this.cheerT = Math.max(0, this.cheerT - dt);
      const p = 1 - this.cheerT / this.cheerDur;
      const jump = Math.sin(Math.min(1, p) * Math.PI) * 0.55;
      this.inner.position.y += jump;
      this.inner.rotation.y = Math.sin(p * Math.PI * 2) * 0.35;
      this.inner.scale.setScalar(this.baseScale * (1 + Math.sin(p * Math.PI) * 0.12));
    } else {
      this.inner.rotation.y *= 0.94;
      this.inner.scale.setScalar(this.baseScale);
    }

    // blink
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 0.13;
      this.blinkTimer = 2.2 + Math.random() * 3.2;
    }
    if (this.blink > 0) {
      this.blink -= dt;
      const k = this.blink > 0.06 ? 0.15 : 0.55;
      for (const e of this.eyeGroups) if (e.children.length) e.scale.y = k;
    } else {
      for (const e of this.eyeGroups) if (e.children.length) e.scale.y = 1;
    }

    // wings
    const flapSpeed = this.kind === 'butterfly' ? 9 : this.kind === 'bee' ? 34 : 26;
    const amp = this.kind === 'butterfly' ? 0.55 : 0.5;
    for (let i = 0; i < this.wingPivots.length; i++) {
      const sx = i % 2 === 0 ? -1 : 1;
      this.wingPivots[i].rotation.y = sx * (0.12 + Math.sin(time * flapSpeed + i) * amp * 0.7);
      this.wingPivots[i].rotation.z = Math.sin(time * flapSpeed * 0.5 + i) * 0.1;
    }

    // antennae sway
    for (const tip of this.antennaTips) {
      tip.position.x += Math.sin(time * 2.4) * 0.0004;
    }

    // worm segments
    for (let i = 0; i < this.segments.length; i++) {
      const s = this.segments[i];
      const offset = Math.sin(time * 1.8 - i * 0.7) * s.amp;
      s.m.position.x = s.base.x + offset;
      s.m.rotation.z = Math.sin(time * 1.8 - i * 0.7) * 0.06;
    }

    if (this.glow) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
      (this.glow.material as THREE.SpriteMaterial).opacity = 0.35 + pulse * 0.4;
      this.glow.scale.setScalar(1.9 + pulse * 0.5);
    }
  }

  cheer() {
    this.cheerT = this.cheerDur;
  }
}

export function createBug(kind: BugKind, scale = 1, light = true) {
  return new BugCharacter(kind, { scale, light });
}
