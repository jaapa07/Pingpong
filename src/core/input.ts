// Entrada: teclado, mouse, toque e controles (Gamepad API), com dois perfis de jogador.
import type { ShotType } from '../game/shots';

export interface PadSample {
  sx: number;            // direção na tela: -1 esquerda .. 1 direita
  sy: number;            // -1 baixo .. 1 cima
  pressed: ShotType | null; // botão apertado neste quadro
  held: ShotType | null;    // golpe sendo segurado agora (carregando a força)
  released: ShotType | null; // golpe solto neste quadro (é quando a raquete bate)
  anyPressed: boolean;
  mouse: { x: number; y: number; vx: number; vy: number } | null; // posição normalizada (-1..1) e velocidade
}

type Bind = { up: string[]; down: string[]; left: string[]; right: string[]; topspin: string[]; corte: string[]; smash: string[]; flick: string[] };
export type KeyAction = keyof Bind;
export const KEY_ACTIONS: { id: KeyAction; label: string }[] = [
  { id: 'topspin', label: 'Topspin' }, { id: 'corte', label: 'Corte' }, { id: 'smash', label: 'Smash' }, { id: 'flick', label: 'Flick' },
  { id: 'up', label: 'Mira fundo / cima' }, { id: 'down', label: 'Mira curta / baixo' }, { id: 'left', label: 'Esquerda' }, { id: 'right', label: 'Direita' },
];
/** Tecla principal de cada ação no jogo solo (a que o jogador pode trocar). */
export const DEFAULT_KEYS: Record<KeyAction, string> = {
  up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', topspin: 'KeyJ', corte: 'KeyK', smash: 'KeyL', flick: 'KeyI',
};
/** Teclas extras fixas (setas e Espaço) que continuam valendo, a não ser que o jogador as use em outra ação. */
const EXTRA_KEYS: Partial<Record<KeyAction, string>> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', topspin: 'Space' };
/** Teclas reservadas: pausa, menus e sistema. */
export const RESERVED_KEYS = ['Escape', 'KeyP', 'Enter', 'Tab', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight'];
const CODE_RE = /^[A-Za-z0-9]{1,24}$/;

/** Devolve um mapa completo e válido (sem teclas reservadas nem repetidas). */
export function sanitizeKeys(raw: unknown): Record<KeyAction, string> {
  const out = { ...DEFAULT_KEYS };
  if (!raw || typeof raw !== 'object') return out;
  const used = new Set<string>();
  for (const { id } of KEY_ACTIONS) {
    const v = (raw as Record<string, unknown>)[id];
    if (typeof v === 'string' && CODE_RE.test(v) && !RESERVED_KEYS.includes(v) && !used.has(v)) out[id] = v;
    used.add(out[id]);
  }
  // um valor inválido que voltou ao padrão pode colidir com outra ação: nesse caso, todo o mapa volta ao padrão
  const all = Object.values(out);
  return new Set(all).size === all.length ? out : { ...DEFAULT_KEYS };
}

/** Atribui uma tecla a uma ação; se outra ação já usava essa tecla, as duas trocam. */
export function assignKey(map: Record<KeyAction, string>, action: KeyAction, code: string): Record<KeyAction, string> {
  const next = { ...map };
  const other = KEY_ACTIONS.find((a) => a.id !== action && next[a.id] === code);
  if (other) next[other.id] = next[action];
  next[action] = code;
  return next;
}

/** Nome curto e legível de uma tecla (KeyJ → J, ArrowUp → ↑, Space → Espaço). */
export function keyLabel(code: string): string {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return 'Num ' + code.slice(6);
  const names: Record<string, string> = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Espaço', ShiftLeft: 'Shift', ShiftRight: 'Shift dir.',
    ControlLeft: 'Ctrl', ControlRight: 'Ctrl dir.', AltLeft: 'Alt', AltRight: 'Alt Gr', Comma: ',', Period: '.', Slash: '/', Semicolon: 'Ç',
    Backspace: '⌫', CapsLock: 'Caps', Minus: '-', Equal: '=', BracketLeft: '´', BracketRight: '[', Backslash: ']', Quote: '~', IntlBackslash: '\\',
  };
  return names[code] ?? code;
}

