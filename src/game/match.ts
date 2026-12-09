// Partida: saque, rali, IA, pontuação, replay e treino. Junta física, regras, golpes e a cena.
import * as THREE from 'three';
import { disposeTree } from '../render/dispose';
import { Audio } from '../core/audio';
import { Input, soloKeyLabel, soloShotKeys, type PadSample } from '../core/input';
import { isTouch, vibrate } from '../core/platform';
import type { Options } from '../core/save';
import { clampAttr, type Arena, type Athlete, type Attrs, type Difficulty } from '../data/content';
import { AthleteView, shirtNumber } from '../render/athlete';
import type { CameraRig } from '../render/camera';
import type { Fx } from '../render/fx';
import { Hud } from '../ui/hud';
import { buildVenue, type Venue } from '../world/venue';
import { AiBrain, BH_OFFSET, FH_OFFSET, predictContact } from './ai';
import { AUTO_MOVE, speedDelay, humanTiming, IDEAL_LEAD, MANUAL_SPEED, pressureOf, reachOf, zoneCheck } from './rally';
import { simulate, solveShot, spinFor, stepBall, TABLE, topspinOf, type Ball, type BallEvent, type V3 } from './physics';
import { MatchScore, other, Referee, type Pid, type RallyResult } from './rules';
import { aimPoint, BACKSPIN_HEAVY, planServe, planShot, SERVE_LABEL, SHOT_LABEL, type ServeType, type ShotType } from './shots';

export type MatchMode = 'exibicao' | 'carreira' | 'dois' | 'treino';

export interface PlayerSetup { athlete: Athlete; human: boolean; diff: Difficulty }
export interface MatchSetup { mode: MatchMode; players: [PlayerSetup, PlayerSetup]; arena: Arena; bestOf: number; title: string; lesson?: boolean }

/** Tutorial: cada etapa diz que bola a máquina joga e o que conta como acerto. */
interface LessonStep { title: string; text: (touch: boolean) => string; need: number; top: number; pace: number; miss: string; ok: (h: { type: ShotType; timing: number; power: number; inTarget: boolean }) => boolean }
const LESSON: LessonStep[] = [
  { title: 'Devolva a bola', need: 3, top: 180, pace: 6.5, miss: '', ok: () => true,
    text: (t) => `O atleta corre sozinho. ${t ? 'Toque em TOP' : `Clique ou aperte ${soloKeyLabel('topspin')}/Espaço`} quando a bola chegar perto: a raquete bate quando você solta.` },
  { title: 'Solte no tempo', need: 2, top: 180, pace: 7, miss: 'Solte quando o anel fechar', ok: (h) => h.timing > 0.6,
    text: () => 'A batida acontece quando você SOLTA o botão. Solte quando o anel em volta da bola fechar: BOM ou PERFEITO deixa a bola mais firme.' },
  { title: 'Carregue a força', need: 2, top: 40, pace: 4.6, miss: 'Segure até a barra ficar vermelha e solte no anel', ok: (h) => h.power >= 0.8 && h.timing > 0.5,
    text: (t) => `Bola alta e lenta é para atacar: SEGURE ${t ? 'o TOP' : 'o botão'} até a barra de força ficar vermelha (MÁXIMA) e solte quando o anel fechar. Um toque rápido é seguro, mas lento; a carga máxima é rápida e arriscada.` },
  { title: 'Bola cortada pede topspin', need: 2, top: -200, pace: 5.5, miss: 'Use topspin ou corte', ok: (h) => h.type === 'topspin' || h.type === 'corte',
    text: (t) => `O rastro azul é corte (backspin). Responda com topspin bem no tempo ou com corte (${t ? 'botão CORTE' : `clique direito ou ${soloKeyLabel('corte')}`}).` },
  { title: 'Mire no alvo amarelo', need: 2, top: 200, pace: 6.5, miss: 'Mire no alvo amarelo', ok: (h) => h.inTarget,
    text: (t) => t ? 'Segure o analógico para a direção do alvo antes de bater.' : 'Aponte o mouse (ou segure as teclas de direção) para onde quer jogar. O alvo azul mostra a sua mira.' },
];
const LESSON_KEY = 'mesa-de-ouro:tutorial';
export const lessonDone = () => { try { return localStorage.getItem(LESSON_KEY) === '1'; } catch { return false; } };
export interface PlayerStats { points: number; winners: number; errors: number; aces: number; topSpeed: number; shots: number }
export interface MatchResult {
  winner: Pid; games: [number, number]; history: [number, number][]; stats: [PlayerStats, PlayerStats];
  longestRally: number; quit?: boolean; training?: { score: number; best: number; hits: number }; lesson?: boolean;
}
export interface World { scene: THREE.Scene; rig: CameraRig; fx: Fx; opts: Options; hudRoot: HTMLElement }

const STEP = 1 / 240;
/** Tempo de jogo segurando o golpe até a força máxima (no ritmo Normal, cerca de 0,55 s reais). */
const CHARGE_FULL = 0.4;
/** Quanto tempo (de jogo) depois do instante ideal a raquete ainda alcança a bola; soltar antes disso fura. */
const WHIFF_EARLY = 0.2;

/** Libera geometrias, materiais e texturas de um objeto (evita acumular memória de vídeo a cada partida). */
const a01 = (v: number) => Math.max(0, Math.min(1, (v - 20) / 79));
const newStats = (): PlayerStats => ({ points: 0, winners: 0, errors: 0, aces: 0, topSpeed: 0, shots: 0 });

/** Mira padrão: o lado da mesa mais longe do adversário (no referencial de quem bate). */
function openSideAim(c: { right: number }, oppX: number) {
  return -Math.sign(oppX * c.right || 1) * 0.55;
}

class Comp {
  view: AthleteView;
  pos = { x: 0, z: 0 };
  vel = { x: 0, z: 0 };
  queued: { type: ShotType; at: number; power?: number } | null = null;
  /** Golpe sendo segurado (carregando a força) desde o tempo de jogo `start`. */
  charge: { type: ShotType; start: number } | null = null;
  ai: AiBrain | null = null;
  input: PadSample | null = null;
  aim = { x: 0, d: 0.2 };
  move = { x: 0, z: 0 };
  mode: 'play' | 'serve' | 'toss' | 'win' | 'lose' | 'pump' | 'miss' = 'play';
  stats = newStats();
  attrs: Attrs;
  serveType: ServeType = 'curto';
  /** Por que o último golpe deste atleta pode ter saído (mostrado quando o humano perde o ponto). */
  lastWhy = '';
  /** Por que a bola passou sem golpe (não bateu, soltou cedo, segurou demais). */
  missWhy = '';
  /** Plano do humano: para onde ir (movimento automático) e quando a bola chega na zona de rebatida. */
  /** Onde o atleta estava quando o adversário bateu (para medir o quanto precisou correr). */
  from = { x: 0, z: 0 };
  hplan: { bodyX: number; bodyZ: number; fh: boolean; hitT: number; hit: V3 | null; go: number } | null = null;

  constructor(public i: Pid, public setup: PlayerSetup, rand: () => number) {
    const b = setup.human ? 0 : setup.diff.attrBonus;
    const at = setup.athlete.attrs;
    this.attrs = { forca: clampAttr(at.forca + b), efeito: clampAttr(at.efeito + b), controle: clampAttr(at.controle + b), velocidade: clampAttr(at.velocidade + b), reflexo: clampAttr(at.reflexo + b) };
    const a = setup.athlete;
    this.view = new AthleteView(a.look, i === 0 ? 1 : -1, 0xd01818, { name: a.name.split(' ').slice(-1)[0], number: shirtNumber(a.id) });
    if (!setup.human) this.ai = new AiBrain(i, setup.athlete.style, this.attrs, setup.diff, rand);
  }
  get sign() { return this.i === 0 ? 1 : -1; }
  get right() { return this.i === 0 ? 1 : -1; }
  get name() { return this.setup.athlete.name; }
  maxSpeed(auto = true) { return this.ai ? this.ai.maxSpeed() : (1.6 + 1.9 * a01(this.attrs.velocidade)) * (auto ? AUTO_MOVE.speed : MANUAL_SPEED); }
  reach() { return reachOf(this.attrs.velocidade); }
  errMul() { return this.setup.human ? 1 : this.setup.diff.errMul; }
}

