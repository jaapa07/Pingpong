// Conteúdo do jogo: atletas, arenas, torneios e dificuldades. Tudo fictício.

export type Style = 'atacante' | 'equilibrado' | 'defensor';

export interface Attrs {
  forca: number;      // velocidade da bola
  efeito: number;     // quantidade de spin
  controle: number;   // precisão
  velocidade: number; // deslocamento
  reflexo: number;    // tempo de reação / janela de timing
}

export interface Look {
  skin: number;
  hair: number;
  hairStyle: 'curto' | 'longo' | 'coque' | 'raspado';
  shirt: number;
  shorts: number;
  trim: number;
}

export interface Athlete {
  id: string;
  name: string;
  nick: string;
  country: string;
  style: Style;
  attrs: Attrs;
  look: Look;
  bio: string;
}

export const ATTR_LABEL: Record<keyof Attrs, string> = {
  forca: 'Força',
  efeito: 'Efeito',
  controle: 'Controle',
  velocidade: 'Velocidade',
  reflexo: 'Reflexo',
};

export const STYLE_LABEL: Record<Style, string> = {
  atacante: 'Atacante',
  equilibrado: 'Equilibrado',
  defensor: 'Defensor',
};

const L = (skin: number, hair: number, hairStyle: Look['hairStyle'], shirt: number, shorts: number, trim: number): Look =>
  ({ skin, hair, hairStyle, shirt, shorts, trim });

export const RIVALS: Athlete[] = [
  { id: 'lucia', name: 'Lúcia Ferraz', nick: 'A Maestrina', country: 'BRA', style: 'equilibrado',
    attrs: { forca: 62, efeito: 66, controle: 70, velocidade: 64, reflexo: 62 }, look: L(0xc98e62, 0x2a1a12, 'coque', 0x18a058, 0x0f2a1c, 0xf5d000),
    bio: 'Lê o jogo como ninguém e varia o ritmo a cada bola.' },
  { id: 'diego', name: 'Diego Paredes', nick: 'O Paredão', country: 'ARG', style: 'defensor',
    attrs: { forca: 52, efeito: 74, controle: 72, velocidade: 66, reflexo: 60 }, look: L(0xe0b48c, 0x3a2416, 'curto', 0x5bb8f0, 0x1c2a44, 0xffffff),
    bio: 'Corta tudo de longe da mesa. Paciência é a arma dele.' },
  { id: 'ana', name: 'Ana Kowalska', nick: 'Tempestade', country: 'POL', style: 'atacante',
    attrs: { forca: 74, efeito: 68, controle: 62, velocidade: 70, reflexo: 68 }, look: L(0xf2d0b6, 0xd8b060, 'longo', 0xd62839, 0x2a0d12, 0xffffff),
    bio: 'Ataca na primeira bola e não deixa você respirar.' },
  { id: 'omar', name: 'Omar Haddad', nick: 'O Faraó', country: 'EGY', style: 'equilibrado',
    attrs: { forca: 72, efeito: 72, controle: 74, velocidade: 70, reflexo: 72 }, look: L(0x9c6a44, 0x111111, 'curto', 0xf0f0f0, 0x202020, 0xc8a040),
    bio: 'Saque traiçoeiro e um backhand que parece muro.' },
  { id: 'sofia', name: 'Sofia Reinholt', nick: 'Metrônomo', country: 'GER', style: 'atacante',
    attrs: { forca: 78, efeito: 76, controle: 78, velocidade: 74, reflexo: 76 }, look: L(0xf4d6c0, 0xa05028, 'coque', 0x222222, 0x111111, 0xe03030),
    bio: 'Topspin pesado dos dois lados, sem pressa, sem erro.' },
  { id: 'viktor', name: 'Viktor Brann', nick: 'Gelo Fino', country: 'SWE', style: 'defensor',
    attrs: { forca: 70, efeito: 86, controle: 82, velocidade: 78, reflexo: 76 }, look: L(0xf6dcc8, 0xe8d8a0, 'raspado', 0x1f4fa8, 0xf5d000, 0xf5d000),
    bio: 'Defensor clássico: corta com muito efeito e contra-ataca na hora certa.' },
  { id: 'kenji', name: 'Kenji Arata', nick: 'Relâmpago', country: 'JPN', style: 'atacante',
    attrs: { forca: 88, efeito: 82, controle: 80, velocidade: 86, reflexo: 88 }, look: L(0xe8c4a0, 0x0a0a0a, 'curto', 0x101010, 0x101010, 0xff5a1f),
    bio: 'Joga colado na mesa e devolve tudo mais rápido do que veio.' },
  { id: 'mei', name: 'Mei Lanxi', nick: 'A Imperatriz', country: 'CHN', style: 'atacante',
    attrs: { forca: 94, efeito: 95, controle: 92, velocidade: 90, reflexo: 93 }, look: L(0xeccaa8, 0x0a0a0a, 'longo', 0xd4141c, 0xd4141c, 0xf5d000),
    bio: 'Número 1 do mundo. Ninguém tirou um game dela nesta temporada.' },
];

