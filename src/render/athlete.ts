// Atleta 3D procedural com esqueleto por pontos.
// - Braços e pernas com IK de dois ossos (ombro-cotovelo-punho, quadril-joelho-tornozelo).
// - Pés plantados no chão que dão passos quando o corpo se afasta deles (deslocamento lateral de verdade).
// - Golpes descritos como trajetórias da raquete em volta do ponto de contato: a raquete vai até a bola.
// - Face da raquete (borracha vermelha no forehand, preta no backhand) inclinada conforme o golpe.
// - Cabeça acompanha a bola. Saque com lançamento, comemoração e derrota.
import * as THREE from 'three';
import { disposeTree } from './dispose';
import type { Look } from '../data/content';
import type { ShotType } from '../game/shots';

export interface AthleteState {
  vx: number; vz: number;
  /** pump: comemora o ponto (soco); miss: lamenta o ponto; win/lose: fim da partida. */
  mode: 'play' | 'serve' | 'toss' | 'win' | 'lose' | 'pump' | 'miss' | 'idle';
  /** Posição da bola no mundo (para o olhar e para levar a raquete até ela). */
  ball?: { x: number; y: number; z: number } | null;
}

type Vec = [number, number, number];
interface SwingDef {
  back: Vec;          // raquete na preparação, relativa ao contato
  follow: Vec;        // finalização, relativa ao contato
  tilt: Vec;          // inclinação da face (rad, + = aberta) na preparação, contato e finalização
  twist: [number, number]; // giro do tronco na preparação e na finalização
  crouch: [number, number];
}

// Coordenadas locais do atleta: x = direita, y = cima, z = para trás (ele olha para -z).
const SWINGS: Record<string, SwingDef> = {
  fh_topspin: { back: [0.3, -0.3, 0.24], follow: [-0.32, 0.46, -0.06], tilt: [-0.2, -0.45, -0.7], twist: [-0.75, 0.55], crouch: [0.06, -0.04] },
  fh_corte: { back: [0.14, 0.24, 0.2], follow: [-0.14, -0.16, -0.32], tilt: [0.7, 0.85, 1.0], twist: [-0.45, 0.15], crouch: [0.02, 0.05] },
  fh_smash: { back: [0.36, 0.4, 0.34], follow: [-0.46, -0.28, -0.1], tilt: [-0.1, -0.35, -0.8], twist: [-0.9, 0.7], crouch: [-0.02, 0.07] },
  fh_bloqueio: { back: [0.07, 0.02, 0.09], follow: [-0.04, 0.05, -0.12], tilt: [-0.1, -0.15, -0.2], twist: [-0.2, 0.05], crouch: [0.02, 0.02] },
  fh_flick: { back: [0.08, -0.06, 0.07], follow: [-0.1, 0.24, -0.18], tilt: [0.1, -0.2, -0.5], twist: [-0.3, 0.2], crouch: [0.06, 0.02] },
  bh_topspin: { back: [-0.18, -0.24, 0.16], follow: [0.34, 0.34, -0.18], tilt: [-0.2, -0.45, -0.7], twist: [0.4, -0.25], crouch: [0.06, -0.03] },
  bh_corte: { back: [-0.14, 0.2, 0.12], follow: [0.2, -0.12, -0.3], tilt: [0.7, 0.85, 1.0], twist: [0.3, -0.1], crouch: [0.02, 0.05] },
  bh_smash: { back: [-0.2, 0.1, 0.2], follow: [0.4, 0.1, -0.2], tilt: [-0.1, -0.35, -0.7], twist: [0.5, -0.4], crouch: [0.02, 0.04] },
  bh_bloqueio: { back: [-0.05, 0.02, 0.08], follow: [0.05, 0.04, -0.12], tilt: [-0.1, -0.15, -0.2], twist: [0.15, -0.05], crouch: [0.02, 0.02] },
  bh_flick: { back: [-0.12, -0.08, 0.08], follow: [0.22, 0.2, -0.16], tilt: [0.1, -0.2, -0.5], twist: [0.25, -0.15], crouch: [0.06, 0.02] },
  saque: { back: [0.16, 0.14, 0.2], follow: [-0.18, -0.04, -0.24], tilt: [0.55, 0.65, 0.6], twist: [-0.5, 0.2], crouch: [0.04, 0.03] },
};

const THIGH = 0.44, SHIN = 0.43, ANKLE = 0.075;
const UPPER = 0.29, FORE = 0.26;
const GRIP = 0.155; // do punho ao centro da lâmina
const HIP_READY = 0.84;
const READY_R = new THREE.Vector3(0.26, 1.0, -0.36);
const READY_L = new THREE.Vector3(-0.3, 0.97, -0.24);
const FH_CONTACT = new THREE.Vector3(0.5, 1.0, -0.4);
const BH_CONTACT = new THREE.Vector3(-0.06, 0.98, -0.46);
const STANCE: Vec[] = [[-0.27, 0, 0.0], [0.27, 0, 0.07]];

const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const Y = new THREE.Vector3(0, 1, 0);