type State = 'intro' | 'serve' | 'toss' | 'rally' | 'point' | 'replay' | 'gameEnd' | 'matchEnd' | 'done';

interface Snap { t: number; b: [number, number, number]; c: [number, number, number, number][]; vis: boolean }

export class Match {
  score: MatchScore;
  ref = new Referee();
  ball: Ball = { p: { x: 0, y: 1, z: 0 }, v: { x: 0, y: 0, z: 0 }, w: { x: 0, y: 0, z: 0 } };
  comps: [Comp, Comp];
  state: State = 'intro';
  stateT = 0;
  simT = 0;
  private acc = 0;
  hud: Hud;
  venue: Venue;
  private rand = Math.random;
  private nextAfterPoint: State = 'serve';
  private lastResult: RallyResult = null;
  private smashWinner = false;
  private longestRally = 0;
  private rec: Snap[] = [];
  private swings: { t: number; i: Pid; type: ShotType | 'saque'; side: 1 | -1 }[] = [];
  private replayT = 0;
  private replayIdx = 0;
  private replaySwing = 0;
  private replayContact = 0;
  private machine: THREE.Group | null = null;
  /** Força do último golpe (pesa na pressão de quem recebe). */
  private lastPower = 0;
  private lesson = { step: 0, count: 0, type: 'topspin' as ShotType, timing: 0, power: 0 };
  private training = { score: 0, combo: 1, hits: 0, time: 60, target: { x: 0, z: 0 }, marker: null as THREE.Mesh | null, best: 0, next: 0 };
  private evs: BallEvent[] = [];
  private contacts: { t: number; i: Pid; type: ShotType | 'saque'; side: 1 | -1; b: V3 }[] = [];
  private hitStop = 0;
  private tossSwing = false;
  private tmp = new THREE.Vector3();
  paused = false;
  onEnd: ((r: MatchResult) => void) | null = null;

  constructor(private world: World, public setup: MatchSetup) {
    const first: Pid = Math.random() < 0.5 ? 0 : 1;
    this.score = new MatchScore(setup.bestOf, first);
    this.comps = [new Comp(0, setup.players[0], this.rand), new Comp(1, setup.players[1], this.rand)];
    this.venue = buildVenue(setup.arena, world.opts.quality);
    world.scene.add(this.venue.group);
    for (const c of this.comps) world.scene.add(c.view.root);
    this.hud = new Hud(world.hudRoot);
    this.hud.onPause = () => { this.paused = true; this.onPause?.(); };
    const a0 = setup.players[0].athlete, a1 = setup.players[1].athlete;
    this.hud.setPlayers([a0.name, a1.name], [a0.country, a1.country], [a0.look.shirt, a1.look.shirt]);
    this.hud.show(true);
    this.hud.showTouch(isTouch && !this.twoPlayers);
    this.hud.autoTouch = !this.twoPlayers;
    this.resetPositions();
    if (setup.mode === 'treino') { this.setupTraining(); this.hud.showBoard(false); }
    this.updateHudScore();
    world.rig.mode = 'orbita';
    world.rig.snap();
    Audio.playMusic(null);
    Audio.crowd(0.15 + setup.arena.crowd * 0.35);
    this.setState('intro');
    if (setup.mode !== 'treino') {
      this.hud.callout(setup.title.toUpperCase(), 'info', 2.4, `${a0.name}  x  ${a1.name}  ·  melhor de ${setup.bestOf}`);
      Audio.play('vo_ready');
    } else if (setup.lesson) this.hud.callout('TUTORIAL', 'info', 2, '4 etapas curtas: siga as instruções');
    else this.hud.callout('TREINO', 'info', 2, 'Acerte o alvo amarelo do outro lado. 60 segundos.');
  }

  onPause: (() => void) | null = null;

  get human0() { return this.comps[0].setup.human; }
  get twoPlayers() { return this.setup.mode === 'dois'; }
  get autoMove() { return this.world.opts.movement !== 'manual'; }

  dispose() {
    this.world.scene.remove(this.venue.group);
    clearTimeout(this.endTimer);
    for (const c of this.comps) { this.world.scene.remove(c.view.root); c.view.dispose(); }
    if (this.machine) { this.world.scene.remove(this.machine); disposeTree(this.machine); }
    if (this.training.marker) { this.world.scene.remove(this.training.marker); disposeTree(this.training.marker); }
    this.venue.dispose();
    this.hud.dispose();
    this.world.fx.stopConfetti();
    this.world.fx.marker.visible = false;
    this.world.fx.contact.visible = false;
    this.world.fx.setBall(0, -5, 0, false);
    this.world.fx.clearTrail();
  }

  private setState(s: State) { this.state = s; this.stateT = 0; }

  private resetPositions() {
    this.lastPower = 0;
    for (const c of this.comps) {
      c.pos.x = 0; c.pos.z = c.sign * (c.ai ? c.ai.homeZ() : TABLE.HL + 0.6);
      c.vel.x = c.vel.z = 0; c.queued = null; c.charge = null; c.view.cancelHold(); c.mode = 'play';
      c.ai?.reset();
    }
  }

  private updateHudScore() {
    const srv = this.setup.mode === 'treino' ? -1 : this.score.server();
    this.hud.setScore(this.score.points, this.score.games, srv);
    const s = this.score;
    this.venue.board.draw({ names: [this.comps[0].name, this.comps[1].name], points: s.points, games: s.games, server: srv === -1 ? 0 : srv, title: this.setup.title, flags: [this.comps[0].setup.athlete.country, this.comps[1].setup.athlete.country] });
  }

  // ------------------------------------------------------------------ entrada
  private readInput(dt: number) {
    const cam = this.world.rig.mode;
    for (const c of this.comps) {
      if (!c.setup.human) { c.input = null; continue; }
      const slot: 0 | 1 = this.twoPlayers ? c.i : 0;
      const s = Input.sample(slot, this.twoPlayers, dt);
      c.input = s;
      // direção na tela → mundo
      let mx: number, mz: number;
      if (cam === 'lateral') { mx = -s.sy; mz = -s.sx; }
      else { mx = s.sx; mz = -s.sy; }
      if (c.i === 1 && cam !== 'lateral') { mx = -mx; mz = -mz; }
      c.move = { x: mx, z: mz };
      // mira: direção do movimento no contato (ou do mouse)
      let ax = mx * c.right, ad = -mz * c.sign;
      if (s.mouse && this.autoMove) {
        ax = Math.max(-1, Math.min(1, s.mouse.x * 1.25));
        ad = Math.max(-1, Math.min(1, s.mouse.y * 1.4 - 0.1));
      } else if (s.mouse) {
        if (Math.abs(s.mouse.vx) > 0.8) ax = Math.sign(s.mouse.vx) * Math.min(1, Math.abs(s.mouse.vx) / 3);
        if (Math.abs(s.mouse.vy) > 0.8) ad = Math.sign(s.mouse.vy) * Math.min(1, Math.abs(s.mouse.vy) / 3);
      }
      // sem direção: mira no lado aberto (longe do adversário), meia profundidade
      const idle = ax === 0 && ad === 0 && !s.mouse;
      c.aim.x = idle ? openSideAim(c, this.comps[other(c.i)].pos.x) : ax;
      c.aim.d = idle ? 0.35 : ad;
    }
  }

