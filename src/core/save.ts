// Salvamento em localStorage (opções e carreira). Funciona mesmo se o armazenamento estiver bloqueado.
import { isMobile } from './platform';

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
}

export const DEFAULT_OPTIONS: Options = {
  music: 0.45, sfx: 0.9, crowd: 0.6, voice: 0.9,
  quality: isMobile ? 'baixa' : 'alta', camera: 'atras', speed: 0.72, assist: true, movement: 'auto', replays: true, shake: true, difficulty: 'amador',
};

const KEY_OPT = 'mesa-de-ouro:opcoes';

export function loadOptions(): Options {
  try {
    const raw = localStorage.getItem(KEY_OPT);
    if (raw) return { ...DEFAULT_OPTIONS, ...JSON.parse(raw) };
  } catch { /* sem armazenamento */ }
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