/** IK de dois ossos: devolve a junta do meio. `end` pode ser encurtado se estiver fora de alcance. */
const _dir = new THREE.Vector3(), _pole = new THREE.Vector3(), _seg = new THREE.Vector3(), _m4 = new THREE.Matrix4();
function ik2(a: THREE.Vector3, end: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, outMid: THREE.Vector3) {
  const dir = _dir.copy(end).sub(a);
  let d = dir.length();
  if (d < 1e-5) { dir.set(0, -1, 0); d = 1e-5; } else dir.divideScalar(d);
  d = clamp(d, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.002);
  end.copy(a).addScaledVector(dir, d);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = _pole.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (p.lengthSq() < 1e-8) p.set(0, 0, -1).addScaledVector(dir, -dir.z);
  p.normalize();
  return outMid.copy(a).addScaledVector(dir, x).addScaledVector(p, h);
}

function backTexture(num: number, trim: number) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.fillStyle = '#ffffff';
  g.font = '400 190px Anton, Impact, sans-serif';
  g.lineWidth = 14;
  g.strokeStyle = '#' + trim.toString(16).padStart(6, '0');
  g.strokeText(String(num), 128, 215);
  g.fillText(String(num), 128, 215);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

interface Foot { p: THREE.Vector3; from: THREE.Vector3; to: THREE.Vector3; t: number }

export class AthleteView {
  root = new THREE.Group();
  private pelvis = new THREE.Group();
  private spine = new THREE.Group();
  private head = new THREE.Group();
  private shAnchor = [new THREE.Object3D(), new THREE.Object3D()];
  private hipAnchor = [new THREE.Object3D(), new THREE.Object3D()];
  // segmentos (filhos de root, posicionados por IK)
  private thigh: THREE.Object3D[] = [];
  private shin: THREE.Object3D[] = [];
  private knee: THREE.Object3D[] = [];
  private shoe: THREE.Object3D[] = [];
  private upper: THREE.Object3D[] = [];
  private fore: THREE.Object3D[] = [];
  private elbow: THREE.Object3D[] = [];
  private handL = new THREE.Group();
  paddle = new THREE.Group();
  private tail: THREE.Object3D | null = null;

  private swing: { key: string; p: number; dur: number; side: 1 | -1; locked: THREE.Vector3 | null; hit: boolean; hold: boolean; wind: number } | null = null;
  private contactPt = FH_CONTACT.clone();
  private feet: Foot[] = [];
  private feetInit = false;
  private time = Math.random() * 10;
  private celebrate = 0;
  private headYaw = 0;
  private headPitch = 0;
  private bob = 0;
  private handRSmooth = READY_R.clone();
  private handLSmooth = READY_L.clone();
  private normalSmooth = new THREE.Vector3(0, 0, -1);
  private twistSmooth = 0;
  private wasMode: AthleteState['mode'] = 'play';
  private tossT = 0;
  private modeT = 0;
  private splitT = 9;
  // rastro da raquete
  private trail: THREE.Mesh;
  private trailPts: THREE.Vector3[] = [];
  private trailColor = new THREE.Color(1, 1, 1);
  private static TRAIL_N = 14;
  facing = 1; // 1 = olha para -z (jogador 0); -1 = olha para +z