  // ------------------------------------------------------------------ loop
  update(dt: number) {
    if (this.paused) return;
    this.hud.update(dt);
    this.venue.update(dt);
    this.stateT += dt;
    const fx = this.world.fx;
    const rig = this.world.rig;
    if (this.state === 'replay') { this.hud.charge(null); this.updateReplay(dt); fx.update(dt, true); rig.update(dt); return; }
    this.readInput(dt);
    this.handlePresses();
    this.expireSwings();
    const charging = this.comps.find((c) => c.charge);
    for (const c of this.comps) if (c.charge) c.view.setWind(this.chargeOf(c));
    this.hud.charge(charging && !this.twoPlayers ? this.chargeOf(charging) : null, charging ? SHOT_LABEL[charging.charge!.type].toUpperCase() : '');

    let speed = this.world.opts.speed;
    if (this.hitStop > 0) { this.hitStop -= dt; speed *= 0.12; }
    if (this.state === 'matchEnd' || this.state === 'point' || this.state === 'gameEnd') speed = Math.min(speed, 0.6);
    this.acc += dt * speed;
    let n = 0;
    while (this.acc >= STEP && n < 40) { this.simStep(STEP); this.acc -= STEP; n++; }

    // estado em tempo real
    switch (this.state) {
      case 'intro':
        if (this.stateT > (this.setup.mode === 'treino' ? 1.6 : 2.6) || (this.stateT > 0.6 && this.anyPress())) {
          rig.mode = this.twoPlayers ? 'lateral' : this.world.opts.camera;
          if (this.setup.mode === 'treino') { this.setState('rally'); this.training.next = this.simT + 0.5; }
          else this.beginServe();
          Audio.play('vo_go'); Audio.playMusic(this.setup.arena.neon ? 'music_match' : null);
        }
        break;
      case 'point':
        if (this.stateT > 1.5) {
          if (this.nextAfterPoint === 'replay') this.startReplay();
          else this.afterPoint();
        }
        break;
      case 'gameEnd':
        if (this.stateT > 2.8) { this.resetPositions(); this.beginServe(); }
        break;
      case 'matchEnd':
        if (this.stateT > 5.5 || (this.stateT > 2 && this.anyPress())) { this.setState('done'); this.finish(); }
        break;
    }
    Input.endFrame(); // depois do switch: Enter/Espaço podem pular a intro e o fim de partida

    // visual
    const b = this.ball.p;
    const showBall = this.state !== 'intro' && this.state !== 'done' && this.state !== 'gameEnd' && this.state !== 'matchEnd' || (this.state === 'matchEnd' && this.stateT < 0.8);
    fx.setBall(b.x, b.y, b.z, showBall);
    fx.spin.set(this.ball.w.x, this.ball.w.y, this.ball.w.z);
    fx.update(dt, this.state === 'rally');
    for (const c of this.comps) {
      c.view.root.position.set(c.pos.x, 0, c.pos.z);
      c.view.update(dt * Math.max(0.12, speed / 0.72), { vx: c.vel.x, vz: c.vel.z, mode: c.mode, ball: showBall ? b : null });
    }
    this.updateGuides();
    rig.focus.set(b.x, b.y, b.z);
    const hc = this.comps[0];
    rig.player.set(hc.pos.x, 0, hc.pos.z);
    rig.update(dt);
    if (this.state === 'rally' && this.setup.mode !== 'treino') this.record();
    if (this.state === 'toss') {
      const srv = this.comps[this.score.server()];
      if (srv.setup.human) this.hud.serveMeter(true, Math.max(0, (b.y - TABLE.H) / 0.36), 0.2 / 0.36);
    } else this.hud.serveMeter(false);
    if (this.setup.mode === 'treino') this.trainingHud();
  }

  private anyPress() {
    return Input.any('Space', 'Enter', 'KeyF', ...soloShotKeys()) || !!this.comps.find((c) => c.input?.anyPressed);
  }

  private handlePresses() {
    for (const c of this.comps) {
      const p = c.input?.pressed;
      if (!p) continue;
      if (this.state === 'serve' && this.score.server() === c.i && this.setup.mode !== 'treino') {
        if (this.stateT > 0.35) this.toss(c, p === 'topspin' ? 'rapido' : p === 'corte' ? 'curto' : 'lateral');
      } else if (this.state === 'toss' && this.score.server() === c.i) {
        const y = this.ball.p.y - TABLE.H;
        if (this.ball.v.y < 0.6) this.strikeServe(c, Math.max(0.1, 1 - Math.abs(y - 0.2) / 0.18));
      } else if (this.state === 'rally') {
        // segurar carrega a força; a batida acontece ao soltar (releaseShot)
        c.charge = { type: p, start: this.simT };
        c.queued = null;
        c.view.startSwing(p, c.hplan ? (c.hplan.fh ? 1 : -1) : (this.ball.p.x - c.pos.x) * c.right > 0.2 ? 1 : -1, 0.34, true);
      }
    }
    for (const c of this.comps) {
      if (!c.charge || !c.input) continue;
      if (this.state !== 'rally') { c.charge = null; c.view.cancelHold(); continue; }
      const inp = c.input;
      // soltou (ou o aparelho perdeu o botão sem avisar: conta como soltar)
      if (inp.released === c.charge.type || inp.held !== c.charge.type) this.releaseShot(c);
    }
  }

  /** Força carregada (0..1) de quem está segurando o golpe. */
  private chargeOf(c: Comp) {
    return c.charge ? Math.min(1, (this.simT - c.charge.start) / CHARGE_FULL) : 0;
  }

  /** Soltou o botão: a raquete vai à bola com a força carregada. O timing conta a partir daqui. */
  private releaseShot(c: Comp) {
    const ch = c.charge!;
    const power = this.chargeOf(c);
    c.charge = null;
    c.queued = { type: ch.type, at: this.simT, power };
    const side: 1 | -1 = c.hplan ? (c.hplan.fh ? 1 : -1) : (this.ball.p.x - c.pos.x) * c.right > 0.2 ? 1 : -1;
    c.view.releaseSwing(ch.type, side);
    this.swings.push({ t: this.simT, i: c.i, type: ch.type, side });
    Audio.play(`swish${1 + ((Math.random() * 3) | 0)}`, { vol: 0.3 + 0.2 * power, rate: 1.3 - 0.2 * power });
  }

  /** Marcadores de ajuda: mira na mesa adversária e anel de timing no ponto de contato. */
  private updateGuides() {
    const fx = this.world.fx;
    const on = this.world.opts.assist && this.state !== 'replay';
    let aimShown = false;
    let timingShown = false;
    if (on) {
      for (const c of this.comps) {
        if (!c.setup.human) continue;
        const serving = (this.state === 'serve' || this.state === 'toss') && this.score.server() === c.i && this.setup.mode !== 'treino';
        const receiving = this.state === 'rally' && this.ref.phase !== 'dead' && this.ref.hitter !== c.i;
        if (!aimShown && (serving || receiving)) {
          const type = serving ? c.serveType : (c.queued?.type ?? 'topspin');
          const a = aimPoint(c.i, type, c.aim.x, c.aim.d);
          fx.showAim(a.x, a.z, true);
          aimShown = true;
        }
        if (!timingShown && receiving && c.hplan?.hit && !this.twoPlayers) {
          const k = c.hplan.hitT - IDEAL_LEAD - this.simT;
          const real = k / Math.max(0.3, this.world.opts.speed);
          this.tmp.set(c.hplan.hit.x, c.hplan.hit.y, c.hplan.hit.z);
          fx.showTiming(this.tmp, real, this.world.rig.cam, !!c.queued);
          timingShown = true;
        }
      }
    }
    if (!aimShown) fx.showAim(0, 0, false);
    if (!timingShown) fx.showTiming(null, 0, this.world.rig.cam);
  }

