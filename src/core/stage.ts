import * as THREE from 'three';
import { capDPR } from './utils';

export interface Game {
  update: (dt: number, t: number) => void;
  render: () => void;
  resize: (w: number, h: number) => void;
  dispose: () => void;
  start?: () => void;
  onShow?: () => void;
}

const DPR_MAX = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 1.6 : 1.9;

export class Stage {
  renderer: THREE.WebGLRenderer;
  container: HTMLElement;
  width = 1;
  height = 1;
  dpr = 1;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.dpr = capDPR(DPR_MAX);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0xffdceb, 1);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    container.appendChild(this.renderer.domElement);
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(w: number, h: number) {
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(capDPR(DPR_MAX));
    this.renderer.setSize(w, h, false);
  }
}