export const RIVAL_BY_ID = Object.fromEntries(RIVALS.map((r) => [r.id, r]));

export interface Arena {
  id: string;
  name: string;
  city: string;
  desc: string;
  floor: number;
  court: number;
  wall: number;
  table: number;
  barrier: number;
  light: number;
  ambient: number;
  crowd: number;   // 0..1 lotação
  stands: boolean;
  neon: boolean;
  fog: number;
}

export const ARENAS: Arena[] = [
  { id: 'clube', name: 'Clube Vila Esperança', city: 'São Paulo', desc: 'Ginásio de bairro, piso de madeira e torcida de amigos.',
    floor: 0x8a5a34, court: 0x9a3b2e, wall: 0xd8cbb4, table: 0x1f4fa8, barrier: 0x1b3a7a, light: 0xfff0d8, ambient: 0.75, crowd: 0.25, stands: false, neon: false, fog: 0xcfc2aa },
  { id: 'neon', name: 'Arena Neon', city: 'Seul', desc: 'Luzes baixas, neon e música alta. Torneio noturno.',
    floor: 0x101018, court: 0x1a1230, wall: 0x0a0a12, table: 0x1d3f8f, barrier: 0x15102a, light: 0xf0e8ff, ambient: 0.35, crowd: 0.55, stands: true, neon: true, fog: 0x07060d },
  { id: 'mundial', name: 'Ginásio Ouro', city: 'Paris', desc: 'Palco do Mundial. Arquibancada lotada e holofotes dourados.',
    floor: 0x1a1a22, court: 0xb3263a, wall: 0x14141c, table: 0x1a5fb4, barrier: 0x0d2350, light: 0xfff4dc, ambient: 0.45, crowd: 1, stands: true, neon: false, fog: 0x0c0c12 },
];

export const ARENA_BY_ID = Object.fromEntries(ARENAS.map((a) => [a.id, a]));

export interface Difficulty {
  id: string;
  name: string;
  attrBonus: number;   // soma nos atributos da CPU
  errMul: number;      // multiplica o erro da CPU
  reaction: number;    // atraso de reação (s)
}

export const DIFFICULTIES: Difficulty[] = [
  { id: 'iniciante', name: 'Iniciante', attrBonus: -22, errMul: 0.89, reaction: 0.3 },
  { id: 'amador', name: 'Amador', attrBonus: -8, errMul: 0.74, reaction: 0.2 },
  { id: 'pro', name: 'Profissional', attrBonus: 0, errMul: 0.65, reaction: 0.13 },
  { id: 'lenda', name: 'Lenda', attrBonus: 8, errMul: 0.58, reaction: 0.08 },
];

export interface Tournament {
  id: string;
  name: string;
  arena: string;
  size: 8 | 16;
  bestOf: 3 | 5 | 7;
  rankMin: number;   // ranking máximo para entrar (nº)
  points: number[];  // pontos de ranking por fase alcançada (R16, QF, SF, F, campeão)
  xp: number[];
  prize: number[];
}