  // ------------------------------------------------------------------ saque
  private beginServe() {
    this.ref.phase = 'dead';
    this.setState('serve');
    this.world.fx.clearTrail();
    this.world.fx.marker.visible = false;
    this.rec = []; this.swings = []; this.contacts = [];
    for (const c of this.comps) { c.hplan = null; c.lastWhy = ''; c.missWhy = ''; }
    const srv = this.comps[this.score.server()];
    srv.mode = 'serve';
    srv.pos.z = srv.sign * (TABLE.HL + 0.35);
    srv.pos.x = Math.max(-0.6, Math.min(0.6, srv.pos.x));
    this.holdBall(srv);
    this.updateHudScore();
    const gp = this.score.gamePoint(), mp = this.score.matchPoint();
    if (mp !== -1) { this.hud.callout('MATCH POINT', 'big', 1.6, this.comps[mp].name); Audio.play('ump_match_point'); this.venue.crowd?.cheer(0.4); }
    else if (gp !== -1) { this.hud.callout('GAME POINT', 'big', 1.4, this.comps[gp].name); Audio.play('ump_game_point'); }
    else if (this.score.isDeuce()) this.hud.callout('IGUAL', 'info', 1.2, 'Saque alternado a cada ponto');
    if (srv.setup.human) this.hud.setHint(this.twoPlayers ? `${srv.name}: escolha o saque (topspin = rápido, corte = curto, smash = com efeito)` : (this.hud.touchOn ? 'Saque: TOP = rápido · CORTE = curto · SMASH = com efeito' : `Saque: ${soloKeyLabel('topspin')}/clique = rápido · ${soloKeyLabel('corte')}/botão direito = curto · ${soloKeyLabel('smash')} = com efeito`));
    else this.hud.setHint('');
  }

  private holdBall(srv: Comp) {
    const dribble = this.state === 'serve' ? Math.abs(Math.sin(this.stateT * 5.5)) * 0.07 * Math.max(0, 1 - this.stateT / 2.5) : 0;
    this.ball.p = { x: srv.pos.x - srv.right * 0.22, y: TABLE.H + 0.06 + dribble, z: srv.sign * (TABLE.HL + 0.12) };
    this.ball.v = { x: 0, y: 0, z: 0 };
    this.ball.w = { x: 0, y: 0, z: 0 };
  }

  private toss(c: Comp, type: ServeType) {
    c.serveType = type;
    c.mode = 'toss';
    this.tossSwing = false;
    this.holdBall(c);
    this.ball.v.y = 2.35;
    this.setState('toss');
    if (c.setup.human) this.hud.setHint(this.hud.touchOn ? 'Toque de novo quando a bola cair na faixa amarela' : 'Aperte de novo quando a bola cair na faixa amarela');
  }

  private strikeServe(c: Comp, timing: number) {
    const intent = c.ai ? c.ai.serve() : { type: c.serveType, aimX: c.aim.x, aimDepth: c.aim.d, timing };
    if (c.ai) { intent.type = c.serveType; c.ai.lastServe = c.serveType; }
    const res = planServe(this.ball.p, c.i, intent, c.attrs, this.rand, c.errMul());
    this.ball.v = res.v; this.ball.w = res.w;
    this.ref.serve(c.i);
    c.mode = 'play';
    c.view.contact(this.ball.p, 'saque', 1);
    this.contacts.push({ t: this.simT, i: c.i, type: 'saque', side: 1, b: { ...this.ball.p } });
    c.stats.shots++;
    c.stats.topSpeed = Math.max(c.stats.topSpeed, res.speedKmh);
    this.world.fx.setTrailColor(topspinOf(this.ball));
    Audio.play('hit_pop', { vol: 0.8, rate: 1.05 });
    this.setState('rally');
    this.hud.setHint('');
    c.lastWhy = c.setup.human && timing < 0.55 ? 'Saque: aperte quando a bola cair na faixa amarela' : '';
    this.oppChip(c, SERVE_LABEL[intent.type]);
    if (c.setup.human) this.hud.shotInfo(SERVE_LABEL[intent.type], timing > 0.85 ? 'PERFEITO' : timing > 0.55 ? 'BOM' : 'FRACO', res.speedKmh, Math.hypot(res.w.x, res.w.y, res.w.z) * 9.55, timing > 0.85 ? 'q-top' : timing > 0.55 ? 'q-ok' : 'q-bad');
    this.afterStrike(c);
  }

  private afterStrike(c: Comp) {
    const o = this.comps[other(c.i)];
    const bv = this.ball.v;
    o.ai?.onOpponentHit(this.simT, speedDelay(Math.hypot(bv.x, bv.y, bv.z)));
    o.queued = null;
    o.from = { x: o.pos.x, z: o.pos.z };
    o.view.splitStep();
    c.hplan = null;
    this.planHuman(o);
    // assistência: onde a bola vai quicar do lado do humano
    const fx = this.world.fx;
    fx.marker.visible = false;
    if (o.setup.human && this.world.opts.assist) {
      let found = false;
      simulate(this.ball, 2, (b, ev) => {
        for (const e of ev) if (e.type === 'table' && e.side === o.i) { fx.marker.position.set(e.x, TABLE.H + 0.004, e.z); found = true; return true; }
        return b.p.y < 0.2;
      });
      fx.marker.visible = found;
    }
  }

  // ------------------------------------------------------------------ simulação
  private simStep(dt: number) {
    this.simT += dt;
    for (const c of this.comps) this.moveComp(c, dt);
    const s = this.state;
    if (s === 'serve') {
      const srv = this.comps[this.score.server()];
      this.holdBall(srv);
      if (srv.ai && this.stateT > 1.0 + this.rand() * 0.02 && this.rand() < 0.02) this.toss(srv, srv.ai.serve().type);
      return;
    }
    if (s === 'toss') {
      const srv = this.comps[this.score.server()];
      stepBall(this.ball, dt);
      const y = this.ball.p.y - TABLE.H;
      if (!this.tossSwing && this.ball.v.y < 0) {
        this.tossSwing = true;
        srv.view.startSwing('saque', 1, 0.38);
        this.swings.push({ t: this.simT, i: srv.i, type: 'saque', side: 1 });
      }
      if (srv.ai && this.ball.v.y < 0 && y <= 0.2 + (this.rand() - 0.5) * 0.02) {
        const pl = srv.ai.serve();
        this.strikeServe(srv, pl.timing);
      } else if (this.ball.v.y < 0 && y <= 0.13) this.strikeServe(srv, 0.3);
      return;
    }
    if (s === 'intro' || s === 'gameEnd' || s === 'matchEnd' || s === 'done') return;
    if (s === 'point') { if (this.ball.p.y > 0.03) stepBall(this.ball, dt); return; }
    if (s === 'rally') {
      if (this.setup.mode === 'treino' && this.ref.phase === 'dead') {
        if (this.simT >= this.training.next) this.launchTrainingBall();
        return;
      }
      this.evs.length = 0;
      stepBall(this.ball, dt, this.evs, this.rand);
      let res: RallyResult = null;
      for (const e of this.evs) {
        res = this.onBallEvent(e) ?? res;
        if (res) break;
      }
      const p = this.ball.p;
      if (!res && (Math.abs(p.z) > 4.5 || Math.abs(p.x) > 3.6 || p.y < 0.03)) {
        if (this.setup.mode === 'treino') { this.trainingMiss(); return; }
        res = this.ref.dead();
      }
      if (res) { this.onRallyEnd(res); return; }
      for (const c of this.comps) this.tryHit(c);
    }
  }

