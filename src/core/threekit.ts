import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export { RoundedBoxGeometry };

export const OUTLINE = 0x4c3358;

let gradientMap: THREE.DataTexture | null = null;
export function toonGradient() {
  if (!gradientMap) {
    const data = new Uint8Array([52, 118, 190, 255]);
    gradientMap = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
    gradientMap.minFilter = THREE.NearestFilter;
    gradientMap.magFilter = THREE.NearestFilter;
    gradientMap.generateMipmaps = false;
    gradientMap.needsUpdate = true;
  }
  return gradientMap;
}

export interface ToonOptions {
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

export function toon(color: THREE.ColorRepresentation, opts: ToonOptions = {}) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: toonGradient(),
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
}

export function basic(color: THREE.ColorRepresentation, opts: { transparent?: boolean; opacity?: number; side?: THREE.Side } = {}) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: !opts.transparent,
  });
}

export function addOutline(mesh: THREE.Mesh, thickness = 1.06, color = OUTLINE) {
  const outline = new THREE.Mesh(
    mesh.geometry,
    new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }),
  );
  outline.scale.setScalar(thickness);
  outline.renderOrder = -1;
  mesh.add(outline);
  return outline;
}

export function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  outline = false,
) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  if (outline) addOutline(m);
  return m;
}

let glowTex: THREE.CanvasTexture | null = null;
export function glowTexture() {
  if (!glowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,0.82)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.26)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    glowTex = new THREE.CanvasTexture(c);
    glowTex.colorSpace = THREE.SRGBColorSpace;
  }
  return glowTex;
}

let starTex: THREE.CanvasTexture | null = null;
export function starTexture() {
  if (!starTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.translate(64, 64);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? 62 : 15;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    starTex = new THREE.CanvasTexture(c);
    starTex.colorSpace = THREE.SRGBColorSpace;
  }
  return starTex;
}

export function glowSprite(color: THREE.ColorRepresentation, size = 2, opacity = 0.8) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(),
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}