  constructor(look: Look, facing: 1 | -1, rubber = 0xd01818, label?: { name: string; number: number }) {
    const std = (c: number, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const skin = std(look.skin, 0.55), shirt = std(look.shirt, 0.75), shorts = std(look.shorts, 0.8), trim = std(look.trim, 0.55);
    const hair = std(look.hair, 0.85), sock = std(0xf4f4f4, 0.9), shoeM = std(look.trim, 0.45), sole = std(0xf2f2f2, 0.6);
    const dark = std(0x1a1414, 0.3), white = std(0xffffff, 0.3), lip = std(0x8a4a44, 0.6);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
      const me = new THREE.Mesh(g, m);
      me.castShadow = shadow;
      return me;
    };
    this.facing = facing;
    this.root.rotation.y = facing === 1 ? 0 : Math.PI;
    this.root.add(this.pelvis);
    this.pelvis.add(this.spine);

    // ---------- quadril e short
    const shortsBody = mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.0, -0.14), new THREE.Vector2(0.15, -0.14), new THREE.Vector2(0.158, -0.06), new THREE.Vector2(0.15, 0.02),
      new THREE.Vector2(0.136, 0.08), new THREE.Vector2(0.0, 0.08),
    ], 20), shorts);
    shortsBody.scale.set(1, 1, 0.72);
    const belt = mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.025, 20, 1, true), trim);
    belt.scale.set(1, 1, 0.72); belt.position.y = 0.075;
    this.pelvis.add(shortsBody, belt);
    this.hipAnchor[0].position.set(-0.088, -0.07, 0);
    this.hipAnchor[1].position.set(0.088, -0.07, 0);
    this.pelvis.add(...this.hipAnchor);

    // ---------- tronco (camisa)
    this.spine.position.y = 0.06;
    this.spine.rotation.order = 'YXZ';
    const torso = mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.0, -0.02), new THREE.Vector2(0.135, -0.02), new THREE.Vector2(0.138, 0.08), new THREE.Vector2(0.152, 0.2),
      new THREE.Vector2(0.17, 0.3), new THREE.Vector2(0.168, 0.37), new THREE.Vector2(0.14, 0.43), new THREE.Vector2(0.085, 0.475), new THREE.Vector2(0.0, 0.48),
    ], 24), shirt);
    torso.scale.set(1, 1, 0.66);
    const collar = mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 18), trim);
    collar.rotation.x = Math.PI / 2; collar.position.y = 0.468; collar.scale.set(1, 0.8, 1);
    for (const sx of [-1, 1]) {
      const side = mesh(new THREE.BoxGeometry(0.012, 0.34, 0.07), trim);
      side.position.set(sx * 0.158, 0.2, 0); side.rotation.z = sx * -0.06;
      this.spine.add(side);
    }
    const neck = mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.12, 12), skin);
    neck.position.y = 0.52;
    this.spine.add(torso, collar, neck);
    if (label) {
      const back = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25), new THREE.MeshStandardMaterial({ map: backTexture(label.number, look.trim), transparent: true, roughness: 0.8, depthWrite: false }));
      back.position.set(0, 0.25, 0.112);
      back.rotation.x = -0.05;
      this.spine.add(back);
    }
    this.shAnchor[0].position.set(-0.195, 0.415, 0.0);
    this.shAnchor[1].position.set(0.195, 0.415, 0.0);
    this.spine.add(...this.shAnchor);
    for (const a of this.shAnchor) {
      const delt = mesh(new THREE.SphereGeometry(0.068, 14, 10), shirt);
      delt.scale.set(1, 0.9, 0.95);
      a.add(delt);
    }

    // ---------- cabeça
    this.head.position.y = 0.575;
    this.spine.add(this.head);
    const skull = mesh(new THREE.SphereGeometry(0.1, 22, 16), skin);
    skull.scale.set(0.9, 1.04, 1); skull.position.y = 0.1;
    const jaw = mesh(new THREE.SphereGeometry(0.075, 16, 12), skin);
    jaw.position.set(0, 0.048, -0.026); jaw.scale.set(1, 0.92, 1);
    const nose = mesh(new THREE.SphereGeometry(0.016, 8, 6), skin, false);
    nose.scale.set(0.9, 1.4, 1.2); nose.position.set(0, 0.088, -0.1);
    this.head.add(skull, jaw, nose);
    for (const sx of [-1, 1]) {
      const ew = mesh(new THREE.SphereGeometry(0.015, 10, 8), white, false);
      ew.position.set(sx * 0.034, 0.112, -0.086); ew.scale.set(1.2, 0.85, 0.6);
      const pu = mesh(new THREE.SphereGeometry(0.0085, 8, 6), dark, false);
      pu.position.set(sx * 0.034, 0.111, -0.094);
      const brow = mesh(new THREE.BoxGeometry(0.036, 0.008, 0.012), hair, false);
      brow.position.set(sx * 0.035, 0.134, -0.09); brow.rotation.z = sx * -0.12;
      const ear = mesh(new THREE.SphereGeometry(0.024, 8, 8), skin, false);
      ear.position.set(sx * 0.092, 0.1, 0.004); ear.scale.set(0.45, 1, 0.75);
      this.head.add(ew, pu, brow, ear);
    }
    const mouth = mesh(new THREE.BoxGeometry(0.034, 0.007, 0.006), lip, false);
    mouth.position.set(0, 0.047, -0.1);
    this.head.add(mouth);
    const hs = look.hairStyle;
    const capTheta = hs === 'raspado' ? 1.05 : hs === 'curto' ? 1.5 : 1.62;
    const cap = mesh(new THREE.SphereGeometry(0.106, 22, 12, 0, Math.PI * 2, 0, capTheta), hair);
    cap.scale.set(0.93, 1.06, 1.04); cap.position.set(0, 0.106, 0.01); cap.rotation.x = 0.42;
    this.head.add(cap);
    if (hs === 'longo') {
      const back = mesh(new THREE.CapsuleGeometry(0.075, 0.13, 4, 12), hair);
      back.scale.set(1.15, 1, 0.5); back.position.set(0, 0.04, 0.065);
      const tail = new THREE.Group();
      const tm = mesh(new THREE.CapsuleGeometry(0.03, 0.16, 4, 8), hair);
      tm.position.y = -0.1;
      tail.add(tm); tail.position.set(0, 0.16, 0.09);
      const tie = mesh(new THREE.TorusGeometry(0.026, 0.008, 6, 12), trim);
      tie.rotation.x = Math.PI / 2; tie.position.y = -0.005; tail.add(tie);
      this.tail = tail;
      this.head.add(back, tail);
    } else if (hs === 'coque') {
      const bun = mesh(new THREE.SphereGeometry(0.05, 14, 10), hair);
      bun.position.set(0, 0.19, 0.075);
      const band = mesh(new THREE.TorusGeometry(0.103, 0.011, 6, 24), trim);
      band.rotation.x = Math.PI / 2 + 0.3; band.position.set(0, 0.14, 0.0); band.scale.set(0.92, 1.04, 1);
      this.head.add(bun, band);
    }

    // ---------- pernas
    for (let i = 0; i < 2; i++) {
      const th = new THREE.Group();
      const thSkin = mesh(new THREE.CylinderGeometry(0.084, 0.06, THIGH, 14), skin);
      const leg = mesh(new THREE.CylinderGeometry(0.098, 0.092, 0.22, 14), shorts);
      leg.position.y = THIGH / 2 - 0.08;
      th.add(thSkin, leg);
      const sh = new THREE.Group();
      const calf = mesh(new THREE.CylinderGeometry(0.058, 0.04, SHIN, 12), skin);
      const muscle = mesh(new THREE.SphereGeometry(0.06, 10, 8), skin);
      muscle.scale.set(0.95, 2, 0.95); muscle.position.set(0, SHIN * 0.18, 0.008);
      const sk = mesh(new THREE.CylinderGeometry(0.045, 0.043, 0.13, 10), sock);
      sk.position.y = -SHIN / 2 + 0.06;
      sh.add(calf, muscle, sk);
      const kn = mesh(new THREE.SphereGeometry(0.062, 12, 10), skin);
      const shoe = new THREE.Group();
      const upperShoe = mesh(new THREE.CapsuleGeometry(0.05, 0.16, 4, 10), shoeM);
      upperShoe.rotation.x = Math.PI / 2; upperShoe.scale.set(1, 1, 0.75); upperShoe.position.set(0, 0.045, -0.055);
      const soleM = mesh(new THREE.BoxGeometry(0.098, 0.022, 0.27), sole);
      soleM.position.set(0, 0.011, -0.055);
      const stripe = mesh(new THREE.BoxGeometry(0.102, 0.014, 0.09), sole, false);
      stripe.position.set(0, 0.05, -0.05);
      shoe.add(upperShoe, soleM, stripe);
      this.thigh.push(th); this.shin.push(sh); this.knee.push(kn); this.shoe.push(shoe);
      this.root.add(th, sh, kn, shoe);
    }

    // ---------- braços
    for (let i = 0; i < 2; i++) {
      const up = new THREE.Group();
      const upSkin = mesh(new THREE.CylinderGeometry(0.056, 0.046, UPPER, 12), skin);
      const sleeve = mesh(new THREE.CylinderGeometry(0.072, 0.064, 0.15, 12), shirt);
      sleeve.position.y = UPPER / 2 - 0.06;
      const cuff = mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.018, 12), trim, false);
      cuff.position.y = UPPER / 2 - 0.135;
      up.add(upSkin, sleeve, cuff);
      const fo = new THREE.Group();
      const foSkin = mesh(new THREE.CylinderGeometry(0.048, 0.034, FORE, 12), skin);
      const fm = mesh(new THREE.SphereGeometry(0.05, 10, 8), skin);
      fm.scale.set(1, 2.2, 1); fm.position.y = FORE * 0.18;
      fo.add(foSkin, fm);
      if (i === 1) {
        const band = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 12), trim);
        band.position.y = -FORE / 2 + 0.035; fo.add(band);
      }
      const el = mesh(new THREE.SphereGeometry(0.05, 12, 10), skin);
      this.upper.push(up); this.fore.push(fo); this.elbow.push(el);
      this.root.add(up, fo, el);
    }
    // mão livre
    const palm = mesh(new THREE.SphereGeometry(0.042, 12, 10), skin);
    palm.scale.set(0.8, 1.05, 0.55); palm.position.y = -0.035;
    const thumb = mesh(new THREE.CapsuleGeometry(0.013, 0.03, 3, 6), skin);
    thumb.position.set(0.03, -0.02, -0.015); thumb.rotation.z = -0.7;
    this.handL.add(palm, thumb);
    this.root.add(this.handL);

    // ---------- raquete (origem no punho; y = do cabo para a lâmina; z = normal da borracha vermelha)
    const wood = std(0xc89a5c, 0.55), handleM = std(0x8a5a30, 0.6);
    const blade = new THREE.Group();
    const bw = mesh(new THREE.CylinderGeometry(0.077, 0.077, 0.007, 30), wood);
    const rd = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.0035, 30), std(rubber, 0.5));
    const bk = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.0035, 30), std(0x151515, 0.5));
    rd.position.y = 0.0052; bk.position.y = -0.0052;
    blade.add(bw, rd, bk);
    blade.rotation.x = Math.PI / 2;
    blade.scale.set(1, 1, 1.08);
    blade.position.y = GRIP;
    const handle = mesh(new THREE.BoxGeometry(0.03, 0.105, 0.024), handleM);
    handle.position.y = 0.03;
    const flare = mesh(new THREE.CylinderGeometry(0.019, 0.017, 0.02, 10), handleM);
    flare.position.y = -0.03;
    const grip = mesh(new THREE.SphereGeometry(0.045, 12, 10), skin);
    grip.scale.set(0.95, 1.05, 0.85); grip.position.set(0, 0.02, 0);
    const finger = mesh(new THREE.CapsuleGeometry(0.012, 0.035, 3, 6), skin);
    finger.position.set(0, GRIP - 0.06, -0.012); finger.rotation.z = 0.2;
    this.paddle.add(blade, handle, flare, grip, finger);
    this.root.add(this.paddle);

    // rastro da raquete: faixa entre dois pontos da lâmina, que some do mais novo para o mais velho
    const N = AthleteView.TRAIL_N;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    tg.setIndex(idx);
    this.trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false;
    this.trail.visible = false;
    this.root.add(this.trail);
  }

  /** Pulinho de prontidão quando o adversário bate (split-step). */
  splitStep() { this.splitT = 0; }

  private updateTrail(show: boolean, top: THREE.Vector3, bottom: THREE.Vector3) {
    if (!show) {
      if (this.trailPts.length) this.trailPts.length = Math.max(0, this.trailPts.length - 4);
    } else {
      // reaproveita os vetores que saem do fim do rastro
      const max = AthleteView.TRAIL_N * 2;
      const b = this.trailPts.length >= max ? this.trailPts.pop()! : new THREE.Vector3();
      const t = this.trailPts.length >= max - 1 ? this.trailPts.pop()! : new THREE.Vector3();
      this.trailPts.unshift(t.copy(top), b.copy(bottom));
    }
    const n = this.trailPts.length / 2;
    this.trail.visible = n >= 2;
    if (!this.trail.visible) return;
    const pos = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = this.trail.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < AthleteView.TRAIL_N; i++) {
      const k = Math.min(i, n - 1);
      const a = this.trailPts[k * 2], b = this.trailPts[k * 2 + 1];
      pos.setXYZ(i * 2, a.x, a.y, a.z); pos.setXYZ(i * 2 + 1, b.x, b.y, b.z);
      const f = Math.max(0, 1 - i / n);
      const c = this.trailColor;
      col.setXYZ(i * 2, c.r * f, c.g * f, c.b * f); col.setXYZ(i * 2 + 1, c.r * f * 0.35, c.g * f * 0.35, c.b * f * 0.35);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
  }

  /** Inicia a animação de golpe. side: 1 forehand, -1 backhand. */
  /** hold: para no fim da preparação (braço atrás) até releaseSwing — é o "carregar" do golpe. */
  startSwing(type: ShotType | 'saque', side: 1 | -1, dur = 0.34, hold = false) {
    let key = type === 'saque' ? 'saque' : `${side === 1 ? 'fh' : 'bh'}_${type}`;
    if (!SWINGS[key]) key = side === 1 ? 'fh_topspin' : 'bh_topspin';
    this.swing = { key, p: 0, dur, side: type === 'saque' ? 1 : side, locked: null, hit: false, hold, wind: 0 };
    this.trailColor.setHex(type === 'smash' ? 0xffc400 : type === 'topspin' || type === 'flick' ? 0xff6a50 : type === 'corte' ? 0x58b8ff : 0xdddddd);
  }

  /** Desiste do golpe armado (o ponto acabou): o braço volta. */
  cancelHold() { if (this.swing?.hold) this.swing = null; }

  /** Quanto o braço vai para trás enquanto segura (0..1). */
  setWind(v: number) { if (this.swing?.hold) this.swing.wind = v; }

  /** Soltou o golpe: a raquete vai para a bola (se o lado mudou durante a carga, recomeça do lado certo). */
  releaseSwing(type: ShotType, side: 1 | -1) {
    const s = this.swing;
    if (!s || !s.hold || s.side !== side) { const w = s?.wind ?? 0; this.startSwing(type, side); this.swing!.wind = w; return; }
    s.hold = false;
  }

  /** O contato aconteceu agora: sincroniza a animação e trava a raquete na bola. */
  contact(ball?: { x: number; y: number; z: number }, type: ShotType | 'saque' = 'bloqueio', side: 1 | -1 = 1) {
    if (!this.swing) { this.startSwing(type, side, 0.26); this.swing!.p = 0.4; }
    const s = this.swing!;
    if (s.p < 0.44) s.p = 0.44;
    else if (s.p > 0.6) s.p = 0.46;
    s.hit = true;
    if (ball) s.locked = this.clampContact(this.toLocal(ball), s.side);
  }

  /** Ponto aproximado da raquete no mundo. */
  paddleWorld(out = new THREE.Vector3()) {
    return this.paddle.localToWorld(out.set(0, GRIP, 0));
  }

  private toLocal(w: { x: number; y: number; z: number }) {
    const dx = w.x - this.root.position.x, dz = w.z - this.root.position.z;
    return new THREE.Vector3(dx * this.facing, w.y, dz * this.facing);
  }

  private clampContact(l: THREE.Vector3, side: number) {
    return new THREE.Vector3(
      clamp(l.x, side === 1 ? -0.05 : -0.45, side === 1 ? 0.82 : 0.35),
      clamp(l.y, 0.62, 1.7),
      clamp(l.z, -0.78, 0.12),
    );
  }

  private updateFeet(dt: number, vx: number, vz: number, jump: number) {
    const rp = this.root.position;
    const desired = (i: number, out: THREE.Vector3) => {
      const s = STANCE[i];
      out.set(rp.x + s[0] * this.facing, 0, rp.z + s[2] * this.facing);
      out.x += vx * 0.11; out.z += vz * 0.11;
      return out;
    };
    const tmp = new THREE.Vector3();
    if (!this.feetInit) {
      this.feet = [0, 1].map((i) => { const p = desired(i, new THREE.Vector3()); return { p, from: p.clone(), to: p.clone(), t: 1 }; });
      this.feetInit = true;
    }
    const speed = Math.hypot(vx, vz);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i], o = this.feet[1 - i];
      desired(i, tmp);
      const dist = Math.hypot(tmp.x - f.p.x, tmp.z - f.p.z);
      if (dist > 0.9) { f.p.copy(tmp); f.from.copy(tmp); f.to.copy(tmp); f.t = 1; continue; }
      if (f.t >= 1 && dist > (speed > 0.3 ? 0.11 : 0.16) && (o.t >= 1 || dist > 0.42)) {
        f.from.copy(f.p); f.from.y = 0; f.to.copy(tmp); f.to.x += vx * 0.07; f.to.z += vz * 0.07; f.t = 0;
      }
      if (f.t < 1) {
        const dur = clamp(0.17 - speed * 0.018, 0.1, 0.17);
        f.t = Math.min(1, f.t + dt / dur);
        f.p.lerpVectors(f.from, f.to, ease(f.t));
        f.p.y = Math.sin(Math.PI * f.t) * 0.065;
      } else f.p.y = 0;
      f.p.y += jump;
    }
  }

  update(dt: number, s: AthleteState) {
    this.time += dt;
    const lvx = s.vx * this.facing, lvz = s.vz * this.facing; // velocidade local
    const speed = Math.hypot(s.vx, s.vz);
    const moving = clamp(speed / 2.4, 0, 1);
    if (s.mode === 'toss' && this.wasMode !== 'toss') this.tossT = 0;
    if (s.mode !== this.wasMode) this.modeT = 0;
    this.tossT += dt;
    this.modeT += dt;
    this.splitT += dt;
    this.wasMode = s.mode;
    const ball = s.ball ? this.toLocal(s.ball) : null;
    this.celebrate = s.mode === 'win' ? this.celebrate + dt : 0;

    // ---------- golpe
    const sw = this.swing;
    let twist = 0, crouchX = 0, swingW = 0;
    const handR = READY_R.clone();
    let tilt = -0.15, side: number = 1;
    if (sw) {
      sw.p += dt / sw.dur;
      if (sw.hold && sw.p > 0.37) sw.p = 0.37; // segurando: fica armado
      const def = SWINGS[sw.key];
      side = sw.side;
      const base = side === 1 ? FH_CONTACT : BH_CONTACT;
      // ponto de contato: segue a bola quando ela está perto, trava no contato
      if (sw.locked) this.contactPt.lerp(sw.locked, Math.min(1, dt * 30));
      else if (ball && !sw.hit) {
        const cl = this.clampContact(ball, side);
        const k = clamp(1 - (ball.distanceTo(base) - 0.35) / 0.7, 0, 1);
        this.contactPt.lerp(base.clone().lerp(cl, k), Math.min(1, dt * 18));
      } else this.contactPt.lerp(base, Math.min(1, dt * 8));
      const C = this.contactPt;
      const wk = 0.8 + 0.5 * sw.wind; // carga maior = braço mais atrás
      const back = C.clone().add(new THREE.Vector3(def.back[0] * wk, def.back[1] * wk, def.back[2] * wk));
      const follow = C.clone().add(new THREE.Vector3(...def.follow));
      const p = sw.p;
      if (p < 0.38) { const e = ease(p / 0.38); handR.lerpVectors(READY_R, back, e); tilt = THREE.MathUtils.lerp(-0.15, def.tilt[0], e); twist = def.twist[0] * e; crouchX = def.crouch[0] * e; }
      else if (p < 0.5) { const e = Math.pow((p - 0.38) / 0.12, 1.6); handR.lerpVectors(back, C, e); tilt = THREE.MathUtils.lerp(def.tilt[0], def.tilt[1], e); twist = def.twist[0] * (1 - e); crouchX = def.crouch[0] * (1 - e); }
      else if (p < 0.74) { const e = 1 - Math.pow(1 - (p - 0.5) / 0.24, 2); handR.lerpVectors(C, follow, e); tilt = THREE.MathUtils.lerp(def.tilt[1], def.tilt[2], e); twist = def.twist[1] * e; crouchX = def.crouch[1] * e; }
      else { const e = ease(Math.min(1, (p - 0.74) / 0.26)); handR.lerpVectors(follow, READY_R, e); tilt = THREE.MathUtils.lerp(def.tilt[2], -0.15, e); twist = def.twist[1] * (1 - e); crouchX = def.crouch[1] * (1 - e); }
      swingW = p < 0.74 ? 1 : 1 - ease((p - 0.74) / 0.26);
      if (sw.p >= 1) this.swing = null;
    } else if (ball && s.mode === 'play' && ball.z < 0.4 && ball.z > -1.6 && Math.abs(ball.x) < 1.4 && ball.y > 0.5) {
      // prepara: a raquete vai para o lado (forehand ou backhand) da bola que chega
      side = ball.x > 0.05 ? 1 : -1;
      const prep = side === 1 ? new THREE.Vector3(0.38, 0.98, -0.3) : new THREE.Vector3(-0.02, 0.96, -0.34);
      const k = clamp(1 - (-ball.z - 0.2) / 1.4, 0, 1);
      handR.lerp(prep, k * 0.8);
      twist = (side === 1 ? -0.25 : 0.15) * k;
    }

    // ---------- modos especiais
    let lean = 0.36 + moving * 0.06;
    let hipH = HIP_READY - crouchX - moving * 0.025;
    const handL = READY_L.clone();
    handL.x += Math.sin(this.time * 1.7) * 0.01;
    if (sw) handL.add(new THREE.Vector3(-twist * 0.12, 0, twist * 0.15 * side));
    let pitchExtra = 0;
    let jump = 0;
    if (s.mode === 'serve') {
      if (!sw) { handR.set(0.34, 0.92, 0.0); tilt = 0.5; twist = -0.25; }
      if (ball && Math.abs(ball.x) < 0.6 && ball.z > -0.6 && ball.z < 0.2) handL.set(ball.x, ball.y - 0.035, ball.z);
      else handL.set(-0.22, 0.79, -0.23);
      lean = 0.3;
    } else if (s.mode === 'toss') {
      const k = clamp(this.tossT / 0.18, 0, 1);
      handL.set(-0.22, 0.79 + 0.33 * ease(k), -0.24 - 0.04 * k);
      if (!sw) { handR.set(0.4, 0.96, 0.12); tilt = 0.55; twist = -0.5; }
      lean = 0.28;
    } else if (s.mode === 'pump') {
      // soco no ar: sobe e puxa o punho para baixo com o corpo
      const t = this.modeT;
      const up = ease(clamp(t / 0.2, 0, 1)), pull = ease(clamp((t - 0.25) / 0.18, 0, 1));
      handR.set(0.24, 1.08 + up * 0.32 - pull * 0.34, -0.22 + pull * 0.08);
      tilt = 0; twist = 0.25 * pull; lean = 0.2 + pull * 0.25; side = 1; swingW = 0;
      crouchX = pull * 0.05;
      this.swing = null;
    } else if (s.mode === 'miss') {
      // lamenta: mão livre na cintura, raquete baixa, balança a cabeça
      handR.set(0.3, 0.86, -0.1); handL.set(-0.2, 0.96, 0.04);
      tilt = -1.0; lean = 0.42; side = 1;
      pitchExtra = 0.25;
      this.swing = null;
    } else if (s.mode === 'win') {
      const c = this.celebrate;
      jump = Math.max(0, Math.sin(c * 6.5)) * 0.13 * Math.exp(-c * 0.5);
      const pump = Math.sin(c * 9) * 0.07;
      handR.set(0.3, 1.78 + pump + jump, -0.1);
      handL.set(-0.28, 1.32 - pump + jump, -0.22);
      tilt = 0; lean = 0.05; twist = 0.15; side = 1; swingW = 0;
      this.swing = null;
    } else if (s.mode === 'lose') {
      handR.set(0.27, 0.86, -0.06); handL.set(-0.26, 0.86, -0.04);
      lean = 0.5; pitchExtra = 0.45; tilt = -1.2;
      this.swing = null;
    }
    this.twistSmooth += (twist - this.twistSmooth) * Math.min(1, dt * 20);
    twist = this.twistSmooth;

    // ---------- pés e quadril
    if (this.splitT < 0.3 && s.mode === 'play') jump += Math.sin(Math.PI * this.splitT / 0.3) * 0.045;
    this.updateFeet(dt, s.vx, s.vz, jump);
    let stepLift = 0;
    for (const f of this.feet) if (f.t < 1) stepLift = Math.max(stepLift, Math.sin(Math.PI * f.t));
    this.bob += (stepLift * 0.02 - this.bob) * Math.min(1, dt * 12);
    hipH += -this.bob + Math.sin(this.time * 2.6) * 0.004 + jump;
    // o quadril fica entre os pés
    const fl = this.toLocal(this.feet[0].p), fr = this.toLocal(this.feet[1].p);
    const midX = (fl.x + fr.x) / 2, midZ = (fl.z + fr.z) / 2;
    this.pelvis.position.set(midX * 0.35 - lvx * 0.012, hipH, midZ * 0.3 + 0.02);
    this.pelvis.rotation.set(0, twist * 0.4, clamp(-lvx * 0.02, -0.08, 0.08));
    this.spine.rotation.set(-(lean + crouchX * 1.5), twist * 0.65, clamp(lvx * 0.015, -0.06, 0.06));

    // cabeça olha a bola
    let yaw = 0, pitch = 0;
    if (ball && s.mode !== 'lose' && s.mode !== 'win') {
      const hx = ball.x - this.pelvis.position.x, hz = ball.z, hy = ball.y - 1.55;
      yaw = clamp(Math.atan2(-hx, -hz), -1.0, 1.0) - twist;
      pitch = clamp(Math.atan2(hy, Math.max(0.3, Math.hypot(hx, hz))), -0.7, 0.4);
    }
    this.headYaw += (clamp(yaw, -0.9, 0.9) - this.headYaw) * Math.min(1, dt * 10);
    this.headPitch += (pitch - this.headPitch) * Math.min(1, dt * 10);
    const shake = s.mode === 'miss' ? Math.sin(this.modeT * 10) * 0.4 * Math.exp(-this.modeT * 1.5) : 0;
    this.head.rotation.set(lean * 0.85 + this.headPitch - pitchExtra, this.headYaw + shake, 0, 'YXZ');
    if (this.tail) this.tail.rotation.x = 0.25 + Math.sin(this.time * 7) * 0.05 * (1 + moving * 3) + lean * 0.5 + clamp(lvz * 0.15, -0.3, 0.3);

    this.root.updateMatrixWorld(true);
    const P = (o: THREE.Object3D) => this.root.worldToLocal(o.getWorldPosition(new THREE.Vector3()));

    // ---------- pernas (IK)
    for (let i = 0; i < 2; i++) {
      const hip = P(this.hipAnchor[i]);
      const foot = this.toLocal(this.feet[i].p);
      const ankle = foot.clone().add(new THREE.Vector3(0, ANKLE, 0.03));
      const pole = new THREE.Vector3(i === 0 ? -0.25 : 0.25, 0.1, -1);
      const kn = ik2(hip, ankle, THIGH, SHIN, pole, new THREE.Vector3());
      this.seg(this.thigh[i], hip, kn);
      this.seg(this.shin[i], kn, ankle);
      this.knee[i].position.copy(kn);
      this.shoe[i].position.set(ankle.x, ankle.y - ANKLE, ankle.z - 0.03);
      this.shoe[i].rotation.set(0, (i === 0 ? 0.22 : -0.22) + twist * 0.2, 0);
    }

    // ---------- raquete: base (y = cabo→lâmina) e normal da borracha vermelha
    const n = new THREE.Vector3(0, Math.sin(tilt), -Math.cos(tilt));
    if (side === -1) n.multiplyScalar(-1);
    n.applyAxisAngle(Y, twist * 0.5);
    this.normalSmooth.lerp(n, Math.min(1, dt * (sw ? 30 : 10))).normalize();
    const uHint = side === 1 ? new THREE.Vector3(0.72, 0.62, -0.25) : new THREE.Vector3(-0.72, 0.6, -0.25);
    if (!sw && s.mode === 'play') uHint.lerp(new THREE.Vector3(0.25, 0.85, -0.45), 0.5);
    if (s.mode === 'win') uHint.set(0.1, 1, 0.1);
    if (s.mode === 'lose' || s.mode === 'miss') uHint.set(0.2, -1, -0.3);
    if (s.mode === 'pump') uHint.set(0.15, 1, 0.2);
    const nz = this.normalSmooth.clone();
    const uy = uHint.clone().addScaledVector(nz, -uHint.dot(nz)).normalize();
    const ux = new THREE.Vector3().crossVectors(uy, nz).normalize();
    const nzo = new THREE.Vector3().crossVectors(ux, uy);
    // a lâmina vai até onde deve encontrar a bola; o punho fica atrás dela, na linha do cabo
    this.handRSmooth.lerp(handR, Math.min(1, dt * (sw ? 40 : 12)));
    const wristR = this.handRSmooth.clone().addScaledVector(uy, -(sw ? GRIP : GRIP * 0.5));
    this.handLSmooth.lerp(handL, Math.min(1, dt * (s.mode === 'serve' ? 30 : 14)));
    const showTrail = !!sw && sw.p > 0.34 && sw.p < 0.78 && sw.key !== 'fh_bloqueio' && sw.key !== 'bh_bloqueio';

    for (let i = 0; i < 2; i++) {
      const sh = P(this.shAnchor[i]);
      const target = i === 1 ? wristR : this.handLSmooth.clone();
      const out = i === 0 ? -1 : 1;
      const pole = i === 1 && side === -1 && swingW > 0.3
        ? new THREE.Vector3(0.7, 0.1, -0.5)
        : new THREE.Vector3(out * 0.65, -0.75, 0.35);
      const el = ik2(sh, target, UPPER, FORE, pole, new THREE.Vector3());
      this.seg(this.upper[i], sh, el);
      this.seg(this.fore[i], el, target);
      this.elbow[i].position.copy(el);
      if (i === 1) {
        this.paddle.position.copy(target);
        this.paddle.quaternion.setFromRotationMatrix(_m4.makeBasis(ux, uy, nzo));
      } else {
        this.handL.position.copy(target);
        const d = target.clone().sub(el).normalize();
        this.handL.quaternion.setFromUnitVectors(Y, d.negate());
      }
    }
    // depois do IK: o punho já foi trazido para dentro do alcance
    this.updateTrail(showTrail, wristR.clone().addScaledVector(uy, GRIP + 0.075), wristR.clone().addScaledVector(uy, GRIP - 0.045));
  }

  /** Libera a memória de vídeo do atleta. */
  dispose() {
    disposeTree(this.root);
  }

  private seg(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
    o.position.copy(a).add(b).multiplyScalar(0.5);
    const d = _seg.copy(b).sub(a);
    if (d.lengthSq() < 1e-10) return;
    // cilindro: +y aponta de b para a (topo mais largo na junta de cima)
    o.quaternion.setFromUnitVectors(Y, d.normalize().negate());
  }
}

/** Número da camisa estável para cada atleta. */
export const shirtNumber = (id: string) => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 1 + (h % 98);
};
