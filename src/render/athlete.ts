// Atleta 3D procedural (corpo em cápsulas) com animação de base, deslocamento, golpes e comemoração.
import * as THREE from 'three';
import type { Look } from '../data/content';
import type { ShotType } from '../game/shots';

type Pose = { rx: number; rz: number; ex: number; torso: number; crouch: number };

// Quadros-chave dos golpes (braço direito): preparação → contato → finalização.
const SWINGS: Record<string, [Pose, Pose, Pose]> = {
  fh_topspin: [{ rx: 0.1, rz: 1.0, ex: 0.5, torso: 0.7, crouch: 0.1 }, { rx: 1.0, rz: 0.55, ex: 0.7, torso: 0.0, crouch: 0.05 }, { rx: 2.4, rz: -0.6, ex: 1.6, torso: -0.6, crouch: 0 }],
  fh_corte: [{ rx: 1.4, rz: 0.9, ex: 1.3, torso: 0.4, crouch: 0.05 }, { rx: 0.9, rz: 0.4, ex: 0.6, torso: 0, crouch: 0.08 }, { rx: 0.6, rz: -0.3, ex: 0.3, torso: -0.3, crouch: 0.1 }],
  fh_smash: [{ rx: 2.2, rz: 1.2, ex: 1.6, torso: 0.8, crouch: 0 }, { rx: 1.5, rz: 0.4, ex: 0.4, torso: 0, crouch: 0 }, { rx: 0.5, rz: -0.7, ex: 0.2, torso: -0.8, crouch: 0.12 }],
  fh_bloqueio: [{ rx: 0.8, rz: 0.6, ex: 1.0, torso: 0.2, crouch: 0.06 }, { rx: 1.0, rz: 0.45, ex: 0.8, torso: 0, crouch: 0.06 }, { rx: 1.2, rz: 0.2, ex: 1.0, torso: -0.15, crouch: 0.06 }],
  bh_topspin: [{ rx: 0.6, rz: -0.9, ex: 1.6, torso: -0.5, crouch: 0.1 }, { rx: 1.2, rz: -0.3, ex: 0.9, torso: 0, crouch: 0.05 }, { rx: 1.9, rz: 0.6, ex: 0.5, torso: 0.4, crouch: 0 }],
  bh_corte: [{ rx: 1.3, rz: -0.7, ex: 1.8, torso: -0.4, crouch: 0.06 }, { rx: 0.9, rz: -0.3, ex: 1.0, torso: 0, crouch: 0.08 }, { rx: 0.6, rz: 0.3, ex: 0.5, torso: 0.2, crouch: 0.1 }],
  bh_bloqueio: [{ rx: 0.9, rz: -0.6, ex: 1.6, torso: -0.2, crouch: 0.06 }, { rx: 1.0, rz: -0.4, ex: 1.3, torso: 0, crouch: 0.06 }, { rx: 1.1, rz: -0.2, ex: 1.2, torso: 0.1, crouch: 0.06 }],
};
const READY: Pose = { rx: 0.75, rz: 0.15, ex: 1.25, torso: 0, crouch: 0.1 };

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  return { rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t, ex: a.ex + (b.ex - a.ex) * t, torso: a.torso + (b.torso - a.torso) * t, crouch: a.crouch + (b.crouch - a.crouch) * t };
}
const ease = (t: number) => t * t * (3 - 2 * t);

export interface AthleteState {
  vx: number; vz: number;
  mode: 'play' | 'serve' | 'toss' | 'win' | 'lose' | 'idle';
}

export class AthleteView {
  root = new THREE.Group();
  private hips = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private shR = new THREE.Group();
  private elR = new THREE.Group();
  private shL = new THREE.Group();
  private elL = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private kneeL = new THREE.Group();
  private kneeR = new THREE.Group();
  paddle = new THREE.Group();
  private swing: { key: string; t: number; dur: number } | null = null;
  private walk = 0;
  private time = Math.random() * 10;
  private celebrate = 0;
  facing = 1; // 1 = olha para -z (jogador 0); -1 = olha para +z

  constructor(look: Look, facing: 1 | -1, rubber = 0xd01818) {
    const mat = (c: number, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const skin = mat(look.skin, 0.6), shirt = mat(look.shirt, 0.8), shorts = mat(look.shorts, 0.8), trim = mat(look.trim, 0.6);
    const hair = mat(look.hair, 0.9), sock = mat(0xf2f2f2, 0.9), shoe = mat(look.trim, 0.5);
    const cap = (r: number, l: number, m: THREE.Material) => {
      const me = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 10), m);
      me.castShadow = true;
      return me;
    };
    this.facing = facing;
    this.root.rotation.y = facing === 1 ? 0 : Math.PI;

