import * as THREE from 'three';
import type { Game } from '../../core/stage';
import type { GameContext } from '../types';
import { createComposer, createMotes, glowSprite, mesh, resizeComposer, SparkleBurst, starSprite, toon } from '../../core/threekit';
import {
  PALETTE,
  createBalloon,
  createClouds,
  createDistantIsland,
  createFlower,
  createGrassTuft,
  createLilyPad,
  createMushroom,
  createSky,
  createTree,
  type SkyHandle,
} from '../../core/garden';
import { createBug, type BugCharacter } from '../../core/bugs';
import { audio } from '../../core/audio';
import { clamp, damp, easeInOutCubic, easeOutBack, easeOutCubic, lerp, rand, wait } from '../../core/utils';
import { icon } from '../../ui/icons';

interface PadInfo {
  group: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  dew: THREE.Group | null;
  index: number;
}

export class HopGame implements Game {
  private ctx: GameContext;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: ReturnType<typeof createComposer>['composer'];
  private bloom: ReturnType<typeof createComposer>['bloom'];
  private sparkles = new SparkleBurst(600);
  private sky: SkyHandle;
  private bug: BugCharacter;
  private pads: PadInfo[] = [];
  private current = 0;
  private jumping = false;
  private queuedHop = false;
  private jumpT = 0;
  private jumpDur = 0.62;
  private jumpFrom = new THREE.Vector3();
  private jumpTo = new THREE.Vector3();
  private yawFrom = 0;
  private yawTo = 0;
  private jumpArc = 2.2;
  private started = false;
  private finished = false;
  private finishing = false;
  private t = 0;
  private dewCount = 0;
  private totalDew = 0;
  private hops = 0;
  private cameraMode: 'attract' | 'follow' | 'finish' = 'attract';
  private cameraShake = 0;
  private waterMat!: THREE.ShaderMaterial;
  private goal!: THREE.Group;
  private goalPetals: THREE.Group[] = [];
  private goalGlow!: THREE.Sprite;
  private nextRing!: THREE.Mesh;
  private nextStar!: THREE.Sprite;
  private dewEl: HTMLElement | null = null;
  private progressEl: HTMLElement | null = null;
  private jumpBtn: HTMLButtonElement;
  private tipEl: HTMLElement;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private waterRings: THREE.Mesh[] = [];
  private motes!: THREE.Points | THREE.Group;
  private ambientUpdaters: ((t: number, dt: number) => void)[] = [];
  private camLook = new THREE.Vector3();
  private keyHandler: (e: KeyboardEvent) => void;
  private pointerHandler: (e: PointerEvent) => void;

  constructor(ctx: GameContext) {
    this.ctx = ctx;
    const { stage } = ctx;
    this.renderer = stage.renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffe2cf, 38, 105);
    this.camera = new THREE.PerspectiveCamera(41, stage.width / stage.height, 0.1, 220);
    this.camera.position.set(6, 7, 13);

    this.sky = createSky(this.scene, {
      top: 0x6ec7ff,
      horizon: 0xffe3cf,
      bottom: 0xffccc3,
      sun: 0xfff4c4,
      sunDir: new THREE.Vector3(-0.3, 0.36, -0.85),
    });
    this.buildLights();
    this.buildWater();
    this.buildScenery();
    this.buildPath();
    this.buildGoal();
    this.bug = createBug('ladybug', 0.94, false);
    this.bug.group.position.copy(this.pads[0].position).add(new THREE.Vector3(0, 0.03, 0));
    this.scene.add(this.bug.group);
    this.bug.group.rotation.y = 0.15;
    this.scene.add(this.sparkles.points);
    this.sparkles.setScale(stage.dpr);

    // next pad indicator
    const ringGeo = new THREE.RingGeometry(1, 1.08, 40);
    this.nextRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfff0a6,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.nextRing.rotation.x = -Math.PI / 2;
    this.scene.add(this.nextRing);
    this.nextStar = starSprite(0xfff2b5, 1.1, 0.85);
    this.scene.add(this.nextStar);
    this.updateNextIndicator(true);

    const { composer, bloom } = createComposer(this.renderer, this.scene, this.camera, {
      strength: 0.48,
      radius: 0.55,
      threshold: 0.95,
      vignette: 0.16,
      saturation: 1.06,
    });
    this.composer = composer;
    this.bloom = bloom;

