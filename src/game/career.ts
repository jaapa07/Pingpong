// Carreira: ranking de 64 atletas, temporada de torneios com chave, pontos, prêmios e evolução.
import { loadJSON, removeKey, saveJSON } from '../core/save';
import {
  clampAttr, COUNTRIES, FIRST_NAMES, HAIR_COLORS, LAST_NAMES, overall, RIVALS, SHIRT_COLORS, SKIN_COLORS, TOURNAMENTS,
  type Athlete, type Attrs, type Style, type Tournament,
} from '../data/content';

const KEY = 'mesa-de-ouro:carreira-v1';
export const PLAYER_ID = 'voce';

export interface RankEntry { id: string; points: number; athlete: Athlete }

export interface RunMatch { a: string; b: string; winner: string | null; score: string }
export interface TournamentRun {
  id: string;
  rounds: RunMatch[][];
  round: number;
  alive: boolean;
  finished: boolean;
}

export interface CareerSave {
  version: 1;
  season: number;
  event: number;           // quantos torneios disputados na temporada
  money: number;
  xp: number;
  wins: number;
  losses: number;
  titles: { name: string; season: number }[];
  log: { season: number; name: string; result: string; points: number }[];
  ranking: RankEntry[];
  run: TournamentRun | null;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[(Math.random() * arr.length) | 0];

function genAthlete(id: string, level: number): Athlete {
  const style: Style = pick(['atacante', 'atacante', 'equilibrado', 'equilibrado', 'defensor']);
  const base = level;
  const j = () => clampAttr(base + rnd(-9, 9));
  const attrs: Attrs = { forca: j(), efeito: j(), controle: j(), velocidade: j(), reflexo: j() };
  if (style === 'atacante') attrs.forca = clampAttr(attrs.forca + 6);
  if (style === 'defensor') { attrs.efeito = clampAttr(attrs.efeito + 6); attrs.forca = clampAttr(attrs.forca - 5); }
  return {
    id, name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`, nick: '', country: pick(COUNTRIES), style, attrs,
    look: { skin: pick(SKIN_COLORS), hair: pick(HAIR_COLORS), hairStyle: pick(['curto', 'longo', 'coque', 'raspado']), shirt: pick(SHIRT_COLORS), shorts: pick([0x111111, 0x1c2340, 0xffffff, 0x2a2a2a]), trim: pick(SHIRT_COLORS) },
    bio: '',
  };
}

export function loadCareer(): (CareerSave & { player: Athlete }) | null {
  const s = loadJSON<CareerSave>(KEY);
  if (!s || typeof s !== 'object' || s.version !== 1 || !Array.isArray(s.ranking)) return null;
  const me = s.ranking.find((r) => r && r.id === PLAYER_ID && r.athlete?.attrs);
  if (!me) return null;
  return Object.assign(s, { player: me.athlete });
}

export function saveCareer(s: CareerSave) { saveJSON(KEY, s); }
export function deleteCareer() { removeKey(KEY); }

export function newCareer(player: Athlete): CareerSave {
  const ranking: RankEntry[] = [];
  // rivais no topo (Mei é a nº 1)
  [...RIVALS].reverse().forEach((r, i) => ranking.push({ id: r.id, points: 3200 - i * 260, athlete: r }));
  for (let i = 0; i < 55; i++) {
    const level = 72 - i * 0.75;
    ranking.push({ id: `g${i}`, points: Math.round(1250 - i * 22 + rnd(-10, 10)), athlete: genAthlete(`g${i}`, level) });
  }
  ranking.push({ id: PLAYER_ID, points: 0, athlete: { ...player, id: PLAYER_ID } });
  sortRanking(ranking);
  const s: CareerSave = { version: 1, season: 1, event: 0, money: 0, xp: 4, wins: 0, losses: 0, titles: [], log: [], ranking, run: null };
  saveCareer(s);
  return s;
}

export function sortRanking(r: RankEntry[]) { r.sort((a, b) => b.points - a.points); }
export function rankOf(s: CareerSave, id = PLAYER_ID) { return s.ranking.findIndex((r) => r.id === id) + 1; }
export function entry(s: CareerSave, id: string) { return s.ranking.find((r) => r.id === id)!; }
export function me(s: CareerSave) { return entry(s, PLAYER_ID); }
export const eligible = (s: CareerSave, t: Tournament) => rankOf(s) <= t.rankMin;

export function roundName(size: number, round: number) {
  const total = Math.log2(size);
  const left = total - round;
  return left === 1 ? 'Final' : left === 2 ? 'Semifinal' : left === 3 ? 'Quartas de final' : 'Oitavas de final';
}

/** Monta a chave: você + adversários de ranking próximo ao nível do torneio. */
export function startTournament(s: CareerSave, t: Tournament) {
  const myRank = rankOf(s);
  const target = Math.min(t.rankMin === 999 ? 54 : t.rankMin * 0.72, myRank * 0.9 + 4);
  const pool = s.ranking.filter((r) => r.id !== PLAYER_ID)
    .map((r) => ({ r, d: Math.abs(rankOf(s, r.id) - target) + Math.random() * 8 }))
    .sort((a, b) => a.d - b.d)
    .slice(0, t.size - 1)
    .map((x) => x.r.id);
  const field = [PLAYER_ID, ...pool];
  // cabeças de chave (1/4 da chave) pelo ranking; os demais, você incluído, sorteados
  field.sort((a, b) => rankOf(s, a) - rankOf(s, b));
  const nSeeds = Math.max(2, t.size / 4);
  const rest = field.slice(nSeeds);
  for (let i = rest.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [rest[i], rest[j]] = [rest[j], rest[i]]; }
  field.splice(nSeeds, rest.length, ...rest);
  const seeded = seedOrder(t.size).map((i) => field[i]);
  const r0: RunMatch[] = [];
  for (let i = 0; i < seeded.length; i += 2) r0.push({ a: seeded[i], b: seeded[i + 1], winner: null, score: '' });
  s.run = { id: t.id, rounds: [r0], round: 0, alive: true, finished: false };
  saveCareer(s);
}

function seedOrder(n: number): number[] {
  let o = [0, 1];
  while (o.length < n) {
    const m = o.length * 2;
    o = o.flatMap((x) => [x, m - 1 - x]);
  }
  return o;
}

/** Probabilidade de A vencer B (CPU x CPU). */
function winProb(a: Athlete, b: Athlete) {
  return 1 / (1 + Math.pow(10, -(overall(a.attrs) - overall(b.attrs)) / 10));
}

function simScore(bestOf: number, aWins: boolean) {
  const need = Math.ceil(bestOf / 2);
  const lose = Math.floor(Math.random() * need);
  return aWins ? `${need}-${lose}` : `${lose}-${need}`;
}

export function currentMatch(s: CareerSave): RunMatch | null {
  const run = s.run;
  if (!run || !run.alive || run.finished) return null;
  return run.rounds[run.round].find((m) => (m.a === PLAYER_ID || m.b === PLAYER_ID) && !m.winner) ?? null;
}

export function opponentId(m: RunMatch) { return m.a === PLAYER_ID ? m.b : m.a; }

/** Registra o resultado da sua partida e simula o resto da rodada. */
export function reportMatch(s: CareerSave, won: boolean, games: [number, number]) {
  const run = s.run!;
  const t = TOURNAMENTS.find((x) => x.id === run.id)!;
  const m = currentMatch(s)!;
  const opp = opponentId(m);
  m.winner = won ? PLAYER_ID : opp;
  m.score = m.a === PLAYER_ID ? `${games[0]}-${games[1]}` : `${games[1]}-${games[0]}`;
  if (won) s.wins++; else s.losses++;
  simulateRound(s, t);
  if (!won) run.alive = false;
  advance(s, t);
  saveCareer(s);
}

function simulateRound(s: CareerSave, t: Tournament) {
  const run = s.run!;
  for (const m of run.rounds[run.round]) {
    if (m.winner) continue;
    const pa = winProb(entry(s, m.a).athlete, entry(s, m.b).athlete);
    const aw = Math.random() < pa;
    m.winner = aw ? m.a : m.b;
    m.score = simScore(t.bestOf, aw);
  }
}

function advance(s: CareerSave, t: Tournament) {
  const run = s.run!;
  // se você foi eliminado, simula o resto do torneio
  while (true) {
    const cur = run.rounds[run.round];
    if (cur.some((m) => !m.winner)) return;
    if (cur.length === 1) { run.finished = true; return; }
    const next: RunMatch[] = [];
    for (let i = 0; i < cur.length; i += 2) next.push({ a: cur[i].winner!, b: cur[i + 1].winner!, winner: null, score: '' });
    run.rounds.push(next);
    run.round++;
    if (run.alive) return;
    simulateRound(s, t);
  }
}

export interface Payout { stage: string; points: number; xp: number; prize: number; champion: boolean }

/** Fecha o torneio: pontos de ranking, XP, prêmio e oscilação do ranking da CPU. */
export function closeTournament(s: CareerSave): Payout {
  const run = s.run!;
  const t = TOURNAMENTS.find((x) => x.id === run.id)!;
  const rounds = Math.log2(t.size);
  let won = 0;
  for (const r of run.rounds) for (const m of r) if (m.winner === PLAYER_ID) won++;
  const champion = won === rounds;
  const idx = Math.min(4, (t.size === 16 ? 0 : 1) + won);
  const stage = champion ? 'Campeão' : won === rounds - 1 ? 'Vice-campeão' : roundName(t.size, won);
  const pay: Payout = { stage, points: t.points[idx], xp: t.xp[idx], prize: t.prize[idx], champion };
  const mine = me(s);
  mine.points = Math.round(mine.points * 0.92 + pay.points);
  s.xp += pay.xp;
  s.money += pay.prize;
  if (champion) s.titles.push({ name: t.name, season: s.season });
  s.log.unshift({ season: s.season, name: t.name, result: stage, points: pay.points });
  // a CPU também joga: pequenas variações
  for (const r of s.ranking) if (r.id !== PLAYER_ID) r.points = Math.max(5, Math.round(r.points * rnd(0.94, 1.05)));
  sortRanking(s.ranking);
  s.event++;
  if (s.event >= TOURNAMENTS.length) { s.event = 0; s.season++; }
  s.run = null;
  saveCareer(s);
  return pay;
}

export function upgradeCost(v: number) { return v < 60 ? 1 : v < 75 ? 2 : v < 88 ? 3 : 4; }

export function upgrade(s: CareerSave, k: keyof Attrs) {
  const a = me(s).athlete.attrs;
  const cost = upgradeCost(a[k]);
  if (s.xp < cost || a[k] >= 99) return false;
  s.xp -= cost;
  a[k]++;
  saveCareer(s);
  return true;
}
