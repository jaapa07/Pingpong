// Conquistas e desafio do dia. Tudo salvo no aparelho (localStorage).
import { loadJSON, saveJSON } from '../core/save';
import { ARENAS, DIFFICULTIES, RIVALS, type Arena, type Athlete, type Difficulty } from '../data/content';

export interface Achievement { id: string; name: string; desc: string }

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'tutorial', name: 'Primeiras raquetadas', desc: 'Concluir o tutorial' },
  { id: 'win1', name: 'Primeira vitória', desc: 'Vencer uma partida contra a CPU' },
  { id: 'ace', name: 'Saque indefensável', desc: 'Fazer um ace' },
  { id: 'rally20', name: 'Paredão', desc: 'Jogar um rali de 20 golpes' },
  { id: 'speed80', name: 'Canhão', desc: 'Bater uma bola a 80 km/h ou mais' },
  { id: 'clean', name: 'Pneu', desc: 'Vencer um game sem perder ponto' },
  { id: 'comeback', name: 'Virada', desc: 'Vencer uma partida depois de perder o 1º game' },
  { id: 'pro', name: 'Profissional', desc: 'Vencer na dificuldade Profissional' },
  { id: 'lenda', name: 'Lendário', desc: 'Vencer na dificuldade Lenda' },
  { id: 'title', name: 'Campeão', desc: 'Ganhar um torneio da carreira' },
  { id: 'top10', name: 'Elite', desc: 'Entrar no top 10 do ranking' },
  { id: 'world', name: 'Número 1', desc: 'Chegar ao topo do ranking mundial' },
  { id: 'train2000', name: 'Mira afiada', desc: 'Fazer 2.000 pontos no treino' },
  { id: 'daily', name: 'Desafio aceito', desc: 'Vencer um desafio do dia' },
  { id: 'daily5', name: 'Rotina de atleta', desc: 'Vencer 5 desafios do dia' },
];

const KEY = 'mesa-de-ouro:conquistas';
interface Store { got: Record<string, number>; daily: { last: string; wins: number } }

function load(): Store {
  const s = loadJSON<Store>(KEY);
  return {
    got: s && typeof s.got === 'object' && s.got ? s.got : {},
    daily: s && s.daily && typeof s.daily.wins === 'number' ? s.daily : { last: '', wins: 0 },
  };
}

export const unlocked = () => load().got;

/** Libera as conquistas e devolve só as novas (para avisar o jogador). */
export function unlock(ids: string[]): Achievement[] {
  const s = load();
  const fresh = ACHIEVEMENTS.filter((a) => ids.includes(a.id) && !s.got[a.id]);
  if (!fresh.length) return [];
  for (const a of fresh) s.got[a.id] = Date.now();
  saveJSON(KEY, s);
  return fresh;
}

// ------------------------------------------------------------------ desafio do dia
export interface Daily { key: string; opp: Athlete; diff: Difficulty; arena: Arena; bestOf: number; done: boolean; wins: number }

/** Data local no formato AAAA-MM-DD. */
export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** O mesmo desafio para todo mundo no mesmo dia (semente pela data). */
export function dailyChallenge(d = new Date()): Daily {
  const key = todayKey(d);
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = (n: number) => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) % n; };
  const s = load();
  return {
    key,
    opp: RIVALS[r(RIVALS.length)],
    diff: DIFFICULTIES[1 + r(DIFFICULTIES.length - 1)],   // de Amador para cima
    arena: ARENAS[r(ARENAS.length)],
    bestOf: r(3) === 0 ? 3 : 1,
    done: s.daily.last === key,
    wins: s.daily.wins,
  };
}

export function winDaily(key: string) {
  const s = load();
  if (s.daily.last === key) return s.daily.wins;
  s.daily = { last: key, wins: s.daily.wins + 1 };
  saveJSON(KEY, s);
  return s.daily.wins;
}