export function starSprite(color: THREE.ColorRepresentation, size = 1, opacity = 1) {
  const mat = new THREE.SpriteMaterial({
    map: starTexture(),
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}

let cloudTex: THREE.CanvasTexture | null = null;
export function cloudTexture() {
  if (!cloudTex) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const blobs = [
      [140, 150, 82],
      [230, 118, 100],
      [330, 135, 78],
      [400, 160, 58],
      [260, 175, 85],
      [180, 180, 62],
    ];
    for (const [x, y, r] of blobs) {
      const g = ctx.createRadialGradient(x, y - 12, r * 0.1, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(255,245,255,0.82)');
      g.addColorStop(1, 'rgba(255,235,250,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    cloudTex = new THREE.CanvasTexture(c);
    cloudTex.colorSpace = THREE.SRGBColorSpace;
  }
  return cloudTex;
}

export function cloudSprite(opacity = 0.85) {
  const mat = new THREE.SpriteMaterial({
    map: cloudTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  return new THREE.Sprite(mat);
}

/** GPU point particles for sparkle bursts, shared across scenes. */
export class SparkleBurst {
  points: THREE.Points;
  private max: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private gravity: Float32Array;
  private cursor = 0;
  private geo: THREE.BufferGeometry;

  constructor(max = 500) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.gravity = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 1 } },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        varying float vAlpha;
        varying vec3 vColor;
        uniform float uScale;
        void main() {
          vAlpha = aAlpha;
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale * (320.0 / max(0.5, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float core = smoothstep(0.5, 0.0, d);
          float sparkle = pow(core, 2.2);
          gl_FragColor = vec4(vColor * (0.8 + sparkle * 1.8), vAlpha * core);
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  spawn(
    position: THREE.Vector3,
    color: THREE.ColorRepresentation | THREE.Color,
    count = 22,
    opts: { speed?: number; gravity?: number; size?: number; life?: number; spread?: number } = {},
  ) {
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    const speed = opts.speed ?? 2.4;
    const gravity = opts.gravity ?? -2.2;
    const baseSize = opts.size ?? 0.35;
    const life = opts.life ?? 1.1;
    const spread = opts.spread ?? 0.1;
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const dir = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 1.8 - 0.2, Math.random() * 2 - 1).normalize();
      const sp = speed * (0.25 + Math.random() * 0.9);
      this.pos[i * 3] = position.x + (Math.random() - 0.5) * spread;
      this.pos[i * 3 + 1] = position.y + (Math.random() - 0.5) * spread;
      this.pos[i * 3 + 2] = position.z + (Math.random() - 0.5) * spread;
      this.vel[i * 3] = dir.x * sp;
      this.vel[i * 3 + 1] = Math.abs(dir.y) * sp + 0.6;
      this.vel[i * 3 + 2] = dir.z * sp;
      this.col[i * 3] = c.r;
      this.col[i * 3 + 1] = c.g;
      this.col[i * 3 + 2] = c.b;
      this.size[i] = baseSize * (0.5 + Math.random());
      this.life[i] = this.maxLife[i] = life * (0.6 + Math.random() * 0.7);
      this.gravity[i] = gravity;
      this.alpha[i] = 1;
    }
  }

  update(dt: number) {
    const { pos, vel, life, maxLife, alpha } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        pos[i * 3 + 1] = -999;
        alpha[i] = 0;
        continue;
      }
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      vel[i * 3 + 1] += this.gravity[i] * dt;
      vel[i * 3] *= 1 - dt * 1.4;
      vel[i * 3 + 2] *= 1 - dt * 1.4;
      const k = life[i] / maxLife[i];
      alpha[i] = Math.min(1, k * 1.8);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
  }

  setScale(s: number) {
    (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = s;
  }
}

/** Drifting soft pollen / firefly motes. */
export function createMotes(count: number, color: number, size: number, spread: number, height: number, opacity = 0.7) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = Math.random() * height;
    positions[i * 3 + 2] = (Math.random() - 0.5) * spread;
    seeds[i] = Math.random() * 100;
    sizes[i] = 0.4 + Math.random() * 0.9;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uHeight: { value: height },
    },
    vertexShader: `
      attribute float aSeed;
      attribute float aSize;
      uniform float uTime;
      uniform float uHeight;
      varying float vTwinkle;
      void main() {
        vec3 p = position;
        float t = uTime + aSeed;
        p.x += sin(t * 0.23) * 0.9;
        p.y = mod(p.y + t * 0.07, uHeight);
        p.z += cos(t * 0.17) * 0.9;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * (${size.toFixed(2)}) * (300.0 / max(0.5, -mv.z));
        gl_Position = projectionMatrix * mv;
        vTwinkle = 0.45 + 0.55 * sin(t * 1.7) * sin(t * 0.6 + 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vTwinkle;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(uColor, a * uOpacity * (0.5 + vTwinkle * 0.6));
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  (points as THREE.Points & { tick?: (t: number) => void }).tick = (t: number) => {
    mat.uniforms.uTime.value = t;
  };
  return points;
}

export interface GradeOptions {
  strength?: number;
  radius?: number;
  threshold?: number;
  vignette?: number;
  saturation?: number;
}

export function createComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  opts: GradeOptions = {},
) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(size.x, size.y);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(size.x, size.y),
    opts.strength ?? 0.55,
    opts.radius ?? 0.6,
    opts.threshold ?? 0.8,
  );
  composer.addPass(bloom);
  const grade = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uVignette: { value: opts.vignette ?? 0.22 },
      uSaturation: { value: opts.saturation ?? 1.04 },
      uTime: { value: 0 },
      uWarm: { value: 0.02 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uVignette;
      uniform float uSaturation;
      uniform float uTime;
      uniform float uWarm;
      varying vec2 vUv;
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        float l = dot(c.rgb, vec3(0.2126,0.7152,0.0722));
        c.rgb = mix(vec3(l), c.rgb, uSaturation);
        c.rgb *= 1.0 + uWarm;
        c.rgb.b *= 1.0 - uWarm * 0.5;
        vec2 d = vUv - 0.5;
        float vig = smoothstep(0.85, 0.25, dot(d,d) * 1.9);
        c.rgb *= mix(1.0, vig, uVignette);
        gl_FragColor = c;
      }`,
  });
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  return { composer, bloom, grade };
}

/**
 * 将静态小装饰合并成少量网格，显著减少 iPad 上的 draw call。
 *
 * 只处理不透明、非交互、非动画的普通 Mesh；带有 userData.update /
 * userData.baseY / userData.dynamic 的节点会连同其子树被跳过。
 * 传入的 skip 中的对象（例如会旋转或缩放的整组）也会被跳过。
 */
export function mergeStaticMeshes(
  root: THREE.Object3D,
  opts: { skip?: Iterable<THREE.Object3D> } = {},
) {
  const skip = new Set(opts.skip ?? []);
  root.updateWorldMatrix(true, true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
  });
  const before = meshes.length;
  if (before < 2) return { before, after: before, groups: 0 };

  const isAnimated = (mesh: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = mesh; p && p !== root; p = p.parent) {
      const d = p.userData as Record<string, unknown>;
      if (skip.has(p) || d.dynamic === true || typeof d.update === 'function' || d.baseY !== undefined) {
        return true;
      }
    }
    return false;
  };

  interface Group {
    meshes: THREE.Mesh[];
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    useVertexColor: boolean;
  }
  const groups = new Map<string, Group>();

  for (const m of meshes) {
    if (isAnimated(m)) continue;
    const mat = m.material;
    if (Array.isArray(mat)) continue;
    if (
      !mat ||
      (!(mat as THREE.MeshToonMaterial).isMeshToonMaterial &&
        !(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial &&
        !(mat as THREE.MeshBasicMaterial).isMeshBasicMaterial)
    ) {
      continue;
    }
    if (mat.transparent || mat.opacity < 0.999 || mat.depthWrite === false) continue;
    if (mat.blending !== THREE.NormalBlending) continue;
    const g = m.geometry;
    if (!g || !g.attributes.position) continue;
    if (Object.keys(g.morphAttributes).length > 0) continue;
    if (!m.visible) continue;

    const mm = mat as THREE.Material & {
      color?: THREE.Color;
      emissive?: THREE.Color;
      emissiveIntensity?: number;
      map?: THREE.Texture;
      gradientMap?: THREE.Texture;
      alphaMap?: THREE.Texture;
      emissiveMap?: THREE.Texture;
      normalMap?: THREE.Texture;
      roughnessMap?: THREE.Texture;
      metalnessMap?: THREE.Texture;
      aoMap?: THREE.Texture;
      lightMap?: THREE.Texture;
      envMap?: THREE.Texture;
      vertexColors?: boolean;
      flatShading?: boolean;
      fog?: boolean;
      toneMapped?: boolean;
      roughness?: number;
      metalness?: number;
    };
    // 把材质颜色烘焙进顶点色，这样颜色不同的花草也能合并到同一次 draw call。
    // 已有顶点色或没有 color 的材质保持原样分组。
    const useVertexColor = !!mm.color && !mm.vertexColors;
    const attrNames = Object.keys(g.attributes);
    if (useVertexColor) attrNames.push('color');
    const attrs = [...new Set(attrNames)].sort().join(',');
    const key = [
      mat.type,
      useVertexColor ? 'vc' : mm.color?.getHexString() ?? '',
      mm.emissive?.getHexString() ?? '',
      mm.emissiveIntensity ?? '',
      mm.roughness ?? '',
      mm.metalness ?? '',
      mat.side,
      mat.opacity,
      mat.alphaTest,
      mat.depthTest ? 1 : 0,
      mat.depthWrite ? 1 : 0,
      mat.blending,
      mm.vertexColors ? 1 : 0,
      mm.flatShading ? 1 : 0,
      mm.fog === false ? 0 : 1,
      mm.toneMapped === false ? 0 : 1,
      mm.map?.uuid ?? '',
      mm.gradientMap?.uuid ?? '',
      mm.alphaMap?.uuid ?? '',
      mm.emissiveMap?.uuid ?? '',
      mm.normalMap?.uuid ?? '',
      mm.roughnessMap?.uuid ?? '',
      mm.metalnessMap?.uuid ?? '',
      mm.aoMap?.uuid ?? '',
      mm.lightMap?.uuid ?? '',
      mm.envMap?.uuid ?? '',
      m.castShadow ? 1 : 0,
      m.receiveShadow ? 1 : 0,
      g.index ? 'i' : 'n',
      attrs,
    ].join('|');

    let group = groups.get(key);
    if (!group) {
      group = {
        meshes: [],
        material: mat,
        castShadow: m.castShadow,
        receiveShadow: m.receiveShadow,
        useVertexColor,
      };
      groups.set(key, group);
    }
    group.meshes.push(m);
  }

  let mergedGroups = 0;

  for (const group of groups.values()) {
    if (group.meshes.length < 2) continue;
    const geometries: THREE.BufferGeometry[] = [];
    for (const m of group.meshes) {
      const g = m.geometry.clone();
      const local = new THREE.Matrix4().multiplyMatrices(rootInv, m.matrixWorld);
      g.applyMatrix4(local);
      g.clearGroups();
      if (group.useVertexColor) {
        const color = (m.material as THREE.MeshToonMaterial).color;
        const count = g.attributes.position.count;
        const arr = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          arr[i * 3] = color.r;
          arr[i * 3 + 1] = color.g;
          arr[i * 3 + 2] = color.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      geometries.push(g);
    }
    let merged: THREE.BufferGeometry | null = null;
    try {
      merged = mergeGeometries(geometries, false);
    } catch {
      merged = null;
    }
    geometries.forEach((g) => g.dispose());
    if (!merged) continue;

    let mergedMaterial = group.material;
    if (group.useVertexColor) {
      const cloned = group.material.clone() as THREE.MeshToonMaterial;
      cloned.color.setRGB(1, 1, 1);
      cloned.vertexColors = true;
      cloned.needsUpdate = true;
      mergedMaterial = cloned;
    }

    const mergedMesh = new THREE.Mesh(merged, mergedMaterial);
    mergedMesh.name = 'merged-static';
    mergedMesh.castShadow = group.castShadow;
    mergedMesh.receiveShadow = group.receiveShadow;
    mergedMesh.matrixAutoUpdate = false;
    root.add(mergedMesh);
    mergedGroups++;

    // 不销毁被替换的材质/几何体：它们可能同时被合并组之外的对象引用，
    // 误销毁会在 iPad 上表现为某些部件突然变黑或消失。这些资源在首次渲染前
    // 就被合并，尚未上传 GPU，交给 GC 即可。
    for (const m of group.meshes) m.removeFromParent();
  }

  root.updateMatrixWorld(true);
  let after = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) after++;
  });
  return { before, after, groups: mergedGroups };
}

/** 在 DPR / 窗口尺寸变化后同步 composer 与 bloom 的尺寸。 */
export function resizeComposer(
  composer: EffectComposer,
  bloom: UnrealBloomPass,
  stage: { dpr: number; bloomScale: number },
  w: number,
  h: number,
) {
  composer.setPixelRatio(stage.dpr);
  composer.setSize(w, h);
  bloom.setSize(
    Math.max(1, Math.round(w * stage.bloomScale)),
    Math.max(1, Math.round(h * stage.bloomScale)),
  );
}

export function disposeScene(scene: THREE.Scene) {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  const textures = new Set<THREE.Texture>();
  scene.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) geometries.add(m.geometry);
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat) {
      const list = Array.isArray(mat) ? mat : [mat];
      for (const mm of list) {
        materials.add(mm);
        for (const key of Object.keys(mm)) {
          const val = (mm as unknown as Record<string, unknown>)[key];
          if (val instanceof THREE.Texture) textures.add(val);
        }
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());
  scene.clear();
}
