// Texturas geradas em canvas (placas de patrocínio, rede, piso, telão).
import * as THREE from 'three';

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export function sponsorBoard(text: string, bg: number, fg = 0xffffff, accent = 0xf5d000) {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = hex(bg); g.fillRect(0, 0, w, h);
    g.fillStyle = hex(accent); g.fillRect(0, h - 10, w, 10);
    g.fillStyle = hex(fg);
    g.font = '900 78px "Barlow Condensed", Impact, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 - 2);
  });
}

export function netTexture() {
  const t = canvasTex(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(20,20,24,0.95)';
    g.lineWidth = 1.4;
    for (let x = 0; x <= w; x += 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(6, 1);
  return t;
}

export function woodFloor(base: number) {
  return canvasTex(512, 512, (g, w, h) => {
    const c = new THREE.Color(base);
    for (let i = 0; i < 16; i++) {
      const k = 0.85 + ((i * 37) % 11) / 40;
      g.fillStyle = `rgb(${(c.r * 255 * k) | 0},${(c.g * 255 * k) | 0},${(c.b * 255 * k) | 0})`;
      g.fillRect(0, i * 32, w, 32);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(0, i * 32, w, 1.5);
      const off = (i * 173) % w;
      g.fillRect(off, i * 32, 1.5, 32);
      g.fillRect((off + 260) % w, i * 32, 1.5, 32);
    }
    g.globalAlpha = 0.06;
    for (let i = 0; i < 400; i++) {
      g.fillStyle = i % 2 ? '#000' : '#fff';
      g.fillRect(Math.random() * w, Math.random() * h, 40 + Math.random() * 80, 1);
    }
  }, [6, 6]);
}

export function rubberFloor(base: number) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = hex(base); g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.08;
    for (let i = 0; i < 1800; i++) {
      g.fillStyle = i % 2 ? '#000' : '#fff';
      g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
  }, [8, 14]);
}

export interface Board { tex: THREE.CanvasTexture; draw: (lines: ScoreLines) => void }
export interface ScoreLines { names: [string, string]; points: [number, number]; games: [number, number]; server: 0 | 1; title: string; flags: [string, string] }

/** Telão com o placar (atualizado pela partida). */
export function scoreBoard(): Board {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (s: ScoreLines) => {
    g.fillStyle = '#07070c'; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#f5c400'; g.fillRect(0, 0, 1024, 70);
    g.fillStyle = '#111'; g.font = '900 52px "Barlow Condensed", Impact, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(s.title.toUpperCase(), 512, 37);
    for (let i = 0; i < 2; i++) {
      const y = 170 + i * 190;
      g.textAlign = 'left';
      g.fillStyle = '#9aa0b4'; g.font = '700 44px "Barlow Condensed", sans-serif';
      g.fillText(s.flags[i], 40, y - 40);
      g.fillStyle = '#ffffff'; g.font = '800 74px "Barlow Condensed", sans-serif';
      g.fillText(s.names[i].toUpperCase().slice(0, 16), 40, y + 25);
      if (s.server === i) { g.fillStyle = '#f5c400'; g.beginPath(); g.arc(620, y + 22, 16, 0, Math.PI * 2); g.fill(); }
      g.textAlign = 'center';
      g.fillStyle = '#1c1c28'; g.fillRect(680, y - 70, 120, 160);
      g.fillStyle = '#f5c400'; g.font = '900 110px "Barlow Condensed", sans-serif';
      g.fillText(String(s.games[i]), 740, y + 12);
      g.fillStyle = '#1c1c28'; g.fillRect(830, y - 70, 160, 160);
      g.fillStyle = '#ffffff';
      g.fillText(String(s.points[i]), 910, y + 12);
    }
    tex.needsUpdate = true;
  };
  return { tex, draw };
}