  private moveComp(c: Comp, dt: number) {
    let tx = c.pos.x, tz = c.pos.z, direct = false;
    const max = c.maxSpeed(this.autoMove);
    const serving = (this.state === 'serve' || this.state === 'toss') && this.score.server() === c.i && this.setup.mode !== 'treino';
    if (c.setup.human && c.input && this.autoMove) {
      // movimento automático: o atleta vai sozinho até a bola; o direcional/mouse só mira
      if (c.hplan && this.state === 'rally') { if (this.simT >= c.hplan.go) { tx = c.hplan.bodyX; tz = c.sign * c.hplan.bodyZ; } }
      else if (this.state === 'rally' && this.ref.hitter === c.i) { tx = this.comps[other(c.i)].pos.x * -0.2; tz = c.sign * (TABLE.HL + 0.6); }
      else if (!serving && this.state !== 'rally') { tx = c.pos.x * 0.9; tz = c.sign * (TABLE.HL + 0.6); }
    } else if (c.setup.human && c.input) {
      const mv = c.move;
      if (c.input.mouse && !this.twoPlayers && Math.abs(c.input.sx) + Math.abs(c.input.sy) === 0) {
        tx = c.input.mouse.x * 1.7;
        tz = c.sign * (TABLE.HL + 0.25 + (1 - (c.input.mouse.y + 1) / 2) * 1.7);
      } else {
        direct = true;
        c.vel.x += (mv.x * max - c.vel.x) * Math.min(1, dt * 14);
        c.vel.z += (mv.z * max - c.vel.z) * Math.min(1, dt * 14);
      }
    } else if (c.ai) {
      const plan = this.state === 'rally' ? c.ai.think(this.ball, this.simT, this.comps[other(c.i)].pos.x, c.pos.x) : null;
      if (plan) {
        tx = plan.bodyX; tz = c.sign * plan.bodyZ;
        if (!plan.swingStarted && this.simT >= plan.contactT - 0.16) {
          plan.swingStarted = true;
          const side: 1 | -1 = plan.fh ? 1 : -1;
          c.view.startSwing(plan.shot, side);
          this.swings.push({ t: this.simT, i: c.i, type: plan.shot, side });
        }
      } else if (this.state === 'rally' && this.ref.hitter === c.i) {
        tx = this.comps[other(c.i)].pos.x * -0.2; tz = c.sign * c.ai.homeZ();
      } else if (!serving) { tx = 0; tz = c.sign * c.ai.homeZ(); }
    }
    if (!direct) {
      const dx = tx - c.pos.x, dz = tz - c.pos.z;
      const d = Math.hypot(dx, dz);
      const want = Math.min(max, d * 7);
      const vx = d > 1e-4 ? (dx / d) * want : 0, vz = d > 1e-4 ? (dz / d) * want : 0;
      c.vel.x += (vx - c.vel.x) * Math.min(1, dt * 12);
      c.vel.z += (vz - c.vel.z) * Math.min(1, dt * 12);
    }
    c.pos.x += c.vel.x * dt;
    c.pos.z += c.vel.z * dt;
    if (serving) {
      c.pos.z = c.sign * (TABLE.HL + 0.35); c.vel.z = 0;
      c.pos.x = Math.max(-0.7, Math.min(0.7, c.pos.x));
    }
    c.pos.x = Math.max(-2.6, Math.min(2.6, c.pos.x));
    const za = Math.max(TABLE.HL + 0.14, Math.min(TABLE.HL + 2.8, c.pos.z * c.sign));
    c.pos.z = za * c.sign;
  }

  private onBallEvent(e: BallEvent): RallyResult {
    const fx = this.world.fx;
    const pan = this.ball.p.x / 2;
    if (e.type === 'table') {
      fx.ring(e.x, TABLE.H, e.z, 0xffffff, 1);
      Audio.tock(Math.min(3, e.speed), pan, 1);
      if (this.setup.mode === 'treino') return this.trainingBounce(e);
      if (e.side !== this.ref.hitter && this.comps[e.side].setup.human) fx.marker.visible = false;
      return this.ref.table(e.side);
    }
    if (e.type === 'net') {
      Audio.play('net', { vol: e.cord ? 0.5 : 0.9 });
      this.venue.netHit(e.cord ? 0.4 : 1);
      this.ref.net();
      if (e.cord) { this.hud.callout('FITA!', 'info', 0.8); Audio.play('crowd_ooh', { vol: 0.45 }); }
      const recv = this.comps[other(this.ref.hitter)];
      if (recv.setup.human) this.planHuman(recv);
      else recv.ai?.reread(this.simT);
      return null;
    }
    Audio.tock(0.8, pan, 0.6);
    if (this.setup.mode === 'treino') { this.trainingMiss(); return null; }
    return this.ref.dead();
  }

  // ------------------------------------------------------------------ rebatida
  /** Geometria da zona de rebatida com o corpo em (bodyX, bodyZ). Devolve o quanto o atleta está esticado (0..1) ou null. */
  private zone(c: Comp, bodyX: number, bodyZ: number, b: V3, v: V3): number | null {
    return zoneCheck(c.sign, c.right, c.reach(), bodyX, bodyZ, b, v);
  }

  private tryHit(c: Comp) {
    if (this.setup.mode === 'treino' && c.i === 1) return;
    if (!this.ref.canHit(c.i)) return;
    const st = this.zone(c, c.pos.x, c.pos.z, this.ball.p, this.ball.v);
    if (st === null) return;
    if (c.setup.human && !c.queued) {
      // o jogador precisa fazer o golpe: sem soltar o botão, a raquete não vai à bola
      if (c.charge) { c.missWhy = 'Segurou demais: solte o botão quando o anel fechar'; return; }
      if (!this.world.opts.autoBlock) { if (!c.missWhy) c.missWhy = 'Você não bateu: segure o golpe e solte quando o anel fechar'; return; }
    }
    c.missWhy = '';
    this.hit(c, st);
  }

  /** Golpe solto cedo demais: a raquete já passou quando a bola chega (fura). */
  private expireSwings() {
    for (const c of this.comps) {
      const q = c.queued;
      if (!q || !c.setup.human || this.simT - q.at <= IDEAL_LEAD + WHIFF_EARLY) continue;
      c.queued = null;
      // só conta como furada se havia bola para rebater
      if (this.state === 'rally' && this.ref.hitter !== c.i && c.hplan) {
        c.missWhy = 'Soltou cedo demais: a raquete passou antes da bola';
        this.hud.callout('FUROU', 'bad', 0.7);
      }
    }
  }

  /** Plano do humano depois que o adversário bate: ponto de contato, lado e quando a bola entra na zona. */
  private planHuman(c: Comp) {
    c.hplan = null;
    if (!c.setup.human) return;
    const best = predictContact(this.ball, c.i, TABLE.HL + 0.3, 0.26);
    if (!best) return;
    const fh = best.x * c.right > -0.22;
    const bodyX = best.x - c.right * (fh ? FH_OFFSET : BH_OFFSET);
    const bodyZ = Math.max(TABLE.HL + 0.16, best.za + 0.32);
    // tempo de reação do atleta antes de sair andando (como a CPU)
    const go = this.simT + AUTO_MOVE.react - 0.08 * a01(c.attrs.reflexo) + speedDelay(Math.hypot(this.ball.v.x, this.ball.v.y, this.ball.v.z));
    const plan: NonNullable<Comp['hplan']> = { bodyX, bodyZ, fh, hitT: this.simT + best.t, hit: { x: best.x, y: best.y, z: best.za * c.sign }, go };
    // quando a bola entra de fato na zona com o corpo no lugar planejado
    let bounced = this.ref.phase === 'receive';
    simulate(this.ball, 2.5, (b, ev, t) => {
      for (const e of ev) if (e.type === 'table' && e.side === c.i) bounced = true;
      if (bounced && this.zone(c, bodyX, bodyZ * c.sign, b.p, b.v) !== null) {
        plan.hitT = this.simT + t; plan.hit = { ...b.p };
        return true;
      }
      return b.p.y < 0.1 || Math.abs(b.p.z) > TABLE.HL + 3.5;
    }, STEP);
    c.hplan = plan;
  }

