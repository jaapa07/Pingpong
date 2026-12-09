// Efeitos: bola, rastro colorido pelo spin, anéis de quique, faíscas de impacto, marcador de assistência e confete.
import * as THREE from 'three';
import { R, TABLE } from '../game/physics';

/** Textura da bola: faixa e marca que deixam o giro (spin) visível. */
function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#f08a24'; g.fillRect(0, 29, 128, 6);       // faixa no equador
  g.fillStyle = '#d0302a';
  for (const x of [32, 96]) { g.beginPath(); g.arc(x, 16, 7, 0, Math.PI * 2); g.fill(); } // marcas
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const RING_GEO = new THREE.RingGeometry(0.02, 0.035, 24);

export class Fx {
  /** Spin da bola (rad/s); a bola gira em câmera lenta proporcional, para o efeito ficar visível. */
  spin = new THREE.Vector3();
  private spinAxis = new THREE.Vector3();
  group = new THREE.Group();
  ball: THREE.Mesh;
  private shadow: THREE.Mesh;
  private trail: THREE.Mesh[] = [];
  private trailPos: THREE.Vector3[] = [];
  private trailColor = new THREE.Color(0xffffff);
  private rings: { m: THREE.Mesh; t: number }[] = [];
  private sparks: THREE.Points;
  private sparkVel: THREE.Vector3[] = [];
  private sparkLife: number[] = [];
  marker: THREE.Mesh;
  contact: THREE.Mesh;
  /** Mira: onde o próximo golpe deve cair na mesa adversária. */
  aim = new THREE.Group();
  /** Sinal de timing: anel que encolhe até encaixar no anel-alvo no momento ideal de apertar. */
  private timing = new THREE.Group();
  private timingOuter: THREE.Mesh;
  private timingInner: THREE.Mesh;
  private confetti: THREE.InstancedMesh | null = null;
  private confettiState: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3 }[] = [];

  constructor() {
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(R * 1.15, 24, 16), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35, emissive: 0x332a1a, emissiveIntensity: 0.4 }));
    this.ball.castShadow = true;
    this.group.add(this.ball);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(R * 1.3, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;
    this.group.add(this.shadow);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(R * (1 - i * 0.06), 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32 * (1 - i / 14), depthWrite: false }));
      m.visible = false;
      this.trail.push(m); this.group.add(m);
    }
    const n = 80;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff0b0, size: 0.025, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    for (let i = 0; i < n; i++) { this.sparkVel.push(new THREE.Vector3()); this.sparkLife.push(0); }
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.075, 28), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.8, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    this.group.add(this.marker);
    this.contact = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 32), new THREE.MeshBasicMaterial({ color: 0x4fd1ff, transparent: true, opacity: 0.55, depthWrite: false }));
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.visible = false;
    this.group.add(this.contact);

    const aimMat = new THREE.MeshBasicMaterial({ color: 0x5fe3ff, transparent: true, opacity: 0.85, depthWrite: false });
    const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.135, 32), aimMat);
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), aimMat);
    this.aim.add(aimRing, dot);
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.06), aimMat);
      const a = (i * Math.PI) / 2;
      tick.position.set(Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0);
      tick.rotation.z = a + Math.PI / 2;
      this.aim.add(tick);
    }
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.visible = false;
    this.aim.renderOrder = 2;
    this.group.add(this.aim);

    this.timingInner = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.072, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, depthTest: false }));
    this.timingOuter = new THREE.Mesh(new THREE.RingGeometry(0.066, 0.08, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false }));
    this.timing.add(this.timingInner, this.timingOuter);
    this.timing.visible = false;
    this.timing.renderOrder = 5;
    this.timingInner.renderOrder = 5; this.timingOuter.renderOrder = 6;
    this.group.add(this.timing);
  }

  /** Mostra a mira na mesa. */
  showAim(x: number, z: number, on: boolean) {
    this.aim.visible = on;
    if (on) this.aim.position.set(x, TABLE.H + 0.006, z);
  }

  /**
   * Anel de timing no ponto de contato. k = tempo até o momento ideal de apertar (s): > 0 encolhendo,
   * perto de 0 = agora (dourado), < 0 = passou (some).
   */
  showTiming(p: THREE.Vector3 | null, k: number, cam: THREE.Camera, pressed = false) {
    if (!p || k < -0.12) { this.timing.visible = false; return; }
    this.timing.visible = true;
    this.timing.position.copy(p);
    this.timing.quaternion.copy(cam.quaternion);
    const now = Math.abs(k) < 0.04;
    const scale = 1 + Math.max(0, k) * 6;
    this.timingOuter.scale.setScalar(scale);
    const om = this.timingOuter.material as THREE.MeshBasicMaterial, im = this.timingInner.material as THREE.MeshBasicMaterial;
    const col = pressed ? 0x7fe0a0 : now ? 0xffd400 : 0xffffff;
    om.color.setHex(col); im.color.setHex(now || pressed ? col : 0xffffff);
    om.opacity = Math.min(0.95, 0.3 + (1 - Math.min(1, Math.max(0, k) / 0.6)) * 0.7) * (k < 0 ? Math.max(0, 1 + k / 0.12) : 1);
    im.opacity = 0.75 * (k < 0 ? Math.max(0, 1 + k / 0.12) : 1);
    this.timingInner.scale.setScalar(now ? 1.15 : 1);
  }

  setBall(x: number, y: number, z: number, visible = true) {
    this.ball.position.set(x, y, z);
    this.ball.visible = visible;
    const onTable = Math.abs(x) <= TABLE.HW && Math.abs(z) <= TABLE.HL;
    const sy = onTable ? TABLE.H + 0.002 : 0.006;
    this.shadow.visible = visible && y > sy;
    this.shadow.position.set(x, sy, z);
    const h = Math.max(0, y - sy);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.05, 0.4 - h * 0.25);
    this.shadow.scale.setScalar(1 + h * 0.8);
  }

  /** Cor do rastro: vermelho = topspin, azul = backspin, branco = sem efeito, dourado = smash. */
  setTrailColor(top: number, smash = false) {
    if (smash) this.trailColor.setHex(0xffc400);
    else if (top > 60) this.trailColor.setHex(0xff5a4a).lerp(new THREE.Color(0xffffff), Math.max(0, 1 - top / 300));
    else if (top < -60) this.trailColor.setHex(0x4fb8ff).lerp(new THREE.Color(0xffffff), Math.max(0, 1 + top / 300));
    else this.trailColor.setHex(0xffffff);
  }

  clearTrail() { this.trailPos.length = 0; for (const t of this.trail) t.visible = false; }

  ring(x: number, y: number, z: number, color = 0xffffff, size = 1) {
    const m = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y + 0.003, z);
    m.scale.setScalar(size);
    this.group.add(m);
    this.rings.push({ m, t: 0 });
  }

  burst(p: THREE.Vector3, n: number, power: number, color = 0xfff0b0) {
    (this.sparks.material as THREE.PointsMaterial).color.setHex(color);
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    let made = 0;
    for (let i = 0; i < this.sparkLife.length && made < n; i++) {
      if (this.sparkLife[i] > 0) continue;
      this.sparkLife[i] = 0.25 + Math.random() * 0.25;
      this.sparkVel[i].set((Math.random() - 0.5), Math.random() * 0.8, (Math.random() - 0.5)).normalize().multiplyScalar(power * (0.5 + Math.random()));
      pos.setXYZ(i, p.x, p.y, p.z);
      made++;
    }
    pos.needsUpdate = true;
  }

  startConfetti(scene: THREE.Object3D) {
    if (this.confetti) return;
    const n = 260;
    const colors = [0xf5c400, 0xffffff, 0xd62839, 0x1f4fa8, 0x18a058];
    this.confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.03), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      c.setHex(colors[i % colors.length]);
      this.confetti.setColorAt(i, c);
      this.confettiState.push({ p: new THREE.Vector3((Math.random() - 0.5) * 6, 6 + Math.random() * 4, (Math.random() - 0.5) * 8), v: new THREE.Vector3((Math.random() - 0.5) * 0.5, -0.6 - Math.random() * 0.6, (Math.random() - 0.5) * 0.5), r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0), w: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6) });
    }
    this.confetti.frustumCulled = false;
    scene.add(this.confetti);
  }
  stopConfetti() {
    if (!this.confetti) return;
    this.confetti.removeFromParent();
    this.confetti.geometry.dispose();
    this.confetti = null;
    this.confettiState = [];
  }

  update(dt: number, trailOn: boolean) {
    const w = this.spin.length();
    if (w > 1 && this.ball.visible) {
      this.spinAxis.copy(this.spin).divideScalar(w);
      this.ball.rotateOnWorldAxis(this.spinAxis, Math.min(w, 400) * 0.06 * dt);
    }
    // rastro
    if (trailOn && this.ball.visible) {
      this.trailPos.unshift(this.ball.position.clone());
      if (this.trailPos.length > this.trail.length * 2) this.trailPos.pop();
    } else this.trailPos.length = 0;
    this.trail.forEach((m, i) => {
      const p = this.trailPos[i * 2 + 1];
      m.visible = !!p;
      if (p) { m.position.copy(p); (m.material as THREE.MeshBasicMaterial).color.copy(this.trailColor); }
    });
    // anéis
    this.rings = this.rings.filter((r) => {
      r.t += dt;
      r.m.scale.multiplyScalar(1 + dt * 6);
      (r.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - r.t * 2.5);
      if (r.t > 0.4) { r.m.removeFromParent(); (r.m.material as THREE.Material).dispose(); return false; }
      return true;
    });
    // faíscas
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.sparkLife.length; i++) {
      if (this.sparkLife[i] <= 0) { pos.setXYZ(i, 0, -10, 0); continue; }
      this.sparkLife[i] -= dt;
      const v = this.sparkVel[i];
      v.y -= 6 * dt;
      pos.setXYZ(i, pos.getX(i) + v.x * dt, pos.getY(i) + v.y * dt, pos.getZ(i) + v.z * dt);
    }
    pos.needsUpdate = true;
    // confete
    if (this.confetti) {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
      this.confettiState.forEach((c, i) => {
        c.p.addScaledVector(c.v, dt);
        c.p.x += Math.sin(c.p.y * 3 + i) * dt * 0.3;
        if (c.p.y < 0.02) { c.p.y = 7 + Math.random() * 3; }
        c.r.x += c.w.x * dt; c.r.y += c.w.y * dt;
        q.setFromEuler(c.r);
        m.compose(c.p, q, s);
        this.confetti!.setMatrixAt(i, m);
      });
      this.confetti.instanceMatrix.needsUpdate = true;
    }
    // pulsa o marcador
    if (this.marker.visible) this.marker.scale.setScalar(1 + Math.sin(performance.now() / 120) * 0.1);
  }
}
