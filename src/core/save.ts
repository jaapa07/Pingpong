// Salvamento em localStorage (opções e carreira). Funciona mesmo se o armazenamento estiver bloqueado.
import { isMobile } from './platform';
import { DEFAULT_KEYS, sanitizeKeys, type KeyAction } from './input';

export interface Options {
  music: number;
  sfx: number;
  crowd: number;
  voice: number;
  quality: 'baixa' | 'alta';
  camera: 'atras' | 'alta' | 'dinamica';
  speed: number;        // ritmo do jogo (escala de tempo)
  assist: boolean;      // mostra onde a bola vai chegar, a mira e o anel de timing
  movement: 'auto' | 'manual'; // auto: o atleta vai até a bola e o direcional só mira
  replays: boolean;
  shake: boolean;
  difficulty: string;
  textSize: 'normal' | 'grande';
  autoBlock: boolean;   // ajuda: sem golpe, o atleta bloqueia sozinho (desligado = você precisa bater)
  keys: Record<KeyAction, string>; // teclas do jogo solo, trocáveis em Opções > Controles
}

/** Quem pediu menos movimento ao sistema começa sem tremor nem câmera lenta. */
const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const DEFAULT_OPTIONS: Options = {
  music: 0.45, sfx: 0.9, crowd: 0.6, voice: 0.9,
  quality: isMobile ? 'baixa' : 'alta', camera: 'atras', speed: 0.72, assist: true, movement: 'auto', replays: true, shake: !reducedMotion, difficulty: 'amador', textSize: 'normal', autoBlock: false,
  keys: { ...DEFAULT_KEYS },
};

const KEY_OPT = 'mesa-de-ouro:opcoes';

/** Valores aceitos para cada opção de texto (um save antigo ou editado não pode quebrar o jogo). */
const ENUMS: Partial<Record<keyof Options, readonly string[]>> = {
  quality: ['baixa', 'alta'], camera: ['atras', 'alta', 'dinamica'], movement: ['auto', 'manual'],
  difficulty: ['iniciante', 'amador', 'pro', 'lenda'], textSize: ['normal', 'grande'],
};
const RANGES: Partial<Record<keyof Options, [number, number]>> = { speed: [0.4, 1.2] };

/** Fica só com o que tem o tipo certo; o resto volta ao padrão. */
export function sanitizeOptions(raw: unknown): Options {
  const o = { ...DEFAULT_OPTIONS } as Record<string, unknown>;
  if (!raw || typeof raw !== 'object') return o as unknown as Options;
  for (const [k, def] of Object.entries(DEFAULT_OPTIONS)) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v !== typeof def) continue;
    if (typeof v === 'number') {
      const [lo, hi] = RANGES[k as keyof Options] ?? [0, 1];
      if (!Number.isFinite(v)) continue;
      o[k] = Math.max(lo, Math.min(hi, v));
    } else if (typeof v === 'string') {
      const allowed = ENUMS[k as keyof Options];
      if (!allowed || allowed.includes(v)) o[k] = v;
    } else if (k === 'keys') o[k] = sanitizeKeys(v);
    else o[k] = v;
  }
  o.keys = sanitizeKeys(o.keys);
  return o as unknown as Options;
}

export function loadOptions(): Options {
  try {
    const raw = localStorage.getItem(KEY_OPT);
    if (raw) return sanitizeOptions(JSON.parse(raw));
  } catch { /* sem armazenamento ou JSON quebrado */ }
  return { ...DEFAULT_OPTIONS };
}

export function saveOptions(o: Options) {
  try { localStorage.setItem(KEY_OPT, JSON.stringify(o)); } catch { /* ok */ }
}

export function loadJSON<T>(key: string): T | null {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
export function saveJSON(key: string, v: unknown) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ok */ }
}
export function removeKey(key: string) {
  try { localStorage.removeItem(key); } catch { /* ok */ }
}