  private hit(c: Comp, stretch: number) {
    let type: ShotType, timing: number, aimX: number, aimDepth: number, timingLabel = '', cls = 'q-ok', timingMs = 0, autoBlock = false;
    let power: number | undefined;
    if (c.ai) {
      const plan = c.ai.plan;
      type = plan?.shot ?? 'bloqueio';
      timing = plan?.timing ?? 0.3;
      aimX = plan?.aimX ?? (this.rand() * 2 - 1) * 0.5;
      aimDepth = plan?.aimDepth ?? 0.3;
      if (!plan?.swingStarted) {
        const side: 1 | -1 = plan ? (plan.fh ? 1 : -1) : (this.ball.p.x - c.pos.x) * c.right > 0.2 ? 1 : -1;
        c.view.startSwing(type, side, 0.25);
        this.swings.push({ t: this.simT, i: c.i, type, side });
      }
    } else {
      const q = c.queued;
      aimX = c.aim.x; aimDepth = c.aim.d;
      if (q) {
        type = q.type;
        power = q.power;
        const tr = humanTiming(this.simT - q.at, c.attrs.reflexo);
        timing = tr.timing; timingLabel = tr.label; cls = tr.cls; timingMs = tr.ms;
      } else {
        type = 'bloqueio';
        timing = this.world.opts.assist ? 0.5 : 0.3;
        timingLabel = 'AUTOMÁTICO';
        autoBlock = true;
        cls = 'q-bad';
        const side: 1 | -1 = c.hplan ? (c.hplan.fh ? 1 : -1) : (this.ball.p.x - c.pos.x) * c.right > 0.2 ? 1 : -1;
        c.view.startSwing('bloqueio', side, 0.24);
        this.swings.push({ t: this.simT, i: c.i, type: 'bloqueio', side });
      }
      c.queued = null;
    }
    const sideNow: 1 | -1 = c.ai?.plan ? (c.ai.plan.fh ? 1 : -1) : c.hplan ? (c.hplan.fh ? 1 : -1) : (this.ball.p.x - c.pos.x) * c.right > 0.2 ? 1 : -1;
    c.view.contact(this.ball.p, type, sideNow);
    this.contacts.push({ t: this.simT, i: c.i, type, side: sideNow, b: { ...this.ball.p } });
    c.hplan = null;
    const incomingSpeed = Math.hypot(this.ball.v.x, this.ball.v.y, this.ball.v.z);
    const moved = Math.hypot(c.pos.x - c.from.x, c.pos.z - c.from.z);
    const pressure = pressureOf(this.ball, moved, this.ref.shots, this.lastPower);
    const res = planShot(this.ball, c.i, { type, aimX, aimDepth, timing, stretch, pressure, power }, c.attrs, this.rand, c.errMul());
    this.ball.v = res.v; this.ball.w = res.w;
    this.lastPower = power ?? 0;
    if (c.setup.human) {
      c.lastWhy = autoBlock ? 'Sem golpe: o atleta só bloqueou (aperte um golpe antes da bola chegar)'
        : res.cause === 'timing' ? `Soltou ${timingMs < 0 ? 'tarde' : 'cedo'} (${Math.abs(timingMs)} ms): solte quando o anel fechar`
        : res.cause;
    }
    this.oppChip(c, SHOT_LABEL[type]);
    this.ref.hit(c.i);
    c.stats.shots++;
    c.stats.topSpeed = Math.max(c.stats.topSpeed, res.speedKmh);
    const fx = this.world.fx;
    fx.setTrailColor(topspinOf(this.ball), type === 'smash');
    this.tmp.set(this.ball.p.x, this.ball.p.y, this.ball.p.z);
    fx.burst(this.tmp, type === 'smash' ? 26 : 10, type === 'smash' ? 2.5 : 1.2, type === 'smash' ? 0xffc400 : 0xfff0d0);
    const pan = this.ball.p.x / 2;
    if (type === 'smash') { Audio.play(`hit_power${(Math.random() * 2) | 0}`, { vol: 0.9, rate: 1.5, pan }); this.world.rig.shake(0.05); }
    else if (type === 'bloqueio' || type === 'corte') Audio.play(`hit_flat${(Math.random() * 3) | 0}`, { vol: 0.5 + Math.min(0.35, incomingSpeed / 25), rate: 0.95 + Math.random() * 0.1, pan });
    else Audio.play('hit_pop', { vol: 0.55 + Math.min(0.4, incomingSpeed / 25), rate: 0.95 + Math.random() * 0.15, pan });
    if (c.setup.human) vibrate(type === 'smash' ? 28 : 14);
    if (this.world.opts.shake && (type === 'smash' || (c.setup.human && timing > 0.85))) this.hitStop = type === 'smash' ? 0.07 : 0.045;
    if (c.setup.human && timing > 0.85 && type !== 'smash') fx.burst(this.tmp, 14, 1.6, 0xffd400);
    if (c.setup.human) this.hud.shotInfo(SHOT_LABEL[type] + (power !== undefined ? ` · ${power < 0.34 ? 'segura' : power < 0.8 ? 'forte' : 'máxima'}` : ''), timingLabel, res.speedKmh, Math.hypot(res.w.x, res.w.y, res.w.z) * 9.55, cls);
    if (this.setup.mode === 'treino') { this.training.hits++; this.lesson.type = type; this.lesson.timing = autoBlock ? 0 : timing; this.lesson.power = power ?? 0; }
    this.hud.setRally(this.ref.shots >= 4 ? `Rali ${this.ref.shots}` : '');
    if (this.ref.shots >= 8) this.venue.crowd?.cheer(Math.min(0.5, this.ref.shots * 0.03));
    this.afterStrike(c);
  }

  /** Etiqueta do golpe que vem do adversário (tipo e efeito em texto: não depende só da cor do rastro). */
  private oppChip(hitter: Comp, label: string) {
    const recv = this.comps[other(hitter.i)];
    if (!recv.setup.human || this.twoPlayers || this.setup.mode === 'treino') return;
    const top = topspinOf(this.ball), side = Math.abs(this.ball.w.y);
    const spin = top > 150 ? ['TOPSPIN FORTE', 'top'] : top < -BACKSPIN_HEAVY * 0.9 ? ['CORTE PESADO', 'back'] : top < -BACKSPIN_HEAVY * 0.35 ? ['CORTE', 'back']
      : side > 120 ? ['EFEITO LATERAL', 'side'] : top > 40 ? ['TOPSPIN', 'top'] : ['SEM EFEITO', 'flat'];
    this.hud.oppShot(label, spin[0], spin[1] as 'top' | 'back' | 'side' | 'flat');
  }