    // HUD
    const hud = document.createElement('div');
    hud.className = 'hop-hud';
    hud.innerHTML = `
      <button class="hop-jump" type="button" aria-label="跳一跳">
        <span class="hop-jump-hand">${icon('hand', 26)}</span>
        <span>跳!</span>
      </button>
      <div class="hop-tip">点一下屏幕，点点就会跳起来</div>
    `;
    ctx.ui.hudRoot.appendChild(hud);
    this.jumpBtn = hud.querySelector('.hop-jump') as HTMLButtonElement;
    this.tipEl = hud.querySelector('.hop-tip') as HTMLElement;
    this.jumpBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hop();
    });
    this.jumpBtn.style.display = 'none';
    this.tipEl.style.display = 'none';

    this.pointerHandler = (e: PointerEvent) => {
      if (!this.started || this.finished) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      this.hop();
    };
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        if (this.started && !this.finished) this.hop();
      }
    };
    this.renderer.domElement.addEventListener('pointerdown', this.pointerHandler);
    window.addEventListener('keydown', this.keyHandler);

    this.resize(stage.width, stage.height);
    this.updateStat();
  }

  private renderer: THREE.WebGLRenderer;

  start() {
    if (this.started) return;
    this.started = true;
    this.cameraMode = 'follow';
    this.jumpBtn.style.display = '';
    this.tipEl.style.display = '';
    this.ctx.ui.setGameStat(this.statHtml());
    this.hideTipLater();
    audio.sfx('magic');
    this.spawnRing(this.pads[0].position, 0x9ff8e4);
  }

  private hideTipLater() {
    window.setTimeout(() => {
      this.tipEl.classList.add('fade');
    }, 4200);
  }

  private statHtml() {
    return `
      <span class="stat-item"><span class="stat-dew">${icon('leaf', 17)}</span><b id="hop-dew">${this.dewCount}</b><small>/${this.totalDew}</small></span>
      <span class="stat-item"><span class="stat-hop">${icon('sparkle', 16)}</span><b id="hop-progress">${this.current}</b><small>/${this.pads.length - 1}</small></span>
    `;
  }

  private updateStat() {
    this.ctx.ui.setGameStat(this.statHtml());
  }

  private buildLights() {
    const hemi = new THREE.HemisphereLight(0xfff4e9, 0x63c9c2, 0.95);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff3d4, 1.8);
    sun.position.set(-7, 14, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 50;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xaddbff, 0.3);
    fill.position.set(8, 6, -4);
    this.scene.add(fill);
  }

  private buildWater() {
    const geo = new THREE.CircleGeometry(95, 96);
    this.waterMat = new THREE.ShaderMaterial({
      transparent: false,
      uniforms: {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x3fbfd5) },
        uShallow: { value: new THREE.Color(0x9dece2) },
        uSky: { value: new THREE.Color(0xffe6da) },
        uFog: { value: new THREE.Color(0xffe2cf) },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main(){
          vec4 wp = modelMatrix * vec4(position,1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeep, uShallow, uSky, uFog;
        varying vec3 vWorld;
        float wave(vec2 p, float t){
          return sin(p.x * 0.9 + t * 0.9) * 0.5 + sin(p.y * 1.15 - t * 0.7) * 0.5 + sin((p.x + p.y) * 1.7 + t * 1.4) * 0.25;
        }
        void main(){
          vec2 p = vWorld.xz;
          float d = length(p);
          float w = wave(p, uTime);
          float w2 = wave(p * 0.5 + vec2(3.0), uTime * 0.7);
          vec3 col = mix(uDeep, uShallow, smoothstep(0.0, 34.0, d) * 0.7 + w * 0.08);
          col = mix(col, uSky, smoothstep(25.0, 80.0, d) * 0.35);
          float glint = smoothstep(0.86, 0.99, sin(p.x * 2.4 + w * 2.0 + uTime * 1.2) * sin(p.y * 2.1 - uTime * 0.8) * 0.5 + 0.5);
          glint *= smoothstep(5.0, 15.0, d) * smoothstep(80.0, 30.0, d);
          col += vec3(1.0, 0.98, 0.92) * glint * 0.22;
          float fogK = smoothstep(34.0, 100.0, d);
          col = mix(col, uFog, fogK * 0.9);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const water = new THREE.Mesh(geo, this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.3;
    this.scene.add(water);

    // soft reflected clouds on the water
    for (let i = 0; i < 8; i++) {
      const cloud = glowSprite(0xfff4e4, 8 + Math.random() * 8, 0.08);
      cloud.position.set(rand(-30, 30), -0.22, rand(-50, 10));
      cloud.scale.y *= 0.35;
      this.scene.add(cloud);
    }
  }

  private buildScenery() {
    const clouds = createClouds(10, 55, 16);
    clouds.children.forEach((c) => {
      (c as THREE.Sprite).material.opacity = 0.35;
    });
    this.scene.add(clouds);
    this.ambientUpdaters.push((t) => (clouds.userData.update as (t: number) => void)?.(t));

    // far banks
    for (const [x, z, s] of [
      [-30, -55, 2.6],
      [28, -60, 2.2],
      [-48, -25, 2.0],
      [47, -30, 1.8],
    ] as [number, number, number][]) {
      const isle = createDistantIsland(s);
      isle.position.set(x, -2, z);
      this.scene.add(isle);
    }

    // giant reeds and lotuses in the water
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * rand(8, 22);
      const z = rand(-48, 8);
      if (i % 3 === 0) {
        const pad = createLilyPad(rand(1.1, 2.6), i % 2 ? 0x7fd795 : 0x8fe3a2, i % 4 === 0 ? 0xffb2d1 : null);
        pad.position.set(x, 0, z);
        pad.scale.setScalar(1.2 + Math.random() * 0.8);
        this.scene.add(pad);
      } else {
        const reed = new THREE.Group();
        const stalkH = rand(1.8, 3.5);
        const stalk = mesh(new THREE.CylinderGeometry(0.035, 0.06, stalkH, 6), toon(0x62b87d));
        stalk.position.y = stalkH / 2;
        reed.add(stalk);
        const cat = mesh(new THREE.CapsuleGeometry(0.12, 0.4, 3, 8), toon(0x8f5d49));
        cat.position.y = stalkH + 0.12;
        reed.add(cat);
        for (let k = 0; k < 3; k++) {
          const blade = mesh(new THREE.ConeGeometry(0.1, 1.2 + k * 0.3, 4), toon(0x87d58a));
          blade.position.set((k - 1) * 0.18, 0.6, 0);
          blade.rotation.z = (k - 1) * 0.25;
          reed.add(blade);
        }
        reed.position.set(x, 0, z);
        this.scene.add(reed);
      }
    }

    // foreground flowers on islands? floating petals
    for (let i = 0; i < 24; i++) {
      const petal = starSprite(i % 2 ? 0xffd6ea : 0xfff2c2, rand(0.15, 0.35), 0.7);
      petal.position.set(rand(-24, 24), rand(0.3, 7), rand(-45, 10));
      this.scene.add(petal);
      const phase = Math.random() * 20;
      const baseY = petal.position.y;
      this.ambientUpdaters.push((t) => {
        petal.position.y = baseY + Math.sin(t * 0.7 + phase) * 0.35;
        petal.position.x += Math.sin(t * 0.3 + phase) * 0.0008;
      });
    }

    // dragonflies
    for (let i = 0; i < 3; i++) {
      const fly = new THREE.Group();
      const body = mesh(new THREE.CapsuleGeometry(0.04, 0.3, 3, 6), toon(0x6e8bd8));
      body.rotation.z = Math.PI / 2;
      fly.add(body);
      for (const sx of [-1, 1]) {
        const wing = mesh(new THREE.PlaneGeometry(0.5, 0.16), toon(0xd8f4ff, { transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
        wing.position.set(sx * 0.24, 0.05, 0);
        wing.rotation.z = sx * 0.2;
        fly.add(wing);
      }
      const base = new THREE.Vector3(rand(-8, 8), rand(1.5, 3), rand(-25, 2));
      fly.position.copy(base);
      this.scene.add(fly);
      this.ambientUpdaters.push((t) => {
        fly.position.set(
          base.x + Math.sin(t * 0.45 + i * 2) * 3,
          base.y + Math.sin(t * 0.8 + i) * 0.4,
          base.z + Math.cos(t * 0.35 + i * 3) * 2,
        );
        fly.rotation.y = Math.sin(t * 0.45 + i * 2) * 0.8;
      });
    }

    this.motes = createMotesForGame(90, 0xfff0c4, 0.3, 38, 8, 0.65);
    this.scene.add(this.motes);
  }

  private buildPath() {
    let x = 0;
    let z = 4.5;
    const count = 17;
    for (let i = 0; i < count; i++) {
      const isFirst = i === 0;
      const isLast = i === count - 1;
      const radius = isFirst ? 2.1 : isLast ? 2.4 : rand(1.25, 1.65);
      const y = isFirst ? 0.04 : isLast ? 0.05 : Math.min(0.28, 0.05 + Math.sin(i * 0.55) * 0.1);
      const group = new THREE.Group();
      group.position.set(x, y, z);
      const padColor = i % 3 === 0 ? 0x7fd795 : i % 3 === 1 ? 0x8fe3a2 : 0x76cf9e;
      const pad = createLilyPad(radius, padColor, null);
      group.add(pad);
      // subtle rim glow
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.97, 0.025, 5, 40),
        new THREE.MeshBasicMaterial({ color: 0xc9ffe8, transparent: true, opacity: 0.35, depthWrite: false }),
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.07;
      group.add(rim);

      // little flowers on some pads, away from the landing center
      if (!isFirst && !isLast && i % 3 === 0) {
        const f = createFlower({ color: i % 2 ? 0xffc0dc : 0xffe08a, height: 0.4, size: 0.28, petalCount: 6 });
        f.position.set(radius * 0.55, 0.08, radius * 0.2);
        group.add(f);
      }

      let dew: THREE.Group | null = null;
      if (!isFirst && !isLast && (i % 2 === 1 || i === 4)) {
        dew = new THREE.Group();
        const drop = mesh(new THREE.SphereGeometry(0.24, 16, 12), toon(0xd8ffff, { emissive: 0x8ef0ff, emissiveIntensity: 1.2 }));
        drop.scale.set(0.75, 1.15, 0.75);
        drop.position.y = 0.55;
        dew.add(drop);
        const glint = starSprite(0xd8fff6, 0.46, 0.8);
        glint.position.set(0.12, 0.65, 0);
        dew.add(glint);
        dew.add(glowSprite(0x9df3ff, 1.3, 0.4));
        dew.position.set(0, 0, 0);
        group.add(dew);
        this.totalDew++;
      }
      this.scene.add(group);
      this.pads.push({ group, position: new THREE.Vector3(x, y + 0.08, z), radius, dew, index: i });

      if (!isLast) {
        const stepZ = i < 4 ? 2.65 : i < 11 ? 2.8 : 3.0;
        z -= stepZ;
        x = clamp(x + rand(-1.9, 1.9) + Math.sin(i * 0.8) * 0.7, -4.6, 4.6);
      }
    }
    this.pads[this.pads.length - 1].position.y = 0.2;
  }

  private buildGoal() {
    const last = this.pads[this.pads.length - 1];
    const goal = new THREE.Group();
    goal.position.copy(last.position);
    this.scene.add(goal);
    this.goal = goal;

    const center = mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.2, 24), toon(0xffe49a, { emissive: 0xffc95c, emissiveIntensity: 0.4 }));
    center.position.y = 0.05;
    goal.add(center);
    const orb = mesh(new THREE.SphereGeometry(0.5, 20, 14), toon(0xfff2be, { emissive: 0xffdd7a, emissiveIntensity: 1.8 }));
    orb.position.y = 0.55;
    orb.scale.y = 1.2;
    goal.add(orb);
    const orbGlow = glowSprite(0xffe8a0, 4.2, 0.55);
    orbGlow.position.y = 0.7;
    goal.add(orbGlow);
    this.goalGlow = orbGlow;

    const petalColors = [0xffb9d8, 0xffd1e4, 0xfff0f7, 0xffadd0];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.position.set(0, 0.15, 0);
      pivot.rotation.y = -a;
      const petal = mesh(new THREE.SphereGeometry(1.0, 16, 10), toon(petalColors[i % petalColors.length]));
      petal.scale.set(0.42, 0.17, 1.3);
      petal.position.set(0.0, 0.05, 1.4);
      petal.rotation.x = 0.2;
      pivot.add(petal);
      pivot.userData.base = pivot.rotation.z;
      goal.add(pivot);
      this.goalPetals.push(pivot);
    }
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.6, 0.05, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.6, depthWrite: false }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.25;
    goal.add(halo);
    this.ambientUpdaters.push((t) => {
      halo.rotation.z = t * 0.3;
      orb.position.y = 0.55 + Math.sin(t * 1.5) * 0.08;
      orbGlow.scale.setScalar(4.2 + Math.sin(t * 1.8) * 0.4);
    });

    // distant lotus leaves
    for (let i = 0; i < 4; i++) {
      const pad = createLilyPad(1.4 + i * 0.25, 0x78cf94, i % 2 ? 0xffc4de : null);
      const a = (i / 4) * Math.PI * 2 + 0.4;
      pad.position.set(Math.cos(a) * 4.2, 0.02, Math.sin(a) * 4.2);
      goal.add(pad);
    }
  }

  private updateNextIndicator(instant = false) {
    if (this.current >= this.pads.length - 1) {
      this.nextRing.visible = false;
      this.nextStar.visible = false;
      return;
    }
    const pad = this.pads[this.current + 1];
    this.nextRing.visible = true;
    this.nextStar.visible = true;
    this.nextRing.position.set(pad.position.x, pad.position.y + 0.12, pad.position.z);
    this.nextRing.scale.setScalar(pad.radius * 0.82);
    this.nextStar.position.set(pad.position.x, pad.position.y + 1.15, pad.position.z);
    if (instant) {
      this.nextRing.scale.multiplyScalar(1);
    }
  }

  private hop() {
    if (!this.started || this.finished) return;
    if (this.current >= this.pads.length - 1) return;
    if (this.jumping) {
      // buffer one tap so an eager tap near landing still feels responsive
      this.queuedHop = true;
      return;
    }
    const next = this.pads[this.current + 1];
    const from = this.bug.group.position.clone();
    const to = next.position.clone().add(new THREE.Vector3(0, 0.03, 0));
    this.jumpFrom.copy(from);
    this.jumpTo.copy(to);
    this.jumpT = 0;
    const dist = from.distanceTo(to);
    this.jumpDur = 0.46 + clamp(dist / 7, 0.06, 0.24);
    this.jumpArc = 1.4 + dist * 0.22;
    this.jumping = true;
    this.hops++;
    audio.sfx('jump');
    this.nextRing.visible = false;
    this.nextStar.visible = false;
    // face the jump direction (smoothly turning in the air)
    this.yawFrom = this.bug.group.rotation.y;
    const targetYaw = Math.atan2(to.x - from.x, to.z - from.z);
    let diff = targetYaw - this.yawFrom;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.yawTo = this.yawFrom + diff;
    this.sparkles.spawn(from.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xd8fff2, 10, { speed: 1.2, gravity: 0.4, size: 0.25, life: 0.7 });
  }

  private land() {
    const pad = this.pads[this.current];
    this.jumping = false;
    this.bug.group.position.copy(this.jumpTo);
    this.bug.group.scale.set(1.08, 0.86, 1.08);
    this.cameraShake = 0.12;
    audio.sfx('land');
    this.spawnRing(pad.position, 0xc9fff2);
    this.sparkles.spawn(this.bug.group.position.clone().add(new THREE.Vector3(0, 0.1, 0)), 0xc9ffe9, 16, {
      speed: 1.6,
      gravity: 1.2,
      size: 0.25,
      life: 0.8,
    });
    if (pad.dew && pad.dew.visible) {
      const dewPos = new THREE.Vector3();
      pad.dew.getWorldPosition(dewPos);
      pad.dew.visible = false;
      this.dewCount++;
      audio.sfx('chime');
      this.sparkles.spawn(dewPos, 0xbdfcff, 26, { speed: 2.4, gravity: -1.1, size: 0.35, life: 1.2 });
      // sparkle at the projected screen position
      const projected = dewPos.clone().project(this.camera);
      const x = (projected.x * 0.5 + 0.5) * this.ctx.stage.width;
      const y = (-projected.y * 0.5 + 0.5) * this.ctx.stage.height;
      this.ctx.ui.sparkleAt(x, y, '#bffcff');
      this.updateStat();
    }
    this.bug.cheer();
    this.updateStat();
    if (this.current >= this.pads.length - 1) {
      this.queuedHop = false;
      this.finishSequence();
    } else {
      this.updateNextIndicator();
      if (this.queuedHop) {
        this.queuedHop = false;
        this.hop();
      }
    }
  }

  private spawnRing(pos: THREE.Vector3, color: number) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1, 1.06, 40),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.04, pos.z);
    this.scene.add(ring);
    this.waterRings.push(ring);
    const start = performance.now();
    const grow = () => {
      const k = (performance.now() - start) / 900;
      if (k >= 1) {
        this.scene.remove(ring);
        ring.geometry.dispose();
        (ring.material as THREE.Material).dispose();
        this.waterRings = this.waterRings.filter((r) => r !== ring);
        return;
      }
      ring.scale.setScalar(0.6 + easeOutCubic(k) * 3.2);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
      requestAnimationFrame(grow);
    };
    grow();
  }

  private finishSequence() {
    if (this.finishing) return;
    this.finishing = true;
    this.finished = true;
    this.cameraMode = 'finish';
    this.jumpBtn.style.display = 'none';
    this.tipEl.style.display = 'none';
    this.nextRing.visible = false;
    this.nextStar.visible = false;
    audio.sfx('success');
    this.ctx.ui.flash('#fff2b8');
    // petals bloom and a shower of light
    this.goalPetals.forEach((p, i) => {
      this.goalScaleAnim(p, i);
    });
    const center = this.goal.position.clone().add(new THREE.Vector3(0, 1, 0));
    this.sparkles.spawn(center, 0xfff2b0, 90, { speed: 4, gravity: -1.4, size: 0.5, life: 2.2, spread: 1 });
    this.sparkles.spawn(center, 0xffaad8, 60, { speed: 3, gravity: -0.6, size: 0.4, life: 2, spread: 2 });
    this.ctx.ui.gameToast('月光莲池开花啦！', 'sparkle');
    const stars = this.dewCount >= this.totalDew ? 3 : this.dewCount >= Math.ceil(this.totalDew * 0.5) ? 2 : 1;
    window.setTimeout(() => {
      this.ctx.onFinish({
        stars,
        message:
          stars === 3
            ? '每一颗晨露都被你找到了，点点说这是最闪亮的早晨！'
            : stars === 2
              ? '莲池亮起来啦！再找找剩下的露珠，会更闪哦。'
              : '你陪点点跳到了月亮莲池，真棒！下次再来收集露珠吧。',
        statText: `收集晨露 ${this.dewCount} / ${this.totalDew}  ·  跳了 ${this.hops} 下`,
      });
    }, 2300);
  }

  private goalScaleAnim(p: THREE.Group, i: number) {
    const start = performance.now() + i * 40;
    const anim = () => {
      const k = clamp((performance.now() - start) / 900, 0, 1);
      if (k >= 1) return;
      const e = easeOutBack(k);
      p.scale.setScalar(1 + e * 0.2);
      p.rotation.x = -0.4 * Math.sin(k * Math.PI);
      requestAnimationFrame(anim);
    };
    anim();
  }

  update(dt: number, t: number) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.sky.setNight(0);
    this.waterMat.uniforms.uTime.value = this.t;
    this.ambientUpdaters.forEach((fn) => fn(this.t, dt));
    this.sparkles.update(dt);
    this.bug.update(this.t, dt);
    if (this.bug.group.scale.y < 1) {
      this.bug.group.scale.y = damp(this.bug.group.scale.y, 1, 12, dt);
      this.bug.group.scale.x = damp(this.bug.group.scale.x, 1, 12, dt);
      this.bug.group.scale.z = damp(this.bug.group.scale.z, 1, 12, dt);
    }

    if (this.jumping) {
      this.jumpT += dt;
      const p = clamp(this.jumpT / this.jumpDur, 0, 1);
      const e = easeInOutCubic(p);
      this.bug.group.position.x = lerp(this.jumpFrom.x, this.jumpTo.x, e);
      this.bug.group.position.z = lerp(this.jumpFrom.z, this.jumpTo.z, e);
      this.bug.group.position.y = lerp(this.jumpFrom.y, this.jumpTo.y, e) + Math.sin(p * Math.PI) * this.jumpArc;
      this.bug.group.rotation.y = lerp(this.yawFrom, this.yawTo, easeInOutCubic(clamp(p / 0.45, 0, 1)));
      // stretch in flight
      this.bug.group.scale.y = 1 + Math.sin(p * Math.PI) * 0.13;
      this.bug.group.scale.x = 1 - Math.sin(p * Math.PI) * 0.04;
      this.bug.group.scale.z = this.bug.group.scale.x;
      if (p >= 1) {
        this.current++;
        this.land();
        this.updateStat();
      }
    } else if (this.started && !this.finished) {
      // idle: face the camera like a little performer
      const targetYaw = Math.atan2(this.camera.position.x - this.bug.group.position.x, this.camera.position.z - this.bug.group.position.z);
      let diff = targetYaw - this.bug.group.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.bug.group.rotation.y += diff * (1 - Math.exp(-dt * 2.2));
    }

    // camera
    const bugPos = this.bug.group.position;
    let desired: THREE.Vector3;
    let look: THREE.Vector3;
    if (this.cameraMode === 'attract') {
      const a = this.t * 0.08;
      desired = new THREE.Vector3(bugPos.x + 6.5 + Math.sin(a) * 1.5, bugPos.y + 5.2, bugPos.z + 10);
      look = bugPos.clone().add(new THREE.Vector3(0, 0.7, -1));
    } else if (this.cameraMode === 'finish') {
      desired = bugPos.clone().add(new THREE.Vector3(7.4, 5.6, 9.2));
      look = bugPos.clone().add(new THREE.Vector3(0, 0.6, 0));
    } else {
      desired = bugPos.clone().add(new THREE.Vector3(3.7, 4.1, 7.9));
      look = bugPos.clone().add(new THREE.Vector3(-0.2, 0.6, -2.4));
    }
    this.camera.position.x = damp(this.camera.position.x, desired.x, 5.2, dt);
    this.camera.position.y = damp(this.camera.position.y, desired.y, 4.2, dt);
    this.camera.position.z = damp(this.camera.position.z, desired.z, 6.0, dt);
    if (this.cameraShake > 0) {
      this.cameraShake = Math.max(0, this.cameraShake - dt);
      this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 1.2;
      this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 1.2;
    }
    this.camLook.lerp(look, 1 - Math.exp(-dt * 5.5));
    this.camera.lookAt(this.camLook);

    // next pad pulse
    if (this.nextRing.visible) {
      const pulse = 1 + Math.sin(this.t * 4) * 0.06;
      this.nextRing.scale.setScalar(this.pads[Math.min(this.current + 1, this.pads.length - 1)].radius * 0.82 * pulse);
      (this.nextRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(this.t * 4) * 0.2;
      this.nextStar.position.y = this.pads[this.current + 1].position.y + 1.15 + Math.sin(this.t * 2.4) * 0.12;
      this.nextStar.scale.setScalar(1 + Math.sin(this.t * 3.1) * 0.15);
      this.nextStar.material.rotation = Math.sin(this.t * 1.7) * 0.3;
    }
    if (this.finishing) {
      this.goalGlow.scale.setScalar(4.2 + Math.sin(this.t * 4) * 0.8);
    }
  }

  render() {
    this.composer.render();
  }

  resize(w: number, h: number) {
    this.ctx.stage.resize(w, h);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 50 : 41;
    this.camera.updateProjectionMatrix();
    resizeComposer(this.composer, this.bloom, this.ctx.stage, w, h);
    this.sparkles.setScale(this.ctx.stage.dpr);
  }

  dispose() {
    this.renderer.domElement.removeEventListener('pointerdown', this.pointerHandler);
    window.removeEventListener('keydown', this.keyHandler);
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

function createMotesForGame(count: number, color: number, size: number, spread: number, height: number, opacity: number) {
  return createMotes(count, color, size, spread, height, opacity);
}
