// Torcida instanciada: corpo + cabeça por torcedor, com balanço, comemoração e ola.
import * as THREE from 'three';

export class Crowd {
  group = new THREE.Group();
  private bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private seats: { x: number; y: number; z: number; ry: number; phase: number; fan: number }[] = [];
  private excite = 0;
  private wave = -1;
  private time = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();
  private e = new THREE.Euler();

  constructor(seats: { x: number; y: number; z: number; ry: number }[], palette: number[]) {
    const n = seats.length;
    const bodyGeo = new THREE.CapsuleGeometry(0.17, 0.42, 3, 8);
    bodyGeo.translate(0, 0.38, 0);
    const headGeo = new THREE.SphereGeometry(0.11, 10, 8);
    headGeo.translate(0, 0.82, 0);
    this.bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), Math.max(1, n));
    this.heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), Math.max(1, n));
    const skins = [0xf6dcc8, 0xeccaa8, 0xe0b48c, 0xc98e62, 0x9c6a44, 0x6e4a30];
    const c = new THREE.Color();
    seats.forEach((st, i) => {
      this.seats.push({ ...st, phase: Math.random() * 10, fan: Math.random() });
      c.setHex(palette[(Math.random() * palette.length) | 0]).offsetHSL(0, 0, (Math.random() - 0.5) * 0.15);
      this.bodies.setColorAt(i, c);
      c.setHex(skins[(Math.random() * skins.length) | 0]);
      this.heads.setColorAt(i, c);
    });
    this.bodies.count = this.heads.count = n;
    this.group.add(this.bodies, this.heads);
    this.update(0);
  }

  cheer(level: number) { this.excite = Math.max(this.excite, level); }
  startWave() { this.wave = 0; }

  update(dt: number) {
    this.time += dt;
    this.excite = Math.max(0, this.excite - dt * 0.35);
    if (this.wave >= 0) { this.wave += dt * 0.9; if (this.wave > 2.2) this.wave = -1; }
    for (let i = 0; i < this.seats.length; i++) {
      const st = this.seats[i];
      const t = this.time + st.phase;
      let up = Math.sin(t * 1.3) * 0.015;
      let arms = 0;
      if (this.excite > 0.05) {
        const j = Math.max(0, Math.sin(t * (7 + st.fan * 3))) * 0.18 * this.excite * (0.4 + st.fan);
        up += j; arms = this.excite;
      }
      if (this.wave >= 0) {
        const ang = (Math.atan2(st.z, st.x) + Math.PI) / (Math.PI * 2);
        const d = Math.abs(ang - (this.wave % 1));
        if (d < 0.05) up += (0.05 - d) * 8;
      }
      this.p.set(st.x, st.y + up, st.z);
      this.e.set(0, st.ry + Math.sin(t * 0.7) * 0.08, Math.sin(t * 2.1) * 0.03 * (1 + arms * 3));
      this.q.setFromEuler(this.e);
      this.s.set(1, 1 + arms * 0.06, 1);
      this.m.compose(this.p, this.q, this.s);
      this.bodies.setMatrixAt(i, this.m);
      this.heads.setMatrixAt(i, this.m);
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
  }
}