  // ------------------------------------------------------------------ fim do rali
  private onRallyEnd(res: Exclude<RallyResult, null>) {
    this.world.fx.marker.visible = false;
    this.hud.setRally('');
    this.lastResult = res;
    this.setState('point');
    if (res.kind === 'let') {
      this.hud.callout('LET', 'info', 1.2, 'Saque tocou na rede: repete o ponto');
      this.nextAfterPoint = 'serve';
      return;
    }
    const w = this.comps[res.winner], l = this.comps[other(res.winner)];
    w.stats.points++;
    const err = /Fora|rede|Saque/i.test(res.reason);
    if (err) l.stats.errors++; else w.stats.winners++;
    if (res.reason === 'Ace') w.stats.aces++;
    const rally = this.ref.shots;
    this.longestRally = Math.max(this.longestRally, rally);
    this.smashWinner = !err && this.swings.some((s) => s.i === res.winner && s.type === 'smash');
    w.mode = 'pump'; l.mode = 'miss';
    for (const c of this.comps) c.ai?.notePoint(res.winner === c.i, this.ref.shots);
    const outcome = this.score.point(res.winner);
    this.updateHudScore();
    const humanWon = w.setup.human;
    const anyHuman = w.setup.human || l.setup.human;
    const kind = !anyHuman || this.twoPlayers ? 'info' : humanWon ? 'good' : 'bad';
    let sub = `Ponto ${w.name}`;
    if (l.setup.human && this.setup.mode !== 'treino') {
      if (err && l.lastWhy) sub = l.lastWhy;
      else if (!err && l.missWhy) sub = l.missWhy;
      else if (!err && res.reason !== 'Ace') sub = `Ponto ${w.name}: a bola passou fora do seu alcance`;
      else if (res.reason === 'Ace') sub = 'Ace: leia o saque pela etiqueta no alto da tela';
    }
    this.hud.callout(res.reason.toUpperCase(), kind, sub === `Ponto ${w.name}` ? 1.4 : 2.4, sub);
    if (err && rally >= 10) Audio.play('crowd_ooh', { vol: 0.5 });
    const crowdLevel = Math.min(1, 0.25 + rally * 0.07 + (this.smashWinner ? 0.3 : 0));
    this.venue.crowd?.cheer(crowdLevel * this.setup.arena.crowd + 0.2);
    if (rally >= 8 || this.smashWinner) Audio.play('crowd_cheer', { vol: 0.5 + crowdLevel * 0.4 });
    else Audio.play('applause', { vol: 0.35 + crowdLevel * 0.3 });
    if (humanWon && !this.twoPlayers) Audio.play('jingle_point', { vol: 0.35 });
    if (outcome.matchWon) { this.nextAfterPoint = 'matchEnd'; return; }
    if (outcome.gameWon) { this.nextAfterPoint = 'gameEnd'; return; }
    if (outcome.changeEnds) this.hud.callout('TROCA DE LADO', 'info', 1.6, '5 pontos no game decisivo');
    this.nextAfterPoint = this.world.opts.replays && (rally >= 7 || this.smashWinner) ? 'replay' : 'serve';
  }

  private afterPoint() {
    for (const c of this.comps) c.mode = 'play';
    const nx = this.nextAfterPoint;
    if (nx === 'matchEnd') this.startMatchEnd();
    else if (nx === 'gameEnd') this.startGameEnd();
    else this.beginServe();
  }

  private startGameEnd() {
    this.setState('gameEnd');
    const h = this.score.history[this.score.history.length - 1];
    const w = h[0] > h[1] ? 0 : 1;
    this.hud.callout(`GAME ${this.comps[w].name.split(' ')[0].toUpperCase()}`, 'big', 2.6, `${h[0]} – ${h[1]}  ·  games ${this.score.games[0]} x ${this.score.games[1]}`);
    Audio.play('ump_game_over', { vol: 0.8 });
    this.venue.crowd?.cheer(0.6);
    this.updateHudScore();
  }

  private startMatchEnd() {
    this.setState('matchEnd');
    const w = this.comps[this.score.winner as Pid];
    w.mode = 'win'; this.comps[other(w.i)].mode = 'lose';
    const rig = this.world.rig;
    rig.mode = 'vencedor';
    rig.hero.set(w.pos.x, 0, w.pos.z);
    rig.heroFacing = -w.sign;
    this.hud.callout(`${w.name.toUpperCase()} VENCE!`, 'big', 5, this.score.history.map((h) => `${h[0]}-${h[1]}`).join('  ·  '));
    this.venue.crowd?.cheer(1);
    this.venue.crowd?.startWave();
    Audio.play('crowd_cheer_big', { vol: 0.8 });
    if (this.twoPlayers || w.setup.human) {
      this.world.fx.startConfetti(this.world.scene);
      Audio.play('vo_you_win'); Audio.playMusic('music_victory');
    } else { Audio.play('vo_you_lose'); Audio.play('jingle_lose', { vol: 0.6 }); Audio.playMusic(null); }
  }

  private ended = false;
  private endTimer = 0;
  private emit(r: MatchResult) {
    if (this.ended) return; // o resultado sai uma vez só (fim do treino + sair, sair no fim etc.)
    this.ended = true;
    clearTimeout(this.endTimer);
    this.onEnd?.(r);
  }

  private finish() {
    const result: MatchResult = {
      winner: this.score.winner === -1 ? 1 : this.score.winner,
      games: [...this.score.games] as [number, number],
      history: this.score.history.map((h) => [...h] as [number, number]),
      stats: [this.comps[0].stats, this.comps[1].stats],
      longestRally: this.longestRally,
    };
    if (this.setup.lesson) result.lesson = true;
    if (this.setup.mode === 'treino') result.training = { score: this.training.score, best: this.training.best, hits: this.training.hits };
    this.emit(result);
  }

  /** Desistir / sair pelo menu de pausa. */
  quit() {
    // partida já decidida (comemoração na tela): vale o resultado de verdade
    if (this.score.winner !== -1 && this.setup.mode !== 'treino') { this.finish(); return; }
    this.emit({ winner: 1, games: [...this.score.games] as [number, number], history: this.score.history, stats: [this.comps[0].stats, this.comps[1].stats], longestRally: this.longestRally, quit: true });
  }

  // ------------------------------------------------------------------ replay
  private record() {
    const b = this.ball.p;
    this.rec.push({ t: this.simT, b: [b.x, b.y, b.z], vis: true, c: this.comps.map((c) => [c.pos.x, c.pos.z, c.vel.x, c.vel.z] as [number, number, number, number]) });
    if (this.rec.length > 1500) this.rec.shift();
  }

  private startReplay() {
    if (this.rec.length < 10) { this.afterPoint(); return; }
    // continua gravando um pouco depois do ponto
    this.setState('replay');
    this.replayT = this.rec[0].t; this.replayIdx = 0; this.replaySwing = 0; this.replayContact = 0;
    this.world.rig.mode = 'tv';
    Audio.setRate(0.6);
    this.hud.callout('REPLAY', 'info', 1.2);
    this.world.fx.clearTrail();
    for (const c of this.comps) c.mode = 'play';
  }

  private updateReplay(dt: number) {
    this.replayT += dt * 0.38;
    while (this.replayIdx < this.rec.length - 1 && this.rec[this.replayIdx + 1].t <= this.replayT) this.replayIdx++;
    const f = this.rec[this.replayIdx];
    while (this.replaySwing < this.swings.length && this.swings[this.replaySwing].t <= this.replayT) {
      const s = this.swings[this.replaySwing++];
      this.comps[s.i].view.startSwing(s.type, s.side, s.type === 'saque' ? 0.38 : 0.34);
    }
    while (this.replayContact < this.contacts.length && this.contacts[this.replayContact].t <= this.replayT) {
      const k = this.contacts[this.replayContact++];
      this.comps[k.i].view.contact(k.b, k.type, k.side);
    }
    this.world.fx.setBall(f.b[0], f.b[1], f.b[2], f.vis);
    this.world.rig.focus.set(f.b[0], f.b[1], f.b[2]);
    this.comps.forEach((c, i) => {
      c.view.root.position.set(f.c[i][0], 0, f.c[i][1]);
      c.view.update(dt * 0.38, { vx: f.c[i][2], vz: f.c[i][3], mode: 'play', ball: { x: f.b[0], y: f.b[1], z: f.b[2] } });
    });
    const smp = Input.sample(0, this.twoPlayers, dt);
    const skip = this.stateT > 0.3 && (smp.anyPressed || Input.any('Space', 'Enter', 'Escape'));
    Input.endFrame();
    if (this.replayIdx >= this.rec.length - 1 || skip) {
      Audio.setRate(1);
      this.world.rig.mode = this.twoPlayers ? 'lateral' : this.world.opts.camera;
      this.afterPoint();
    }
  }

