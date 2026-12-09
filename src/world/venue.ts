// Arena: mesa oficial, rede, piso, placas, telão, arquibancada, juiz e luzes.
import * as THREE from 'three';
import { disposeTree } from '../render/dispose';
import { SPONSORS, type Arena } from '../data/content';
import { TABLE } from '../game/physics';
import { Crowd } from './crowd';
import { netTexture, rubberFloor, scoreBoard, sponsorBoard, woodFloor, type Board } from '../render/textures';

export interface Venue {
  group: THREE.Group;
  crowd: Crowd | null;
  board: Board;
  update: (dt: number) => void;
  /** A bola bateu na rede: ela balança. */
  netHit: (strength: number) => void;
  dispose: () => void;
}

const COURT_W = 8, COURT_L = 14;

export function buildVenue(arena: Arena, quality: 'baixa' | 'alta'): Venue {
  const g = new THREE.Group();
  const std = (c: number, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, shadow = true) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, y, z);
    b.castShadow = shadow; b.receiveShadow = true;
    g.add(b);
    return b;
  };

  // piso geral e quadra
  const floorMat = arena.id === 'clube'
    ? new THREE.MeshStandardMaterial({ map: woodFloor(arena.floor), roughness: 0.55 })
    : std(arena.floor, 0.85);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  g.add(floor);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W, COURT_L), new THREE.MeshStandardMaterial({ map: rubberFloor(arena.court), roughness: 0.75 }));
  court.rotation.x = -Math.PI / 2; court.position.y = 0.003; court.receiveShadow = true;
  g.add(court);

  // mesa
  const top = box(TABLE.W, 0.025, TABLE.L, std(arena.table, 0.42), 0, TABLE.H - 0.0125, 0);
  top.castShadow = true;
  const white = std(0xffffff, 0.4);
  const line = (w: number, d: number, x: number, z: number) => box(w, 0.002, d, white, x, TABLE.H + 0.001, z, false);
  line(TABLE.W, 0.02, 0, TABLE.HL - 0.01); line(TABLE.W, 0.02, 0, -TABLE.HL + 0.01);
  line(0.02, TABLE.L, TABLE.HW - 0.01, 0); line(0.02, TABLE.L, -TABLE.HW + 0.01, 0);
  line(0.003, TABLE.L, 0, 0);
  const frame = std(0x2a2c33, 0.5, 0.5);
  for (const sz of [-1, 1]) {
    box(TABLE.W - 0.2, 0.06, 0.06, frame, 0, TABLE.H - 0.08, sz * (TABLE.HL - 0.3));
    for (const sx of [-1, 1]) {
      box(0.05, TABLE.H - 0.1, 0.05, frame, sx * (TABLE.HW - 0.15), (TABLE.H - 0.1) / 2, sz * (TABLE.HL - 0.3));
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12), std(0x111111));
      wheel.rotation.z = Math.PI / 2; wheel.position.set(sx * (TABLE.HW - 0.15), 0.04, sz * (TABLE.HL - 0.3));
      g.add(wheel);
    }
    box(0.04, 0.04, TABLE.HL - 0.4, frame, 0, TABLE.H * 0.35, sz * (TABLE.HL / 2));
  }
  box(TABLE.W - 0.1, 0.012, TABLE.L - 0.1, std(0x15171c), 0, TABLE.H - 0.032, 0, false);

  // rede
  const netW = TABLE.W + TABLE.NET_OUT * 2;
  const netMat = new THREE.MeshStandardMaterial({ map: netTexture(), transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.9 });
  const net = new THREE.Mesh(new THREE.PlaneGeometry(netW, TABLE.NET_H - 0.012), netMat);
  net.position.set(0, TABLE.H + (TABLE.NET_H - 0.012) / 2, 0);
  g.add(net);
  let netShake = 0, netT = 0;
  box(netW, 0.014, 0.008, white, 0, TABLE.H + TABLE.NET_H - 0.007, 0);
  for (const sx of [-1, 1]) {
    box(0.025, TABLE.NET_H + 0.01, 0.025, std(0x111111, 0.4, 0.5), sx * (netW / 2 + 0.01), TABLE.H + TABLE.NET_H / 2, 0);
    box(0.06, 0.04, 0.08, std(0x111111, 0.4, 0.5), sx * (netW / 2 + 0.01), TABLE.H - 0.005, 0);
  }

  // placas ao redor da quadra
  const barrierH = 0.72;
  const boards: THREE.Texture[] = SPONSORS.map((s, i) => sponsorBoard(s, arena.barrier, 0xffffff, i % 2 ? 0xf5c400 : 0x4fd1ff));
  const segLen = 2;
  let k = 0;
  const addBarrier = (x: number, z: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(segLen - 0.04, barrierH, 0.05), [
      std(arena.barrier), std(arena.barrier), std(arena.barrier), std(arena.barrier),
      new THREE.MeshStandardMaterial({ map: boards[k++ % boards.length], roughness: 0.6, emissive: arena.neon ? 0xffffff : 0x000000, emissiveIntensity: arena.neon ? 0.25 : 0, emissiveMap: arena.neon ? boards[(k - 1) % boards.length] : null }),
      new THREE.MeshStandardMaterial({ map: boards[(k + 2) % boards.length], roughness: 0.6 }),
    ]);
    m.position.set(x, barrierH / 2, z); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  };
  for (let x = -COURT_W / 2 + segLen / 2; x < COURT_W / 2; x += segLen) { addBarrier(x, -COURT_L / 2, 0); addBarrier(x, COURT_L / 2, Math.PI); }
  for (let z = -COURT_L / 2 + segLen / 2; z < COURT_L / 2; z += segLen) {
    if (Math.abs(z) < 1.2 && arena.id !== 'clube') continue; // abertura para a mesa do juiz
    addBarrier(-COURT_W / 2, z, Math.PI / 2); addBarrier(COURT_W / 2, z, -Math.PI / 2);
  }

  // juiz e mesa de apoio
  const ux = -(COURT_W / 2 - 0.9);
  box(0.9, 0.04, 0.6, std(0x23252e, 0.5), ux, 0.74, 0);
  box(0.9, 0.7, 0.04, std(arena.barrier), ux, 0.37, 0.29);
  box(0.9, 0.7, 0.04, std(arena.barrier), ux, 0.37, -0.29);
  const flip = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.12), std(0x111111));
  flip.position.set(ux + 0.3, 0.86, 0); g.add(flip);
  const umpire = new THREE.Group();
  const shirt = std(0x1b2a4a, 0.8), skin = std(0xe0b48c, 0.6);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.4, 4, 10), shirt); body.position.y = 0.85;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), skin); head.position.y = 1.32;
  const chair = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.48, 0.45), std(0x333333)); chair.position.y = 0.24;
  umpire.add(body, head, chair);
  for (const m of [body, head, chair]) m.castShadow = true;
  umpire.position.set(ux - 0.6, 0, 0);
  umpire.rotation.y = Math.PI;
  g.add(umpire);

  // telão
  const board = scoreBoard();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: board.tex, toneMapped: false }));
  screen.position.set(0, 5.2, -COURT_L / 2 - 4.5);
  g.add(screen);
  const screenFrame = box(4.4, 2.3, 0.2, std(0x0a0a0a), 0, 5.2, -COURT_L / 2 - 4.62, false);
  screenFrame.castShadow = false;

  // paredes / arquibancadas
  let crowd: Crowd | null = null;
  const wallMat = std(arena.wall, 0.95);
  if (arena.stands) {
    const seats: { x: number; y: number; z: number; ry: number }[] = [];
    const tiers = quality === 'alta' ? 9 : 6;
    const standMat = std(arena.id === 'neon' ? 0x15121f : 0x2b2e3a, 0.9);
    const density = arena.crowd * (quality === 'alta' ? 1 : 0.45);
    const addStand = (axis: 'x' | 'z', sign: number, len: number, start: number) => {
      for (let t = 0; t < tiers; t++) {
        const d = start + t * 0.85, h = 0.45 + t * 0.5;
        if (axis === 'x') box(0.85, h, len, standMat, sign * (d + 0.42), h / 2, 0, false);
        else box(len, h, 0.85, standMat, 0, h / 2, sign * (d + 0.42), false);
        for (let s = -len / 2 + 0.35; s < len / 2; s += 0.62) {
          if (Math.random() > density) continue;
          const pos = axis === 'x' ? { x: sign * (d + 0.4), z: s } : { x: s, z: sign * (d + 0.4) };
          const ry = axis === 'x' ? (sign > 0 ? Math.PI / 2 : -Math.PI / 2) : (sign > 0 ? 0 : Math.PI);
          seats.push({ x: pos.x, y: h, z: pos.z, ry });
        }
      }
    };
    addStand('x', 1, COURT_L + 6, COURT_W / 2 + 1.5);
    addStand('x', -1, COURT_L + 6, COURT_W / 2 + 1.5);
    addStand('z', 1, COURT_W + 3, COURT_L / 2 + 1.5);
    const palette = arena.id === 'neon' ? [0x2a2a3a, 0xff2fa8, 0x29e0ff, 0x6a4cff, 0x202020] : [0xd62839, 0xf5c400, 0x1f4fa8, 0xffffff, 0x2a2a2a, 0x18a058];
    crowd = new Crowd(seats, palette);
    g.add(crowd.group);
    box(60, 20, 0.5, wallMat, 0, 10, -COURT_L / 2 - 6, false);
    box(60, 20, 0.5, wallMat, 0, 10, COURT_L / 2 + 10, false);
    box(0.5, 20, 60, wallMat, -COURT_W / 2 - 10, 10, 0, false);
    box(0.5, 20, 60, wallMat, COURT_W / 2 + 10, 10, 0, false);
  } else {
    // ginásio de clube: paredes próximas, janelas altas, cadeiras com alguns amigos
    box(30, 9, 0.4, wallMat, 0, 4.5, -COURT_L / 2 - 3, false);
    box(30, 9, 0.4, wallMat, 0, 4.5, COURT_L / 2 + 3, false);
    box(0.4, 9, 30, wallMat, -COURT_W / 2 - 4, 4.5, 0, false);
    box(0.4, 9, 30, wallMat, COURT_W / 2 + 4, 4.5, 0, false);
    const glass = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
    for (let z = -6; z <= 6; z += 3) {
      const w1 = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.6), glass);
      w1.position.set(-COURT_W / 2 - 3.78, 6, z); w1.rotation.y = Math.PI / 2; g.add(w1);
    }
    box(30, 1.2, 0.05, std(0x1f4fa8, 0.8), 0, 0.6, -COURT_L / 2 - 2.95, false);
    const seats: { x: number; y: number; z: number; ry: number }[] = [];
    for (let z = -5; z <= 5; z += 0.6) if (Math.random() < 0.5) seats.push({ x: COURT_W / 2 + 1.6, y: 0.45, z, ry: -Math.PI / 2 });
    for (let z = -5; z <= 5; z += 0.6) if (Math.random() < 0.35) seats.push({ x: -COURT_W / 2 - 1.6, y: 0.45, z, ry: Math.PI / 2 });
    for (const s of seats) box(0.45, 0.45, 0.45, std(0x3a3a44), s.x, 0.22, s.z, false);
    crowd = new Crowd(seats, [0x1f4fa8, 0xd62839, 0xf0f0f0, 0x18a058, 0x333333]);
    g.add(crowd.group);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), std(arena.wall, 1));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = arena.stands ? 16 : 9;
  g.add(ceil);

  // luzes
  const hemi = new THREE.HemisphereLight(0xffffff, 0x303040, arena.ambient);
  g.add(hemi);
  const key = new THREE.DirectionalLight(arena.light, arena.id === 'neon' ? 1.6 : 2.0);
  key.position.set(1.5, 8, 2.5);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  const sm = quality === 'alta' ? 2048 : 1024;
  key.shadow.mapSize.set(sm, sm);
  const sc = key.shadow.camera;
  sc.left = -4; sc.right = 4; sc.top = 6; sc.bottom = -6; sc.near = 1; sc.far = 20;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  g.add(key, key.target);
  const fill = new THREE.PointLight(arena.light, arena.id === 'clube' ? 25 : 40, 20, 2);
  fill.position.set(0, 6, 0);
  g.add(fill);
  // holofotes visíveis
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const z of [-3, 0, 3]) for (const x of [-2, 2]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.4), lampMat);
    lamp.position.set(x, arena.stands ? 9 : 7.5, z);
    g.add(lamp);
  }
  const animated: ((dt: number, t: number) => void)[] = [];
  if (arena.neon) {
    const cols = [0xff2fa8, 0x29e0ff, 0x8a5bff];
    const strips: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ color: cols[i] });
      strips.push(m);
      const y = 0.76 + i * 0.02;
      const ring = new THREE.Group();
      for (const [w, d, x, z] of [[COURT_W, 0.03, 0, -COURT_L / 2 - 0.03], [COURT_W, 0.03, 0, COURT_L / 2 + 0.03], [0.03, COURT_L, -COURT_W / 2 - 0.03, 0], [0.03, COURT_L, COURT_W / 2 + 0.03, 0]] as const) {
        if (i > 0) continue;
        const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, d), m); s.position.set(x, y, z); ring.add(s);
      }
      g.add(ring);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(3 + i * 1.6, 0.05, 8, 64), m);
      halo.rotation.x = Math.PI / 2; halo.position.y = 9 + i * 0.6;
      g.add(halo);
      animated.push((_dt, t) => { m.color.setHex(cols[i]).offsetHSL(Math.sin(t * 0.3 + i) * 0.05, 0, Math.sin(t * 2 + i) * 0.08); });
    }
    const pl = new THREE.PointLight(0xff2fa8, 25, 14, 2); pl.position.set(-4, 3, -4); g.add(pl);
    const pl2 = new THREE.PointLight(0x29e0ff, 25, 14, 2); pl2.position.set(4, 3, 4); g.add(pl2);
  }
  if (arena.id === 'mundial') {
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z] of [[-3, -4], [3, -4], [-3, 4], [3, 4]]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(1.6, 12, 24, 1, true), beamMat);
      beam.position.set(x * 0.6, 6, z * 0.6);
      g.add(beam);
    }
    // logo no piso
    const logo = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.32, 48), new THREE.MeshBasicMaterial({ color: 0xf5c400, transparent: true, opacity: 0.55 }));
    logo.rotation.x = -Math.PI / 2; logo.position.set(0, 0.006, 4.3); g.add(logo);
    const logo2 = logo.clone(); logo2.position.z = -4.3; g.add(logo2);
  }

  const fogColor = new THREE.Color(arena.fog);
  let t = 0;
  return {
    group: g,
    crowd,
    board,
    netHit(strength) { netShake = Math.min(1, netShake + strength); netT = 0; },
    update(dt) {
      t += dt;
      if (netShake > 0.001) {
        netT += dt;
        net.position.z = Math.sin(netT * 55) * 0.012 * netShake;
        net.rotation.x = Math.sin(netT * 55 + 0.6) * 0.05 * netShake;
        netShake *= Math.exp(-dt * 6);
      } else { net.position.z = 0; net.rotation.x = 0; }
      crowd?.update(dt);
      for (const a of animated) a(dt, t);
    },
    dispose() {
      disposeTree(g);
      void fogColor;
    },
  };
}