export const TOURNAMENTS: Tournament[] = [
  { id: 'copa', name: 'Copa do Clube', arena: 'clube', size: 8, bestOf: 3, rankMin: 999, points: [0, 15, 35, 60, 100], xp: [0, 2, 3, 4, 6], prize: [0, 200, 400, 700, 1200] },
  { id: 'regional', name: 'Open Regional', arena: 'clube', size: 8, bestOf: 3, rankMin: 58, points: [0, 20, 45, 80, 140], xp: [0, 2, 3, 5, 7], prize: [0, 500, 900, 1500, 2500] },
  { id: 'neon', name: 'Desafio Neon', arena: 'neon', size: 8, bestOf: 5, rankMin: 40, points: [0, 35, 70, 120, 200], xp: [0, 3, 4, 6, 8], prize: [0, 900, 1600, 2800, 4500] },
  { id: 'nacional', name: 'Campeonato Nacional', arena: 'neon', size: 16, bestOf: 5, rankMin: 30, points: [10, 50, 100, 180, 300], xp: [1, 3, 5, 7, 10], prize: [300, 1500, 3000, 5000, 9000] },
  { id: 'masters', name: 'Masters Mesa de Ouro', arena: 'mundial', size: 8, bestOf: 5, rankMin: 16, points: [0, 90, 180, 300, 500], xp: [0, 4, 6, 8, 12], prize: [0, 5000, 9000, 15000, 25000] },
  { id: 'mundial', name: 'Mundial Mesa de Ouro', arena: 'mundial', size: 16, bestOf: 7, rankMin: 10, points: [40, 150, 300, 500, 1000], xp: [2, 5, 8, 11, 16], prize: [2000, 8000, 16000, 30000, 60000] },
];

export const FIRST_NAMES = ['Rafael', 'Bruno', 'Tomás', 'Hugo', 'Ivan', 'Léo', 'Marco', 'Nina', 'Clara', 'Yuki', 'Sara', 'Elena', 'Pedro', 'Caio', 'Joana', 'Luan', 'Iris', 'Malik', 'Tariq', 'Noah', 'Emil', 'Hana', 'Zoe', 'Igor', 'Rita', 'Otto', 'Paulo', 'Vera', 'Ravi', 'Lena', 'Dani', 'Marta'];
export const LAST_NAMES = ['Moreau', 'Silva', 'Novak', 'Tanaka', 'Okoro', 'Lindqvist', 'Costa', 'Ivanova', 'Park', 'Mendes', 'Rossi', 'Haas', 'Duarte', 'Kim', 'Nakamura', 'Petrov', 'Alves', 'Varga', 'Cohen', 'Santos', 'Berg', 'Lopes', 'Sato', 'Weber'];
export const COUNTRIES = ['BRA', 'ARG', 'POR', 'ESP', 'FRA', 'GER', 'SWE', 'POL', 'CRO', 'EGY', 'NGR', 'JPN', 'KOR', 'CHN', 'IND', 'USA', 'MEX', 'CHI', 'ITA', 'AUT'];

export const SPONSORS = ['VOLTA', 'KAIRO', 'NIMBUS', 'PULSE', 'LUMEN', 'ARDENT'];

export const SHIRT_COLORS = [0xd62839, 0x1f4fa8, 0x18a058, 0xf5a000, 0x101010, 0xf0f0f0, 0x7b2cbf, 0x00a6c8, 0xff5a1f, 0xe94ba0];
export const SKIN_COLORS = [0xf6dcc8, 0xeccaa8, 0xe0b48c, 0xc98e62, 0x9c6a44, 0x6e4a30];
export const HAIR_COLORS = [0x0a0a0a, 0x3a2416, 0x7a4a24, 0xa05028, 0xd8b060, 0xe8d8a0, 0x9a9a9a];

export function clampAttr(v: number) { return Math.max(20, Math.min(99, Math.round(v))); }

export function overall(a: Attrs) {
  return Math.round((a.forca + a.efeito + a.controle + a.velocidade + a.reflexo) / 5);
}