  // ------------------------------------------------------------------ treino
  private setupTraining() {
    const m = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.5, metalness: 0.4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.35), mat); body.position.y = TABLE.H + 0.12;
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.2, 12), new THREE.MeshStandardMaterial({ color: 0xf5c400 }));
    nozzle.rotation.x = Math.PI / 2; nozzle.position.set(0, TABLE.H + 0.18, 0.18);
    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.12, 0.25, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
    hopper.position.y = TABLE.H + 0.4;
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, TABLE.H, 8), mat); stand.position.y = TABLE.H / 2;
    m.add(body, nozzle, hopper, stand);
    m.position.set(0, 0, -TABLE.HL - 0.3);
    this.machine = m;
    this.world.scene.add(m);
    this.comps[1].view.root.visible = false;
    const mk = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 36), new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.85, depthWrite: false }));
    mk.rotation.x = -Math.PI / 2;
    this.training.marker = mk;
    this.world.scene.add(mk);
    try { this.training.best = Number(localStorage.getItem('mesa-de-ouro:treino')) || 0; } catch { /* ok */ }
    this.newTarget();
  }

  private newTarget() {
    const t = this.training;
    t.target = { x: (this.rand() * 2 - 1) * 0.5, z: -(0.35 + this.rand() * 0.85) * TABLE.HL * 0.95 };
    t.marker?.position.set(t.target.x, TABLE.H + 0.004, t.target.z);
  }

  private launchTrainingBall() {
    const kinds = [260, -200, 0, 300];
    const step = this.setup.lesson ? LESSON[this.lesson.step] : null;
    const top = step ? step.top : kinds[(this.rand() * kinds.length) | 0];
    const p = { x: (this.rand() - 0.5) * 0.3, y: TABLE.H + 0.22, z: -TABLE.HL - 0.12 };
    const spread = step ? 0.3 : 0.55;
    const tx = (this.rand() * 2 - 1) * spread, tz = (0.45 + this.rand() * 0.45) * TABLE.HL;
    const w = spinFor({ x: tx - p.x, y: 0, z: tz - p.z }, top, 0);
    const pace = step ? step.pace : top === 300 ? 11 : top < 0 ? 5.5 : 8;
    const { v } = solveShot(p, tx, tz, w, Math.hypot(tx - p.x, tz - p.z) / pace, 0.04);
    this.ball.p = p; this.ball.v = v; this.ball.w = w;
    this.ref.phase = 'rally_opp'; this.ref.hitter = 1; this.ref.shots = 1;
    this.world.fx.setTrailColor(topspinOf(this.ball));
    Audio.play('hit_pop', { vol: 0.4, rate: 1.3 });
    this.afterStrike(this.comps[1]);
  }

  private trainingBounce(e: Extract<BallEvent, { type: 'table' }>): RallyResult {
    const t = this.training;
    if (this.ref.phase === 'rally_opp' && this.ref.hitter === 1) {
      if (e.side === 0) this.ref.phase = 'receive';
      return null;
    }
    if (this.ref.phase === 'receive' && e.side === 0) { this.trainingMiss(); return null; }
    if (this.ref.phase === 'rally_opp' && this.ref.hitter === 0) {
      if (e.side === 1) {
        const d = Math.hypot(e.x - t.target.x, e.z - t.target.z);
        if (this.setup.lesson) { this.lessonHit(d < 0.24); this.ref.phase = 'dead'; this.training.next = this.simT + 0.9; return null; }
        if (d < 0.24) {
          const pts = 100 * t.combo;
          t.score += pts; t.combo = Math.min(8, t.combo + 1);
          this.hud.callout(`+${pts}`, 'good', 0.9, t.combo > 2 ? `COMBO x${t.combo - 1}` : 'NO ALVO');
          this.world.fx.ring(e.x, TABLE.H, e.z, 0xffd400, 3);
          Audio.play('jingle_point', { vol: 0.3, rate: 1.2 });
          this.newTarget();
        } else { t.score += 10; this.hud.callout('+10', 'info', 0.6); }
      } else { this.trainingMiss(); }
      this.ref.phase = 'dead';
      this.training.next = this.simT + 0.55;
    }
    return null;
  }

  private trainingMiss() {
    if (this.ref.phase === 'dead') return;
    this.training.combo = 1;
    this.ref.phase = 'dead';
    this.training.next = this.simT + (this.setup.lesson ? 1.1 : 0.55);
    this.hud.callout(this.setup.lesson ? 'TENTE DE NOVO' : 'ERROU', 'bad', 0.8);
  }

  private lessonHit(inTarget: boolean) {
    const L = this.lesson, step = LESSON[L.step];
    if (!step) return;
    if (!step.ok({ type: L.type, timing: L.timing, power: L.power, inTarget })) {
      this.hud.callout('QUASE', 'info', 0.9, step.miss);
      return;
    }
    L.count++;
    Audio.play('jingle_point', { vol: 0.3, rate: 1.2 });
    if (inTarget) this.newTarget();
    if (L.count < step.need) { this.hud.callout('ISSO!', 'good', 0.8); return; }
    L.step++; L.count = 0;
    if (L.step >= LESSON.length) {
      try { localStorage.setItem(LESSON_KEY, '1'); } catch { /* ok */ }
      this.hud.lesson('');
      this.hud.callout('TUTORIAL CONCLUÍDO', 'big', 3, 'Agora é com você: carreira ou partida rápida');
      Audio.play('jingle_win', { vol: 0.5 });
      this.setState('done');
      this.endTimer = window.setTimeout(() => this.finish(), 2600);
      return;
    }
    this.hud.callout('ETAPA CONCLUÍDA', 'good', 1.4, LESSON[L.step].title);
    this.training.next = this.simT + 1.8;
  }

  private trainingHud() {
    if (this.setup.lesson) {
      const L = this.lesson, step = LESSON[L.step];
      if (this.training.marker) this.training.marker.visible = L.step === LESSON.length - 1;
      if (step && this.state !== 'done') this.hud.lesson(`${L.step + 1}/${LESSON.length} · ${step.title}`, step.text(isTouch), `${L.count} de ${step.need}`);
      this.hud.setRally('');
      return;
    }
    const t = this.training;
    this.hud.setRally(`Pontos ${t.score}  ·  Combo x${t.combo}  ·  ${Math.max(0, Math.ceil(t.time))}s  ·  Recorde ${t.best}`);
  }

  /** Relógio do treino em tempo real (chamado pelo main). */
  tickTraining(dt: number) {
    if (this.setup.mode !== 'treino' || this.state !== 'rally' || this.paused) return;
    const t = this.training;
    if (!this.setup.lesson) t.time -= dt;
    if (this.ref.phase !== 'dead' && (this.ball.p.y < 0.05 || Math.abs(this.ball.p.z) > 4.5)) this.trainingMiss();
    if (t.time <= 0) {
      if (t.score > t.best) { t.best = t.score; try { localStorage.setItem('mesa-de-ouro:treino', String(t.best)); } catch { /* ok */ } }
      this.hud.callout('FIM DO TREINO', 'big', 3, `${t.score} pontos`);
      this.setState('done');
      this.endTimer = window.setTimeout(() => this.finish(), 1800);
    }
  }
}
