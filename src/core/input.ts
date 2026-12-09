// Entrada: teclado, mouse, toque e controles (Gamepad API), com dois perfis de jogador.
import type { ShotType } from '../game/shots';

export interface PadSample {
  sx: number;            // direção na tela: -1 esquerda .. 1 direita
  sy: number;            // -1 baixo .. 1 cima
  pressed: ShotType | null; // botão apertado neste quadro
  anyPressed: boolean;
  mouse: { x: number; y: number; vx: number; vy: number } | null; // posição normalizada (-1..1) e velocidade
}

type Bind = { up: string[]; down: string[]; left: string[]; right: string[]; topspin: string[]; corte: string[]; smash: string[]; flick: string[] };

const SOLO: Bind = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  topspin: ['KeyJ', 'Space'], corte: ['KeyK'], smash: ['KeyL'], flick: ['KeyI'],
};
const P1: Bind = {
  up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  topspin: ['KeyF'], corte: ['KeyG'], smash: ['KeyH'], flick: ['KeyT'],
};
const P2: Bind = {
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  topspin: ['Numpad1', 'KeyM'], corte: ['Numpad2', 'Comma'], smash: ['Numpad3', 'Period'], flick: ['Numpad5', 'Slash'],
};

class InputManager {
  private down = new Set<string>();
  private hits = new Set<string>();
  private mouseBtn: ShotType | null = null;
  mouseActive = false;
  private mouse = { x: 0, y: 0, vx: 0, vy: 0, lx: 0, ly: 0, t: 0 };
  /** held: o analógico de toque está sendo segurado agora (só então ele manda na direção). */
  touch = { active: false, held: false, sx: 0, sy: 0, btn: null as ShotType | null };
  private padPrev: boolean[][] = [[], []];
  onAnyKey: ((code: string) => void) | null = null;
  enabled = true;

  attach(el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.enabled) e.preventDefault();
      if (!e.repeat) this.hits.add(e.code);
      this.down.add(e.code);
      this.onAnyKey?.(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      this.mouseActive = true;
    });
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.mouseActive = true;
      this.mouseBtn = e.button === 2 ? 'corte' : e.button === 1 ? 'smash' : 'topspin';
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // roda para cima = smash; para baixo = flick. Um gesto só por vez (trackpad manda dezenas de eventos de inércia).
    let wheelAt = 0;
    el.addEventListener('wheel', (e) => {
      const now = performance.now();
      const gap = now - wheelAt; wheelAt = now;
      if (gap < 350 || Math.abs(e.deltaY) < 4) return; // inércia ou toque leve no trackpad
      this.mouseBtn = e.deltaY < 0 ? 'smash' : 'flick';
    }, { passive: true });
  }

  isDown(code: string) { return this.down.has(code); }
  consume(code: string) { const h = this.hits.has(code); this.hits.delete(code); return h; }
  any(...codes: string[]) { return codes.some((c) => this.hits.has(c)); }

  private keyAxis(b: Bind) {
    const k = (a: string[]) => a.some((c) => this.down.has(c));
    return { sx: (k(b.right) ? 1 : 0) - (k(b.left) ? 1 : 0), sy: (k(b.up) ? 1 : 0) - (k(b.down) ? 1 : 0) };
  }
  private keyShot(b: Bind): ShotType | null {
    const h = (a: string[]) => a.some((c) => this.hits.has(c));
    if (h(b.smash)) return 'smash';
    if (h(b.corte)) return 'corte';
    if (h(b.flick)) return 'flick';
    if (h(b.topspin)) return 'topspin';
    return null;
  }

  private pad(i: number): { sx: number; sy: number; shot: ShotType | null } | null {
    const gp = navigator.getGamepads?.()[i];
    if (!gp) return null;
    const ax = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    let sx = ax(gp.axes[0] ?? 0), sy = -ax(gp.axes[1] ?? 0);
    const b = (n: number) => !!gp.buttons[n]?.pressed;
    if (b(14)) sx = -1; if (b(15)) sx = 1; if (b(12)) sy = 1; if (b(13)) sy = -1;
    const prev = this.padPrev[i];
    const edge = (n: number) => { const now = b(n); const was = prev[n]; prev[n] = now; return now && !was; };
    let shot: ShotType | null = null;
    if (edge(0)) shot = 'topspin';
    if (edge(1)) shot = 'corte';
    if (edge(2) || edge(3)) shot = 'smash';
    if (edge(5) || edge(4)) shot = 'flick';
    return { sx, sy, shot };
  }

  /** Amostra para um jogador. slot 0 em partida solo usa todos os métodos; em 2P cada um tem seu perfil. */
  sample(slot: 0 | 1, twoPlayers: boolean, dt: number): PadSample {
    const bind = twoPlayers ? (slot === 0 ? P1 : P2) : SOLO;
    const { sx: kx, sy: ky } = this.keyAxis(bind);
    let sx = kx, sy = ky;
    let pressed = this.keyShot(bind);
    const gp = this.pad(twoPlayers ? slot : 0);
    // o último aparelho usado manda: teclado ou controle desligam a mira pelo mouse
    if (kx !== 0 || ky !== 0 || (gp && (gp.sx !== 0 || gp.sy !== 0))) this.mouseActive = false;
    if (gp) {
      if (Math.abs(gp.sx) > Math.abs(sx)) sx = gp.sx;
      if (Math.abs(gp.sy) > Math.abs(sy)) sy = gp.sy;
      pressed = pressed ?? gp.shot;
    }
    let mouse: PadSample['mouse'] = null;
    if (slot === 0) {
      if (this.touch.held) {
        sx = this.touch.sx; sy = this.touch.sy;
      }
      if (this.touch.btn) { pressed = pressed ?? this.touch.btn; this.touch.btn = null; }
      if (!twoPlayers && this.mouseActive) {
        const m = this.mouse;
        const k = dt > 0 ? 1 / dt : 0;
        const vx = (m.x - m.lx) * k, vy = (m.y - m.ly) * k;
        m.vx = m.vx * 0.6 + vx * 0.4; m.vy = m.vy * 0.6 + vy * 0.4;
        m.lx = m.x; m.ly = m.y;
        mouse = { x: m.x, y: m.y, vx: m.vx, vy: m.vy };
        if (this.mouseBtn) { pressed = pressed ?? this.mouseBtn; this.mouseBtn = null; }
      }
    }
    return { sx, sy, pressed, anyPressed: pressed !== null, mouse };
  }

  /** Limpa os toques de tecla do quadro (chamar no fim do update). */
  endFrame() { this.hits.clear(); this.mouseBtn = null; }
  clearAll() {
    this.hits.clear(); this.mouseBtn = null;
    this.touch.btn = null; this.touch.held = false; this.touch.sx = this.touch.sy = 0;
  }
}

export const Input = new InputManager();
