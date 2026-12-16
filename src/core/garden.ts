import * as THREE from 'three';
import { RoundedBoxGeometry, addOutline, cloudSprite, glowSprite, mesh, starSprite, toon } from './threekit';

export const PALETTE = {
  grass: 0x88d992,
  grassDark: 0x63bd7c,
  grassLight: 0xb9eca3,
  soil: 0xc08260,
  soilDark: 0x965c46,
  wood: 0xc08a5f,
  woodDark: 0x8c5b41,
  cream: 0xfff3d6,
  pink: 0xff9ec7,
  deepPink: 0xff7aa8,
  coral: 0xff9f80,
  peach: 0xffc49b,
  lavender: 0xc3a5ff,
  purple: 0x9c7ce0,
  yellow: 0xffdd78,
  honey: 0xffbf4a,
  mint: 0x9fe8cf,
  sky: 0xa9e8ff,
  blue: 0x7fc8ff,
  white: 0xfffaef,
};

export interface SkyHandle {
  mesh: THREE.Mesh;
  setNight: (k: number) => void;
  stars: THREE.Points;
}

export function createSky(
  scene: THREE.Scene,
  opts: {
    top?: number;
    horizon?: number;
    bottom?: number;
    sun?: number;
    sunDir?: THREE.Vector3;
    nightTop?: number;
    nightHorizon?: number;
    showStars?: boolean;
  } = {},
): SkyHandle {
  const top = new THREE.Color(opts.top ?? 0x8fd4ff);
  const horizon = new THREE.Color(opts.horizon ?? 0xffe4ef);
  const bottom = new THREE.Color(opts.bottom ?? 0xffd9cf);
  const sun = new THREE.Color(opts.sun ?? 0xfff5c8);
  const nightTop = new THREE.Color(opts.nightTop ?? 0x171b3f);
  const nightHorizon = new THREE.Color(opts.nightHorizon ?? 0x4b3f75);
  const sunDir = (opts.sunDir ?? new THREE.Vector3(-0.4, 0.35, -0.8)).normalize();

  const geo = new THREE.SphereGeometry(180, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: top.clone() },
      uHorizon: { value: horizon.clone() },
      uBottom: { value: bottom.clone() },
      uSun: { value: sun.clone() },
      uSunDir: { value: sunDir },
      uNight: { value: 0 },
      uNightTop: { value: nightTop },
      uNightHorizon: { value: nightHorizon },
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uTop, uHorizon, uBottom, uSun, uNightTop, uNightHorizon;
      uniform vec3 uSunDir;
      uniform float uNight;
      varying vec3 vDir;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){
        vec3 day = mix(uHorizon, uTop, smoothstep(0.0, 0.62, vDir.y));
        day = mix(uBottom, day, smoothstep(-0.35, 0.02, vDir.y));
        vec3 night = mix(uNightHorizon, uNightTop, smoothstep(-0.1, 0.55, vDir.y));
        vec3 col = mix(day, night, uNight);
        float sd = max(dot(vDir, uSunDir), 0.0);
        vec3 sunGlow = uSun * (pow(sd, 240.0) * 1.7 + pow(sd, 12.0) * 0.13);
        col += sunGlow * (1.0 - uNight * 0.85);
        vec3 moonDir = normalize(vec3(0.35, 0.42, 0.55));
        float md = max(dot(vDir, moonDir), 0.0);
        col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.9992, 0.9997, md) * 0.9 + pow(md, 60.0) * 0.08) * uNight;
        vec3 cell = floor(vDir * 340.0);
        float star = step(0.9975, hash(cell));
        col += vec3(0.9, 0.9, 1.0) * star * uNight * smoothstep(0.0, 0.25, vDir.y) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  scene.add(sky);

  // Stars as soft sprites add a little extra magic.
  const starCount = opts.showStars === false ? 0 : 90;
  const starGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(starCount * 3);
  const starSeeds = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const h = 0.15 + Math.random() * 0.8;
    const r = Math.sqrt(1 - h * h) * 150;
    starPos[i * 3] = Math.cos(a) * r;
    starPos[i * 3 + 1] = h * 150;
    starPos[i * 3 + 2] = Math.sin(a) * r;
    starSeeds[i] = Math.random() * 10;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aSeed', new THREE.BufferAttribute(starSeeds, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uNight: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `
      attribute float aSeed; varying float vAlpha; varying float vSeed;
      uniform float uNight; uniform float uTime;
      void main(){
        vSeed = aSeed;
        vAlpha = uNight;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (2.0 + sin(uTime * 1.7 + aSeed) * 0.9) * (180.0 / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vAlpha; varying float vSeed;
      void main(){
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if(d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d) * vAlpha;
        gl_FragColor = vec4(vec3(1.0, 0.96, 0.85), a);
      }`,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  let currentNight = 0;
  const setNight = (k: number) => {
    currentNight = k;
    mat.uniforms.uNight.value = k;
    starMat.uniforms.uNight.value = k;
  };
  const updateStars = (t: number) => {
    starMat.uniforms.uTime.value = t;
  };
  (stars as THREE.Points & { __update?: (t: number) => void }).__update = updateStars;
  (stars as THREE.Points & { __getNight?: () => number }).__getNight = () => currentNight;
  return { mesh: sky, setNight, stars };
}

export function createClouds(count = 8, radius = 55, height = 22) {
  const group = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const cloud = cloudSprite(0.26 + Math.random() * 0.22);
    const a = Math.random() * Math.PI * 2;
    const r = radius * (0.6 + Math.random() * 0.6);
    cloud.position.set(Math.cos(a) * r, height + Math.random() * 14, Math.sin(a) * r * 0.9 - 8);
    const scale = 10 + Math.random() * 16;
    cloud.scale.set(scale, scale * 0.48, 1);
    group.add(cloud);
  }
  group.userData.update = (t: number) => {
    group.children.forEach((c, i) => {
      c.position.x += Math.sin(t * 0.02 + i) * 0.002;
    });
  };
  return group;
}

export function createRainbow(position = new THREE.Vector3(-30, 4, -60), scale = 1, opacity = 0.32) {
  const group = new THREE.Group();
  const colors = [0xff9ec7, 0xffc49b, 0xffe88f, 0xa9edb2, 0x9ed8ff, 0xb7a6ff, 0xffabdf];
  colors.forEach((c, i) => {
    const radius = 16 + i * 0.8;
    const geo = new THREE.TorusGeometry(radius, 0.38, 8, 80, Math.PI);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false }));
    m.position.y = 0;
    group.add(m);
  });
  group.position.copy(position);
  group.scale.setScalar(scale);
  group.rotation.y = 0.35;
  group.rotation.z = 0.08;
  return group;
}

export function createFlower(opts: {
  color?: number;
  center?: number;
  stemColor?: number;
  height?: number;
  petalCount?: number;
  size?: number;
  bell?: boolean;
  sparkle?: boolean;
} = {}) {
  const {
    color = PALETTE.pink,
    center = PALETTE.yellow,
    stemColor = 0x6fbf73,
    height = 1.6,
    petalCount = 6,
    size = 0.5,
    bell = false,
    sparkle = false,
  } = opts;
  const group = new THREE.Group();
  const stem = mesh(new THREE.CylinderGeometry(0.035, 0.055, height, 6), toon(stemColor));
  stem.position.y = height / 2;
  group.add(stem);

  // leaf
  const leaf = mesh(new THREE.SphereGeometry(0.24, 12, 8), toon(stemColor));
  leaf.scale.set(0.6, 0.12, 1.15);
  leaf.position.set(0.15, height * 0.42, 0);
  leaf.rotation.z = -0.5;
  group.add(leaf);

  const head = new THREE.Group();
  head.position.y = height;
  if (bell) {
    const cup = mesh(new THREE.SphereGeometry(size, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), toon(color));
    cup.rotation.x = Math.PI;
    cup.position.y = -size * 0.2;
    head.add(cup);
    const rim = mesh(new THREE.TorusGeometry(size * 0.94, size * 0.09, 8, 22), toon(center));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = -size * 0.72;
    head.add(rim);
    const stamen = mesh(new THREE.SphereGeometry(size * 0.2, 10, 8), toon(center, { emissive: center, emissiveIntensity: 0.6 }));
    stamen.position.y = -size * 0.6;
    head.add(stamen);
  } else {
    for (let i = 0; i < petalCount; i++) {
      const a = (i / petalCount) * Math.PI * 2;
      const petal = mesh(new THREE.SphereGeometry(size * 0.5, 14, 10), toon(color));
      petal.scale.set(0.75, 0.28, 1.35);
      petal.position.set(Math.cos(a) * size * 0.66, 0, Math.sin(a) * size * 0.66);
      petal.rotation.y = -a;
      petal.rotation.x = 0.32;
      petal.castShadow = true;
      head.add(petal);
    }
    const heart = mesh(new THREE.SphereGeometry(size * 0.38, 16, 12), toon(center, { emissive: center, emissiveIntensity: 0.25 }));
    heart.scale.y = 0.6;
    heart.position.y = size * 0.14;
    head.add(heart);
  }
  group.add(head);
  if (sparkle) {
    const spark = starSprite(0xfff2b8, size * 1.5, 0.6);
    spark.position.y = height + size * 0.5;
    group.add(spark);
    group.userData.spark = spark;
  }
  group.userData.head = head;
  group.userData.height = height;
  return group;
}

export function createMushroom(scale = 1, capColor = 0xff8d87, spot = true) {
  const group = new THREE.Group();
  const stem = mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.7, 12), toon(0xfff0d4));
  stem.position.y = 0.35;
  group.add(stem);
  const cap = mesh(new THREE.SphereGeometry(0.55, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), toon(capColor));
  cap.scale.y = 0.8;
  cap.position.y = 0.68;
  cap.castShadow = true;
  group.add(cap);
  const rim = mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 26), toon(0xfff0d4));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.65;
  group.add(rim);
  if (spot) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const s = mesh(new THREE.SphereGeometry(0.08, 10, 8), toon(0xfffaf0));
      s.scale.y = 0.35;
      s.position.set(Math.cos(a) * 0.33, 0.82 + Math.sin(a * 2) * 0.05, Math.sin(a) * 0.33);
      group.add(s);
    }
  }
  const glow = glowSprite(0xffd9c2, 1.1, 0.12);
  glow.position.y = 0.62;
  group.add(glow);
  group.scale.setScalar(scale);
  return group;
}

export function createTree(opts: { height?: number; foliage?: number; scale?: number; lanterns?: boolean; fruit?: boolean } = {}) {
  const { height = 3.4, foliage = 0x8fd18a, scale = 1, lanterns = false, fruit = false } = opts;
  const group = new THREE.Group();
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.16, height * 0.36, 0.05),
    new THREE.Vector3(-0.12, height * 0.68, 0),
    new THREE.Vector3(0.08, height, -0.04),
  ]);
  const trunk = mesh(new THREE.TubeGeometry(trunkCurve, 18, 0.28, 9, false), toon(PALETTE.wood));
  trunk.castShadow = true;
  group.add(trunk);
  const trunkTop = trunkCurve.getPoint(0.55);
  const branch = mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        trunkTop.clone(),
        trunkTop.clone().add(new THREE.Vector3(0.7, 0.35, 0.2)),
        trunkTop.clone().add(new THREE.Vector3(1.2, 0.7, 0.1)),
      ]),
      10,
      0.13,
      7,
      false,
    ),
    toon(PALETTE.wood),
  );
  group.add(branch);

  const blobs: [number, number, number, number][] = [
    [0, height + 0.25, 0, 1.5],
    [-1.05, height - 0.1, 0.1, 1.05],
    [1.05, height - 0.05, 0.15, 1.1],
    [0.2, height + 0.65, -0.5, 0.85],
    [0.45, height - 0.35, 1.0, 0.8],
    [-0.55, height + 0.35, 0.8, 0.7],
  ];
  const leafMats = [toon(foliage), toon(new THREE.Color(foliage).offsetHSL(0.02, 0.05, 0.08)), toon(new THREE.Color(foliage).offsetHSL(-0.03, 0, -0.05))];
  blobs.forEach(([x, y, z, r], i) => {
    const leaf = mesh(new THREE.IcosahedronGeometry(r, 1), leafMats[i % 3]);
    leaf.position.set(x, y, z);
    leaf.scale.y = 0.82;
    leaf.rotation.set(Math.random(), Math.random(), Math.random());
    leaf.castShadow = true;
    group.add(leaf);
  });
  if (lanterns) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const l = createLantern(0.24, i % 2 ? 0xffc978 : 0xffb2c6);
      l.position.set(Math.cos(a) * 1.5, height - 0.8, Math.sin(a) * 1.4);
      group.add(l);
    }
  }
  if (fruit) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const f = mesh(new THREE.SphereGeometry(0.1, 10, 8), toon(0xff7f88));
      f.position.set(Math.cos(a) * 1.25, height - 0.6 + Math.sin(i) * 0.4, Math.sin(a) * 1.2);
      group.add(f);
    }
  }
  group.scale.setScalar(scale);
  return group;
}

export function createLilyPad(radius = 0.9, color = 0x83d98f, flowerColor: number | null = 0xffb2d1) {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  const notch = 0.32;
  shape.absarc(0, 0, radius, notch, Math.PI * 2 - notch, false);
  shape.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.03, bevelSegments: 2 });
  const pad = new THREE.Mesh(geo, toon(color));
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0;
  pad.castShadow = true;
  pad.receiveShadow = true;
  group.add(pad);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.03, 0.025, 6, 48, Math.PI * 2 - notch * 2), toon(0x5fbe83));
  rim.rotation.x = Math.PI / 2;
  rim.rotation.z = notch;
  rim.position.y = 0.04;
  group.add(rim);
  if (flowerColor) {
    const fl = createFlower({ color: flowerColor, height: 0.35, size: 0.3, petalCount: 7 });
    fl.position.set(radius * 0.18, 0.06, -radius * 0.2);
    group.add(fl);
  }
  return group;
}

export function createGrassTuft(color = 0x78cf8f, height = 0.45, blades = 3) {
  const group = new THREE.Group();
  for (let i = 0; i < blades; i++) {
    const blade = mesh(new THREE.ConeGeometry(0.045, height, 4), toon(color));
    const a = (i / blades) * Math.PI * 2;
    blade.position.set(Math.cos(a) * 0.06, height / 2, Math.sin(a) * 0.06);
    blade.rotation.z = Math.cos(a) * 0.3;
    blade.rotation.x = Math.sin(a) * 0.3;
    group.add(blade);
  }
  return group;
}

export function createSteppingStone(radius = 0.6, color = 0xfff0d2) {
  const geo = new THREE.CylinderGeometry(radius, radius * 1.05, 0.12, 12);
  const m = mesh(geo, toon(color));
  m.position.y = 0.02;
  m.scale.z = 0.8;
  return m;
}

export function createFence(length = 4, color = 0xfff0d6) {
  const group = new THREE.Group();
  const count = Math.max(2, Math.round(length / 1.1) + 1);
  for (let i = 0; i < count; i++) {
    const post = mesh(new RoundedBoxGeometry(0.16, 0.9, 0.16, 2, 0.06), toon(color));
    post.position.set(-length / 2 + (i / (count - 1)) * length, 0.45, 0);
    post.castShadow = true;
    group.add(post);
    const cap = mesh(new THREE.SphereGeometry(0.13, 12, 8), toon(0xffc7d8));
    cap.position.set(post.position.x, 0.94, 0);
    group.add(cap);
  }
  for (const y of [0.32, 0.66]) {
    const rail = mesh(new THREE.CylinderGeometry(0.05, 0.05, length, 6), toon(0xffe0bf));
    rail.rotation.z = Math.PI / 2;
    rail.position.y = y;
    group.add(rail);
  }
  return group;
}

export function createLantern(scale = 1, color = 0xffc978, light = false) {
  const group = new THREE.Group();
  const top = mesh(new THREE.ConeGeometry(0.24, 0.16, 6), toon(0x8f624a));
  top.position.y = 0.3;
  group.add(top);
  const body = mesh(new THREE.SphereGeometry(0.24, 14, 10), toon(color, { emissive: color, emissiveIntensity: 0.85 }));
  body.scale.y = 1.25;
  group.add(body);
  const bottom = mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.06, 8), toon(0x8f624a));
  bottom.position.y = -0.3;
  group.add(bottom);
  const loop = mesh(new THREE.TorusGeometry(0.07, 0.018, 5, 12), toon(0x8f624a));
  loop.position.y = 0.4;
  group.add(loop);
  group.add(glowSprite(color, 1.3, 0.55));
  if (light) {
    const pl = new THREE.PointLight(color, 1.6, 4.2, 2);
    pl.position.y = 0.05;
    group.add(pl);
  }
  group.scale.setScalar(scale);
  return group;
}

export function createHopperPads(scene: THREE.Scene, count = 20) {
  // helper for the hopping game returns a curve path; actual pads are built by that game
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    points.push(new THREE.Vector3(Math.sin(t * Math.PI * 3.1) * 3.4 * (0.4 + t * 0.6), Math.sin(t * Math.PI * 4) * 0.35, -t * 34));
  }
  return new THREE.CatmullRomCurve3(points);
}

export function createBunting(from: THREE.Vector3, to: THREE.Vector3, count = 10) {
  const group = new THREE.Group();
  const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, -0.6, 0));
  const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
  const colors = [0xff9ec7, 0xffd166, 0x9fe8cf, 0x9ed8ff, 0xc3a5ff];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const p = curve.getPoint(t);
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 3), toon(colors[i % colors.length], { side: THREE.DoubleSide }));
    flag.position.copy(p);
    flag.rotation.z = Math.PI;
    flag.rotation.y = Math.PI / 2;
    group.add(flag);
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(40));
  group.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: 0.7 })));
  return group;
}

export function createBalloon(color = 0xff9ec7, scale = 1) {
  const group = new THREE.Group();
  const balloon = mesh(new THREE.SphereGeometry(0.5, 18, 14), toon(color));
  balloon.scale.y = 1.18;
  balloon.position.y = 1;
  group.add(balloon);
  const knot = mesh(new THREE.ConeGeometry(0.09, 0.16, 6), toon(color));
  knot.position.y = 0.4;
  knot.rotation.z = Math.PI;
  group.add(knot);
  const basket = mesh(new RoundedBoxGeometry(0.3, 0.24, 0.3, 2, 0.05), toon(PALETTE.wood));
  basket.position.y = -0.5;
  group.add(basket);
  const stringMat = new THREE.LineBasicMaterial({ color: 0x9d7a5f });
  for (const [x, z] of [
    [-0.12, -0.12],
    [0.12, -0.12],
    [-0.12, 0.12],
    [0.12, 0.12],
  ]) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, -0.38, z), new THREE.Vector3(x * 0.4, 0.42, z * 0.4)]);
    group.add(new THREE.Line(geo, stringMat));
  }
  group.scale.setScalar(scale);
  return group;
}

export function createDistantIsland(scale = 1) {
  const group = new THREE.Group();
  const rock = mesh(new THREE.ConeGeometry(3.4, 4.6, 14, 1), toon(0xa98974));
  rock.rotation.x = Math.PI;
  rock.position.y = -2.3;
  group.add(rock);
  const top = mesh(new THREE.CylinderGeometry(3.5, 3.5, 0.4, 24), toon(PALETTE.grass));
  group.add(top);
  const tree = createTree({ height: 2.2, scale: 0.8 });
  tree.position.y = 0.2;
  group.add(tree);
  const fl = createFlower({ color: 0xffb2d1, height: 1, size: 0.35 });
  fl.position.set(1.8, 0.2, 1);
  group.add(fl);
  const glow = glowSprite(0xfff1c8, 5, 0.1);
  glow.position.y = 1;
  group.add(glow);
  group.scale.setScalar(scale);
  return group;
}

export function createPond(radius = 5) {
  const group = new THREE.Group();
  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uColorA: { value: new THREE.Color(0x8fe6f2) }, uColorB: { value: new THREE.Color(0x62b9e8) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uColorA; uniform vec3 uColorB; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1))) * 43758.5); }
      void main(){
        float n = sin(vUv.x * 26.0 + uTime * 1.3) * 0.5 + sin(vUv.y * 34.0 - uTime * 1.1) * 0.5;
        vec3 col = mix(uColorA, uColorB, 0.5 + n * 0.12);
        vec2 c = vUv - 0.5;
        float edge = smoothstep(0.5, 0.4, length(c));
        float glint = smoothstep(0.97, 1.0, sin((vUv.x + vUv.y) * 90.0 + uTime * 2.0)) * 0.18;
        gl_FragColor = vec4(col + glint, 0.82 * edge);
      }`,
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.03;
  group.add(water);
  for (let i = 0; i < 7; i++) {
    const stone = createSteppingStone(0.28 + Math.random() * 0.22, 0xe2d7c2);
    const a = Math.random() * Math.PI * 2;
    const r = radius * (0.3 + Math.random() * 0.6);
    stone.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r);
    stone.scale.setScalar(0.5 + Math.random() * 0.5);
    group.add(stone);
  }
  group.userData.update = (t: number) => {
    waterMat.uniforms.uTime.value = t;
  };
  return group;
}

export function createWindmill(scale = 1) {
  const group = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(0.35, 0.55, 1.8, 8), toon(0xfff0d8));
  base.position.y = 0.9;
  group.add(base);
  const roof = mesh(new THREE.ConeGeometry(0.55, 0.6, 8), toon(0xff9ec7));
  roof.position.y = 1.95;
  group.add(roof);
  const blades = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const b = mesh(new THREE.BoxGeometry(0.12, 1.1, 0.04), toon(0xfff7e6));
    b.position.y = 0.55;
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / 4) * Math.PI * 2;
    pivot.add(b);
    blades.add(pivot);
  }
  blades.position.set(0, 1.5, 0.55);
  group.add(blades);
  group.scale.setScalar(scale);
  group.userData.update = (t: number) => {
    blades.rotation.z = t * 0.8;
  };
  return group;
}