function buildSolo(keys: Record<KeyAction, string>): Bind {
  const used = new Set(Object.values(keys));
  const b = {} as Bind;
  for (const { id } of KEY_ACTIONS) {
    const extra = EXTRA_KEYS[id];
    b[id] = extra && !used.has(extra) ? [keys[id], extra] : [keys[id]];
  }
  return b;
}

let SOLO: Bind = buildSolo(DEFAULT_KEYS);
let soloKeys = { ...DEFAULT_KEYS };
/** Aplica o mapa do jogador ao perfil solo. */
export function setSoloKeys(keys: Record<KeyAction, string>) { soloKeys = sanitizeKeys(keys); SOLO = buildSolo(soloKeys); }
/** Rótulo da tecla de uma ação no perfil solo (para dicas na tela). */
export function soloKeyLabel(a: KeyAction) { return keyLabel(soloKeys[a]); }
/** Todas as teclas de golpe do perfil solo (para "aperte qualquer golpe"). */
export function soloShotKeys() { return [...SOLO.topspin, ...SOLO.corte, ...SOLO.smash, ...SOLO.flick]; }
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
  private ups = new Set<string>();
  private mouseBtn: ShotType | null = null;
  private mouseHeld: ShotType | null = null;
  private mouseUp: ShotType | null = null;
  mouseActive = false;
  private mouse = { x: 0, y: 0, vx: 0, vy: 0, lx: 0, ly: 0, t: 0 };
  /** held: o analógico de toque está sendo segurado agora (só então ele manda na direção). */
  touch = { active: false, held: false, sx: 0, sy: 0, btn: null as ShotType | null, hold: null as ShotType | null, up: null as ShotType | null };
  private padPrev: boolean[][] = [[], []];
  private padUpPrev: boolean[][] = [[], []];
  onAnyKey: ((code: string) => void) | null = null;
  enabled = true;

  attach(el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && this.enabled) e.preventDefault();
      if (!e.repeat) this.hits.add(e.code);
      this.down.add(e.code);
      this.onAnyKey?.(e.code);
    });
    addEventListener('keyup', (e) => { if (this.down.delete(e.code)) this.ups.add(e.code); });
    addEventListener('blur', () => {
      // perdeu o foco segurando: solta tudo (senão o golpe ficaria carregando para sempre)
      this.down.forEach((c) => this.ups.add(c)); this.down.clear();
      if (this.mouseHeld) { this.mouseUp = this.mouseHeld; this.mouseHeld = null; }
    });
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
      this.mouseBtn = this.mouseHeld = e.button === 2 ? 'corte' : e.button === 1 ? 'smash' : 'topspin';
    });
    // solta em qualquer lugar da janela (o cursor pode sair do canvas enquanto segura)
    addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'mouse' || !this.mouseHeld) return;
      this.mouseUp = this.mouseHeld; this.mouseHeld = null;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // roda para cima = smash; para baixo = flick. Um gesto só por vez (trackpad manda dezenas de eventos de inércia).
    let wheelAt = 0;
    el.addEventListener('wheel', (e) => {
      const now = performance.now();
      const gap = now - wheelAt; wheelAt = now;
      if (gap < 350 || Math.abs(e.deltaY) < 4) return; // inércia ou toque leve no trackpad
      this.mouseBtn = this.mouseUp = e.deltaY < 0 ? 'smash' : 'flick'; // a roda é um toque: aperta e solta no mesmo quadro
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
  private keyHeld(b: Bind): ShotType | null {
    const k = (a: string[]) => a.some((c) => this.down.has(c));
    return k(b.smash) ? 'smash' : k(b.corte) ? 'corte' : k(b.flick) ? 'flick' : k(b.topspin) ? 'topspin' : null;
  }
  private keyReleased(b: Bind): ShotType | null {
    // só conta como soltar se nenhuma outra tecla da mesma ação continua apertada
    const r = (a: string[]) => a.some((c) => this.ups.has(c)) && !a.some((c) => this.down.has(c));
    return r(b.smash) ? 'smash' : r(b.corte) ? 'corte' : r(b.flick) ? 'flick' : r(b.topspin) ? 'topspin' : null;
  }

  private pad(i: number): { sx: number; sy: number; shot: ShotType | null; held: ShotType | null; up: ShotType | null } | null {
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
    const of = (n: number): ShotType => (n === 0 ? 'topspin' : n === 1 ? 'corte' : n <= 3 ? 'smash' : 'flick');
    const btns = [0, 1, 2, 3, 4, 5];
    const heldN = btns.find((n) => b(n));
    const prevUp = this.padUpPrev[i];
    let up: ShotType | null = null;
    for (const n of btns) { const now = b(n); if (prevUp[n] && !now) up = of(n); prevUp[n] = now; }
    return { sx, sy, shot, held: heldN === undefined ? null : of(heldN), up };
  }

  /** Amostra para um jogador. slot 0 em partida solo usa todos os métodos; em 2P cada um tem seu perfil. */
  sample(slot: 0 | 1, twoPlayers: boolean, dt: number): PadSample {
    const bind = twoPlayers ? (slot === 0 ? P1 : P2) : SOLO;
    const { sx: kx, sy: ky } = this.keyAxis(bind);
    let sx = kx, sy = ky;
    let pressed = this.keyShot(bind);
    let held = this.keyHeld(bind);
    let released = this.keyReleased(bind);
    const gp = this.pad(twoPlayers ? slot : 0);
    // o último aparelho usado manda: teclado ou controle desligam a mira pelo mouse
    if (kx !== 0 || ky !== 0 || (gp && (gp.sx !== 0 || gp.sy !== 0))) this.mouseActive = false;
    if (gp) {
      if (Math.abs(gp.sx) > Math.abs(sx)) sx = gp.sx;
      if (Math.abs(gp.sy) > Math.abs(sy)) sy = gp.sy;
      pressed = pressed ?? gp.shot;
      held = held ?? gp.held;
      released = released ?? gp.up;
    }
    let mouse: PadSample['mouse'] = null;
    if (slot === 0) {
      if (this.touch.held) {
        sx = this.touch.sx; sy = this.touch.sy;
      }
      if (this.touch.btn) { pressed = pressed ?? this.touch.btn; this.touch.btn = null; }
      held = held ?? this.touch.hold;
      if (this.touch.up) { released = released ?? this.touch.up; this.touch.up = null; }
      if (!twoPlayers && this.mouseActive) {
        const m = this.mouse;
        const k = dt > 0 ? 1 / dt : 0;
        const vx = (m.x - m.lx) * k, vy = (m.y - m.ly) * k;
        m.vx = m.vx * 0.6 + vx * 0.4; m.vy = m.vy * 0.6 + vy * 0.4;
        m.lx = m.x; m.ly = m.y;
        mouse = { x: m.x, y: m.y, vx: m.vx, vy: m.vy };
        if (this.mouseBtn) { pressed = pressed ?? this.mouseBtn; this.mouseBtn = null; }
        held = held ?? this.mouseHeld;
        if (this.mouseUp) { released = released ?? this.mouseUp; this.mouseUp = null; }
      }
    }
    return { sx, sy, pressed, held, released, anyPressed: pressed !== null, mouse };
  }

  /** Limpa os toques de tecla do quadro (chamar no fim do update). */
  endFrame() { this.hits.clear(); this.ups.clear(); this.mouseBtn = null; this.mouseUp = null; }
  clearAll() {
    this.hits.clear(); this.ups.clear(); this.mouseBtn = null; this.mouseUp = null; this.mouseHeld = null;
    this.touch.btn = null; this.touch.hold = null; this.touch.up = null; this.touch.held = false; this.touch.sx = this.touch.sy = 0;
  }
}

export const Input = new InputManager();
