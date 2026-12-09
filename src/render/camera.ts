// Câmera: atrás do jogador, alta, dinâmica, lateral (2 jogadores), TV para replays e órbita de apresentação.
import * as THREE from 'three';
import { TABLE } from '../game/physics';

export type CamMode = 'atras' | 'alta' | 'dinamica' | 'lateral' | 'tv' | 'orbita' | 'vencedor';

export class CameraRig {
  cam: THREE.PerspectiveCamera;
  mode: CamMode = 'orbita';
  private pos = new THREE.Vector3(0, 3, 6);
  private look = new THREE.Vector3(0, TABLE.H, 0);
  private shakeT = 0;
  private shakeAmp = 0;
  private t = 0;
  focus = new THREE.Vector3();   // bola
  player = new THREE.Vector3();  // jogador humano (para a câmera dinâmica)
  hero = new THREE.Vector3();    // alvo do close
  heroFacing = 1;
  shakeOn = true;
  private tp = new THREE.Vector3();
  private tl = new THREE.Vector3();
  private lastFov = 0;
  private lastAspect = 0;

  constructor(aspect: number) {
    this.cam = new THREE.PerspectiveCamera(48, aspect, 0.05, 120);
    this.cam.position.copy(this.pos);
  }

  shake(amp: number) { if (this.shakeOn) { this.shakeAmp = Math.max(this.shakeAmp, amp); this.shakeT = 0.35; } }

  snap() { this.update(0, true); }

  update(dt: number, instant = false) {
    this.t += dt;
    const portrait = this.cam.aspect < 1;
    const tp = this.tp, tl = this.tl;
    let k = 6;
    switch (this.mode) {
      case 'atras':
        tp.set(this.focus.x * 0.12 + this.player.x * 0.1, TABLE.H + (portrait ? 2.3 : 1.82), TABLE.HL + (portrait ? 3.9 : 3.15));
        tl.set(this.focus.x * 0.18, TABLE.H - 0.25, -0.75);
        this.cam.fov = portrait ? 62 : 48;
        break;
      case 'alta':
        tp.set(0, TABLE.H + (portrait ? 3.8 : 3.0), TABLE.HL + (portrait ? 3.2 : 2.5));
        tl.set(0, TABLE.H - 0.2, -0.2);
        this.cam.fov = portrait ? 60 : 46;
        break;
      case 'dinamica':
        tp.set(this.player.x * 0.55 + this.focus.x * 0.15, TABLE.H + 1.45, this.player.z + 2.0);
        tl.set(this.focus.x * 0.35, TABLE.H, -0.6);
        this.cam.fov = portrait ? 64 : 52;
        k = 4;
        break;
      case 'lateral':
        tp.set(portrait ? 7.5 : 5.2, TABLE.H + (portrait ? 3.2 : 2.3), 0);
        tl.set(0, TABLE.H - 0.15, 0);
        this.cam.fov = portrait ? 64 : 44;
        break;
      case 'tv': {
        const s = Math.sin(this.t * 0.25);
        tp.set(3.6, TABLE.H + 1.4, this.focus.z * 0.35 + s * 0.5);
        tl.set(this.focus.x * 0.4, TABLE.H, this.focus.z * 0.6);
        this.cam.fov = 40;
        k = 3;
        break;
      }
      case 'orbita': {
        const a = this.t * 0.12;
        tp.set(Math.sin(a) * 6.5, 3.2, Math.cos(a) * 6.5);
        tl.set(0, TABLE.H, 0);
        this.cam.fov = portrait ? 66 : 45;
        k = 2;
        break;
      }
      case 'vencedor':
        tp.set(this.hero.x + 1.2, 1.5, this.hero.z + this.heroFacing * 2.4);
        tl.set(this.hero.x, 1.2, this.hero.z);
        this.cam.fov = 40;
        k = 2.5;
        break;
    }
    if (instant) { this.pos.copy(tp); this.look.copy(tl); }
    else {
      const a = 1 - Math.exp(-k * dt);
      this.pos.lerp(tp, a); this.look.lerp(tl, a);
    }
    this.cam.position.copy(this.pos);
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const s = this.shakeAmp * (this.shakeT / 0.35);
      this.cam.position.x += (Math.random() - 0.5) * s;
      this.cam.position.y += (Math.random() - 0.5) * s;
    }
    this.cam.lookAt(this.look);
    if (this.cam.fov !== this.lastFov || this.cam.aspect !== this.lastAspect) {
      this.lastFov = this.cam.fov; this.lastAspect = this.cam.aspect;
      this.cam.updateProjectionMatrix();
    }
  }
}
