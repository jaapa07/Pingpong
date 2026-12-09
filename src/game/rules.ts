// Regras oficiais de pontuação do tênis de mesa (ITTF), sem dependência de renderização.

export type Pid = 0 | 1;
export const other = (p: Pid): Pid => (p === 0 ? 1 : 0);

export interface PointOutcome {
  gameWon: boolean;
  matchWon: boolean;
  changeEnds: boolean; // troca de lado no game decisivo (aos 5 pontos)
}

export class MatchScore {
  points: [number, number] = [0, 0];
  games: [number, number] = [0, 0];
  history: [number, number][] = [];
  winner: Pid | -1 = -1;
  private decidingSwitched = false;

  constructor(public bestOf: number, public firstServer: Pid, public target = 11) {}

  get gamesToWin() { return Math.ceil(this.bestOf / 2); }
  get gameIndex() { return this.games[0] + this.games[1]; }
  get done() { return this.winner !== -1; }
  get isDecider() { return this.games[0] === this.gamesToWin - 1 && this.games[1] === this.gamesToWin - 1; }

  /** Quem saca agora: 2 saques cada; a partir de 10–10, alterna a cada ponto. O primeiro sacador alterna a cada game. */
  server(): Pid {
    const first: Pid = this.gameIndex % 2 === 0 ? this.firstServer : other(this.firstServer);
    const t = this.points[0] + this.points[1];
    const k = t < (this.target - 1) * 2 ? Math.floor(t / 2) : t - (this.target - 1);
    return k % 2 === 0 ? first : other(first);
  }

  isDeuce() {
    return this.points[0] >= this.target - 1 && this.points[0] === this.points[1];
  }

  /** Jogador com game point (ou -1). */
  gamePoint(): Pid | -1 {
    for (const p of [0, 1] as Pid[]) {
      const a = this.points[p], b = this.points[other(p)];
      if (a >= this.target - 1 && a - b >= 1) return p;
    }
    return -1;
  }

  matchPoint(): Pid | -1 {
    const gp = this.gamePoint();
    if (gp !== -1 && this.games[gp] === this.gamesToWin - 1) return gp;
    return -1;
  }

  point(p: Pid): PointOutcome {
    if (this.done) return { gameWon: false, matchWon: false, changeEnds: false };
    this.points[p]++;
    const a = this.points[p], b = this.points[other(p)];
    let changeEnds = false;
    if (this.isDecider && !this.decidingSwitched && Math.max(a, b) === 5) {
      this.decidingSwitched = true;
      changeEnds = true;
    }
    if (a >= this.target && a - b >= 2) {
      this.history.push([this.points[0], this.points[1]]);
      this.games[p]++;
      this.points = [0, 0];
      if (this.games[p] >= this.gamesToWin) this.winner = p;
      return { gameWon: true, matchWon: this.winner === p, changeEnds: false };
    }
    return { gameWon: false, matchWon: false, changeEnds };
  }
}

// ---------------------------------------------------------------------------------------------
// Árbitro do rali: recebe os eventos da bola e decide ponto, let ou continuação.

export type RallyPhase = 'serve_own' | 'serve_opp' | 'rally_opp' | 'receive' | 'dead';

export type RallyResult =
  | { kind: 'point'; winner: Pid; reason: string }
  | { kind: 'let' }
  | null;

export class Referee {
  phase: RallyPhase = 'dead';
  hitter: Pid = 0;
  netOnServe = false;
  shots = 0;

  serve(server: Pid) {
    this.hitter = server;
    this.phase = 'serve_own';
    this.netOnServe = false;
    this.shots = 1;
  }

  /** O receptor pode bater? */
  canHit(p: Pid) {
    return this.phase === 'receive' && p !== this.hitter;
  }

  hit(p: Pid): RallyResult {
    if (!this.canHit(p)) return null;
    this.hitter = p;
    this.phase = 'rally_opp';
    this.shots++;
    return null;
  }

  table(side: Pid): RallyResult {
    const h = this.hitter, recv = other(h);
    switch (this.phase) {
      case 'serve_own':
        if (side === h) { this.phase = 'serve_opp'; return null; }
        return this.end(recv, 'Saque inválido');
      case 'serve_opp':
        if (side !== h) {
          if (this.netOnServe) { this.phase = 'dead'; return { kind: 'let' }; }
          this.phase = 'receive';
          return null;
        }
        return this.end(recv, 'Saque na rede');
      case 'rally_opp':
        if (side !== h) { this.phase = 'receive'; return null; }
        return this.end(recv, 'Na rede');
      case 'receive':
        if (side === recv) return this.end(h, this.shots <= 1 ? 'Ace' : 'Dois quiques');
        return this.end(h, 'Ponto');
      default:
        return null;
    }
  }

  net() {
    if (this.phase === 'serve_own' || this.phase === 'serve_opp') this.netOnServe = true;
  }

  /** Bola no chão ou longe demais. */
  dead(): RallyResult {
    const h = this.hitter, recv = other(h);
    switch (this.phase) {
      case 'serve_own':
      case 'serve_opp':
        return this.end(recv, 'Saque fora');
      case 'rally_opp':
        return this.end(recv, 'Fora');
      case 'receive':
        return this.end(h, this.shots <= 1 ? 'Ace' : 'Ponto vencedor');
      default:
        return null;
    }
  }

  private end(winner: Pid, reason: string): RallyResult {
    this.phase = 'dead';
    return { kind: 'point', winner, reason };
  }
}
