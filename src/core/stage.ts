import * as THREE from 'three';
import { IS_TOUCH, capDPR } from './utils';

export interface Game {
  update: (dt: number, t: number) => void;
  render: () => void;
  resize: (w: number, h: number) => void;
  dispose: () => void;
  start?: () => void;
  onShow?: () => void;
}

/**
 * iPad / 触屏设备像素比上限更低：Retina 全分辨率 + Bloom 对平板 GPU 太重。
 * App 会根据实测帧时间继续自动降级（见 main.ts）。
 */
const MAX_DPR = IS_TOUCH ? 1.4 : 1.9;
const MIN_DPR = 1;

export class Stage {
  renderer: THREE.WebGLRenderer;
  container: HTMLElement;
  width = 1;
  height = 1;
  dpr = 1;
  readonly maxDpr = MAX_DPR;
  readonly minDpr = MIN_DPR;
  readonly isTouch = IS_TOUCH;
  /** Bloom 在触屏上用半分辨率，进一步减少全屏后处理开销。 */
  readonly bloomScale = IS_TOUCH ? 0.6 : 1;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.dpr = capDPR(this.maxDpr);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.shadowMap.enabled = true;
    // iPad 的阴影贴图带宽有限，用普通 PCF 已足够柔和，开销明显更低。
    this.renderer.shadowMap.type = IS_TOUCH ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0xffdceb, 1);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.renderer.domElement);
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(w: number, h: number) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
  }

  /** 运行时调整渲染分辨率（用于自动帧率保护）。 */
  setDpr(dpr: number) {
    const native = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const next = Math.max(this.minDpr, Math.min(this.maxDpr, native, dpr));
    if (Math.abs(next - this.dpr) < 0.01) return false;
    this.dpr = next;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    return true;
  }
}