    // pernas
    for (const [leg, knee, sx] of [[this.legL, this.kneeL, -1], [this.legR, this.kneeR, 1]] as const) {
      leg.position.set(sx * 0.1, 0, 0);
      const thigh = cap(0.075, 0.3, shorts); thigh.position.y = -0.2;
      const thighSkin = cap(0.065, 0.16, skin); thighSkin.position.y = -0.33;
      leg.add(thigh, thighSkin);
      knee.position.y = -0.44;
      const shin = cap(0.058, 0.3, skin); shin.position.y = -0.2;
      const sk = cap(0.062, 0.1, sock); sk.position.y = -0.34;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.25), shoe);
      foot.position.set(0, -0.44, -0.05); foot.castShadow = true;
      knee.add(shin, sk, foot);
      leg.add(knee);
      this.hips.add(leg);
    }
    const pelvis = cap(0.14, 0.08, shorts); pelvis.rotation.z = Math.PI / 2; pelvis.position.y = 0.02;
    this.hips.add(pelvis);
    // tronco
    const chest = cap(0.16, 0.3, shirt); chest.position.y = 0.3; chest.scale.set(1.08, 1, 0.72);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.05, 0.24), trim); stripe.position.y = 0.42;
    const neck = cap(0.05, 0.06, skin); neck.position.y = 0.6;
    this.torso.add(chest, stripe, neck);
    this.hips.add(this.torso);
    // cabeça
    this.head.position.y = 0.73;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 14), skin); skull.scale.set(0.95, 1.08, 1); skull.castShadow = true;
    const eyeM = mat(0x111111, 0.3);
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), eyeM); e.position.set(sx * 0.036, 0.015, -0.094); this.head.add(e); }
    this.head.add(skull);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, look.hairStyle === 'raspado' ? 1.1 : 1.45), hair);
    hairCap.scale.set(0.97, 1.1, 1.03); hairCap.position.set(0, 0.012, 0.008); hairCap.castShadow = true;
    this.head.add(hairCap);
    if (look.hairStyle === 'longo') {
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.06), hair); back.position.set(0, -0.08, 0.085); this.head.add(back);
    } else if (look.hairStyle === 'coque') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), hair); bun.position.set(0, 0.07, 0.11); this.head.add(bun);
    }
    this.torso.add(this.head);
    // braços
    for (const [sh, el, sx] of [[this.shL, this.elL, -1], [this.shR, this.elR, 1]] as const) {
      sh.position.set(sx * 0.21, 0.5, 0);
      const up = cap(0.05, 0.2, shirt); up.position.y = -0.1;
      const upSkin = cap(0.045, 0.1, skin); upSkin.position.y = -0.2;
      sh.add(up, upSkin);
      el.position.y = -0.27;
      const fore = cap(0.042, 0.2, skin); fore.position.y = -0.13;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), skin); hand.position.y = -0.27;
      el.add(fore, hand);
      sh.add(el);
      this.torso.add(sh);
    }
    // raquete
    const blade = new THREE.Group();
    const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.008, 28), mat(0xc79a5e, 0.6));
    const red = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.004, 28), mat(rubber, 0.55));
    const black = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.004, 28), mat(0x141414, 0.55));
    red.position.y = 0.006; black.position.y = -0.006;
    blade.add(wood, red, black);
    blade.scale.set(1, 1, 1.1);
    blade.rotation.x = Math.PI / 2;
    blade.position.y = -0.17;
    for (const m of [wood, red, black]) m.castShadow = true;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.024), mat(0x8a5a30, 0.7));
    handle.position.y = -0.05;
    this.paddle.add(blade, handle);
    this.paddle.position.y = -0.27;
    this.elR.add(this.paddle);

    this.hips.position.y = 0.92;
    this.root.add(this.hips);
  }

  /** Inicia a animação de golpe. side: 1 forehand, -1 backhand. */
  startSwing(type: ShotType | 'saque', side: 1 | -1, dur = 0.34) {
    const t = type === 'saque' ? 'topspin' : type === 'flick' ? 'topspin' : type;
    let key = `${side === 1 ? 'fh' : 'bh'}_${t}`;
    if (!SWINGS[key]) key = side === 1 ? 'fh_topspin' : 'bh_topspin';
    this.swing = { key, t: 0, dur };
  }

  /** Ponto aproximado da raquete no mundo. */
  paddleWorld(out = new THREE.Vector3()) {
    return this.paddle.getWorldPosition(out);
  }

  update(dt: number, s: AthleteState) {
    this.time += dt;
    const sp = Math.hypot(s.vx, s.vz);
    this.walk += dt * (6 + sp * 5) * Math.min(1, sp * 1.5);
    const moving = Math.min(1, sp / 2.5);
    // pose do braço
    let pose = READY;
    if (this.swing) {
      this.swing.t += dt / this.swing.dur;
      const k = SWINGS[this.swing.key];
      const t = this.swing.t;
      if (t < 0.45) pose = lerpPose(lerpPose(READY, k[0], Math.min(1, t * 6)), k[1], ease(Math.max(0, (t - 0.15) / 0.3)));
      else if (t < 0.8) pose = lerpPose(k[1], k[2], ease((t - 0.45) / 0.35));
      else pose = lerpPose(k[2], READY, ease((t - 0.8) / 0.2));
      if (t >= 1) this.swing = null;
    }
    if (s.mode === 'serve') pose = { rx: 0.5, rz: 0.5, ex: 1.4, torso: 0.3, crouch: 0.12 };
    if (s.mode === 'toss') pose = { rx: 0.3, rz: 0.9, ex: 1.2, torso: 0.55, crouch: 0.08 };
    const celebrate = s.mode === 'win';
    this.celebrate = celebrate ? this.celebrate + dt : 0;

    this.shR.rotation.set(pose.rx, 0, pose.rz);
    this.elR.rotation.x = pose.ex;
    this.torso.rotation.y = -pose.torso * 0.8;
    // braço livre
    if (s.mode === 'serve' || s.mode === 'toss') {
      this.shL.rotation.set(s.mode === 'toss' ? 1.9 : 0.9, 0, -0.2);
      this.elL.rotation.x = s.mode === 'toss' ? 0.2 : 1.3;
    } else {
      this.shL.rotation.set(0.6 + Math.sin(this.time * 2) * 0.03, 0, -0.35);
      this.elL.rotation.x = 1.2;
    }
    // pernas: base aberta, joelhos flexionados, passos laterais
    const crouch = 0.1 + pose.crouch + moving * 0.05;
    const step = Math.sin(this.walk) * 0.45 * moving;
    // velocidade local (no referencial do atleta)
    const lx = s.vx * this.facing, lz = s.vz * this.facing;
    const lateral = Math.abs(lx) > Math.abs(lz);
    this.legL.rotation.set(crouch * 3 + (lateral ? 0 : step), 0, -0.18 + (lateral ? Math.max(0, step) * 0.5 : 0));
    this.legR.rotation.set(crouch * 3 - (lateral ? 0 : step), 0, 0.18 - (lateral ? Math.max(0, -step) * 0.5 : 0));
    this.kneeL.rotation.x = -crouch * 6;
    this.kneeR.rotation.x = -crouch * 6;
    this.hips.position.y = 0.95 - crouch * 0.45 + Math.abs(Math.sin(this.walk)) * 0.025 * moving + Math.sin(this.time * 3) * 0.005;
    this.hips.rotation.x = 0;
    this.torso.rotation.x = -(0.18 + crouch * 1.2 + pose.crouch);
    this.hips.rotation.z = -lx * 0.03;

    if (celebrate) {
      const c = this.celebrate;
      const jump = Math.max(0, Math.sin(c * 7)) * 0.12 * Math.exp(-c * 0.4);
      this.hips.position.y += jump;
      this.shL.rotation.set(2.9, 0, -0.3); this.elL.rotation.x = 0.2;
      this.shR.rotation.set(2.8 + Math.sin(c * 8) * 0.2, 0, 0.3);
      this.elR.rotation.x = 0.3;
      this.torso.rotation.x = 0.05;
    }
    if (s.mode === 'lose') {
      this.torso.rotation.x = -0.45;
      this.head.rotation.x = -0.35;
      this.shR.rotation.set(0.1, 0, 0.15); this.elR.rotation.x = 0.3;
      this.shL.rotation.set(0.1, 0, -0.15); this.elL.rotation.x = 0.3;
    } else this.head.rotation.x = 0.15;
  }
}
