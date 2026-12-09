// Telas (DOM): título, menu, configuração das partidas, carreira, opções, pausa, resultado, ajuda e créditos.
import { Audio } from '../core/audio';
import { saveOptions, type Options } from '../core/save';
import { assignKey, DEFAULT_KEYS, KEY_ACTIONS, keyLabel, RESERVED_KEYS, soloKeyLabel, type KeyAction } from '../core/input';
import { canFullscreen, install, installMode, isFullscreen, isMobile, isTouch, onInstallChange, toggleFullscreen } from '../core/platform';
import {
  ARENAS, ATTR_LABEL, COUNTRIES, DIFFICULTIES, HAIR_COLORS, overall, RIVALS, SHIRT_COLORS, SKIN_COLORS, STYLE_LABEL, TOURNAMENTS,
  type Athlete, type Attrs, type Style,
} from '../data/content';
import {
  buyGear, canEnter, closeTournament, currentMatch, deleteCareer, eligible, entry, GEAR, GEAR_STEP, loadCareer, MAX_PLAYS, me, newCareer, opponentId,
  PLAYER_ID, playsLeft, rankOf, roundName, upgrade, upgradeCost, withGear, type CareerSave,
} from '../game/career';
import { lessonDone, type MatchResult, type MatchSetup } from '../game/match';
import { ACHIEVEMENTS, dailyChallenge, unlock, unlocked, winDaily, type Achievement } from '../game/achievements';

const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export interface App {
  opts: Options;
  startMatch: (setup: MatchSetup, after: (r: MatchResult) => void) => void;
  applyOptions: () => void;
}

const DEFAULT_ME: Athlete = {
  id: 'voce', name: 'Você', nick: '', country: 'BRA', style: 'equilibrado',
  attrs: { forca: 72, efeito: 72, controle: 72, velocidade: 72, reflexo: 72 },
  look: { skin: 0xe0b48c, hair: 0x3a2416, hairStyle: 'curto', shirt: 0xf5c400, shorts: 0x111111, trim: 0x18a058 },
  bio: '',
};

function attrBars(a: Attrs) {
  return (Object.keys(ATTR_LABEL) as (keyof Attrs)[]).map((k) =>
    `<div class="bar"><span>${ATTR_LABEL[k]}</span><i><b style="width:${a[k]}%"></b></i><em>${a[k]}</em></div>`).join('');
}

function avatar(a: Athlete, size = 54) {
  return `<span class="avatar" style="--s:${size}px;--shirt:${hex(a.look.shirt)};--skin:${hex(a.look.skin)};--hair:${hex(a.look.hair)};--trim:${hex(a.look.trim)}"><i class="av-hair"></i><i class="av-head"></i><i class="av-body"></i></span>`;
}

export class Screens {
  root: HTMLElement;
  private stack: (() => void)[] = [];
  private career: CareerSave | null = null;
  private lastSetup: MatchSetup | null = null;

  constructor(parent: HTMLElement, private app: App) {
    this.root = document.createElement('div');
    this.root.className = 'screens';
    parent.append(this.root);
    addEventListener('keydown', (e) => {
      if (this.root.classList.contains('hidden')) return;
      if (e.code === 'Escape' && this.stack.length > 1) { e.preventDefault(); this.back(); e.stopImmediatePropagation(); }
    });
  }

  hide() { this.root.classList.add('hidden'); this.root.innerHTML = ''; }
  get visible() { return !this.root.classList.contains('hidden'); }
  /** Profundidade da pilha de telas (para Esc/B saberem se há para onde voltar). */
  get depth() { return this.stack.length; }
  clearStack() { this.stack = []; }
  goBack() { if (this.stack.length > 1) this.back(); }
  /** Navegação por controle: move o foco entre os botões visíveis. */
  moveFocus(step: number) {
    const list = [...this.root.querySelectorAll<HTMLElement>('button:not([disabled]), input, select')].filter((e) => e.offsetParent !== null);
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const next = list[(i + step + list.length) % list.length];
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
    Audio.play('ui_move', { vol: 0.25 });
  }
  clickPrimary() { this.root.querySelector<HTMLElement>('button.primary:not([disabled]), button:not([disabled])')?.click(); }

  private render(html: string, cls = '') {
    this.root.classList.remove('hidden');
    this.root.innerHTML = `<div class="panel ${cls}">${html}</div>`;
    this.root.querySelectorAll('button').forEach((b) => b.addEventListener('pointerenter', () => Audio.play('ui_move', { vol: 0.25 })));
    const first = this.root.querySelector<HTMLElement>('[data-focus], button.primary, button');
    first?.focus({ preventScroll: true });
  }
  private on(sel: string, fn: (el: HTMLElement) => void) {
    this.root.querySelectorAll<HTMLElement>(sel).forEach((el) => el.addEventListener('click', () => { Audio.play('ui_ok', { vol: 0.4 }); fn(el); }));
  }
  private push(fn: () => void) { this.stack.push(fn); fn(); }
  private back() { Audio.play('ui_back', { vol: 0.4 }); this.stack.pop(); const f = this.stack[this.stack.length - 1]; if (f) f(); }
  private reset(fn: () => void) { this.stack = [fn]; fn(); }

  // ----------------------------------------------------------------- título e menu
  title() {
    this.stack = [];
    this.render(`
      <div class="title">
        <div class="logo"><span class="ball"></span><h1>MESA<br>DE OURO</h1></div>
        <p class="tag">Tênis de mesa competitivo em 3D</p>
        <button class="primary big" data-go>Jogar</button>
        <p class="small">${isTouch ? 'Toque para começar' : 'Clique ou aperte Enter'}</p>
      </div>`, 'center clear');
    const go = () => { Audio.unlock(); Audio.play('ui_start', { vol: 0.6 }); Audio.playMusic('music_menu'); this.reset(() => this.menu()); };
    this.on('[data-go]', go);
  }

  menu() {
    const c = loadCareer();
    // no celular sem teclado/controle, não há como dois jogadores controlarem a partida
    const pads = [...(navigator.getGamepads?.() ?? [])].filter(Boolean).length;
    const twoOk = !isMobile || pads >= 1;
    const daily = dailyChallenge();
    this.render(`
      <h2 class="logo-small">MESA DE OURO</h2>
      <div class="menu">
        <button class="primary" data-m="carreira"><b>Carreira</b><span>${c ? `Temporada ${c.season} · nº ${rankOf(c)} do mundo` : 'Do nº 64 ao topo do ranking mundial'}</span></button>
        <button data-m="rapida"><b>Partida rápida</b><span>Escolha adversário, arena e formato</span></button>
        <button data-m="dois" ${twoOk ? '' : 'disabled'}><b>2 jogadores</b><span>${twoOk ? 'Mesmo teclado ou dois controles' : 'Conecte um teclado ou dois controles'}</span></button>
        <button data-m="desafio"><b>Desafio do dia</b><span>${daily.done ? 'Vencido hoje ✓ · volte amanhã' : `${esc(daily.opp.name)} · ${daily.diff.name} · ${daily.bestOf === 1 ? '1 game' : 'melhor de 3'}`}</span></button>
        <button data-m="tutorial" class="${lessonDone() ? '' : 'install'}"><b>Tutorial</b><span>${lessonDone() ? 'Rever o básico em 2 minutos' : 'Novo por aqui? Comece aqui: 2 minutos'}</span></button>
        <button data-m="treino"><b>Treino</b><span>Máquina de bolas e alvos: 60 segundos</span></button>
        <button data-m="ajuda"><b>Como jogar</b><span>Controles, golpes e regras</span></button>
        <button data-m="conquistas"><b>Conquistas</b><span>${Object.keys(unlocked()).length} de ${ACHIEVEMENTS.length}</span></button>
        <button data-m="opcoes"><b>Opções</b><span>Som, gráficos, câmera e ritmo</span></button>
        <button data-m="creditos"><b>Créditos</b><span>Equipe, sons e licenças</span></button>
        ${this.installButton()}
      </div>`, 'menu-panel');
    this.on('[data-m]', (el) => {
      const m = el.dataset.m!;
      if (m === 'carreira') this.push(() => this.careerHome());
      if (m === 'rapida') this.push(() => this.quickSetup());
      if (m === 'dois') this.push(() => this.twoSetup());
      if (m === 'treino') this.startTraining();
      if (m === 'tutorial') this.startTraining(true);
      if (m === 'conquistas') this.push(() => this.achievements());
      if (m === 'desafio') {
        const mine = loadCareer()?.player ?? DEFAULT_ME;
        this.play({
          mode: 'exibicao', bestOf: daily.bestOf, arena: daily.arena, title: 'Desafio do dia',
          players: [{ athlete: { ...mine, attrs: { ...DEFAULT_ME.attrs } }, human: true, diff: daily.diff }, { athlete: daily.opp, human: false, diff: daily.diff }],
        });
      }
      if (m === 'ajuda') this.push(() => this.help());
      if (m === 'opcoes') this.push(() => this.options());
      if (m === 'creditos') this.push(() => this.credits());
      if (m === 'instalar') {
        if (installMode() === 'ios') this.push(() => this.installIOS());
        else void install().then(() => this.menu());
      }
    });
    if (!this.installWatch) this.installWatch = onInstallChange(() => { if (this.root.querySelector('.menu-panel')) this.menu(); });
  }

  private installWatch: (() => void) | null = null;
  private installButton() {
    const mode = installMode();
    if (!mode) return '';
    const where = isMobile ? 'na tela inicial do celular' : 'no computador, com atalho e janela própria';
    return `<button class="install" data-m="instalar"><b>Instalar o app</b><span>Ícone ${where} · funciona offline</span></button>`;
  }

  installIOS() {
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Instalar no iPhone</h2></header>
      <ol class="steps">
        <li>No Safari, toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>
        <li>Escolha <b>Adicionar à Tela de Início</b>.</li>
        <li>Abra o <b>Mesa de Ouro</b> pelo ícone: o jogo roda em tela cheia e funciona offline.</li>
      </ol>`);
    this.on('[data-back]', () => this.back());
  }

  // ----------------------------------------------------------------- partida rápida
  private quick = { opp: 'lucia', arena: 'clube', bestOf: 3, diff: '' };
  quickSetup() {
    const q = this.quick;
    if (!q.diff) q.diff = this.app.opts.difficulty;
    const opp = RIVALS.find((r) => r.id === q.opp)!;
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Partida rápida</h2></header>
      <div class="setup">
        <section>
          <h3>Adversário</h3>
          <div class="cards">${RIVALS.map((r) => `
            <button class="card ${r.id === q.opp ? 'sel' : ''}" data-opp="${r.id}">
              ${avatar(r)}<b>${esc(r.name)}</b><span>${r.country} · ${STYLE_LABEL[r.style]}</span><em>${overall(r.attrs)}</em>
            </button>`).join('')}</div>
        </section>
        <section class="detail">
          <div class="who">${avatar(opp, 72)}<div><h3>${esc(opp.name)}</h3><p class="nick">"${esc(opp.nick)}" · ${opp.country} · ${STYLE_LABEL[opp.style]}</p></div></div>
          <p>${esc(opp.bio)}</p>
          ${attrBars(opp.attrs)}
          <h3>Arena</h3>
          <div class="seg">${ARENAS.map((a) => `<button class="${a.id === q.arena ? 'on' : ''}" data-arena="${a.id}">${esc(a.name)}</button>`).join('')}</div>
          <h3>Formato</h3>
          <div class="seg">${[1, 3, 5, 7].map((n) => `<button class="${n === q.bestOf ? 'on' : ''}" data-bo="${n}">${n === 1 ? '1 game' : `Melhor de ${n}`}</button>`).join('')}</div>
          <h3>Dificuldade</h3>
          <div class="seg">${DIFFICULTIES.map((d) => `<button class="${d.id === q.diff ? 'on' : ''}" data-diff="${d.id}">${d.name}</button>`).join('')}</div>
          <button class="primary big" data-start>Começar partida</button>
        </section>
      </div>`, 'wide');
    this.on('[data-back]', () => this.back());
    this.on('[data-opp]', (el) => { q.opp = el.dataset.opp!; this.quickSetup(); });
    this.on('[data-arena]', (el) => { q.arena = el.dataset.arena!; this.quickSetup(); });
    this.on('[data-bo]', (el) => { q.bestOf = Number(el.dataset.bo); this.quickSetup(); });
    this.on('[data-diff]', (el) => { q.diff = el.dataset.diff!; this.quickSetup(); });
    this.on('[data-start]', () => {
      const diff = DIFFICULTIES.find((d) => d.id === q.diff)!;
      const mine = loadCareer()?.player;
      const setup: MatchSetup = {
        mode: 'exibicao', bestOf: q.bestOf, arena: ARENAS.find((a) => a.id === q.arena)!, title: 'Exibição',
        players: [{ athlete: mine ? { ...mine, attrs: { ...DEFAULT_ME.attrs } } : DEFAULT_ME, human: true, diff }, { athlete: opp, human: false, diff }],
      };
      this.play(setup);
    });
  }

  // ----------------------------------------------------------------- 2 jogadores
  private two = { a: 'ana', b: 'kenji', arena: 'neon', bestOf: 3 };
  twoSetup() {
    const t = this.two;
    const list = (key: 'a' | 'b') => RIVALS.map((r) => `<button class="chip ${t[key] === r.id ? 'on' : ''}" data-${key}="${r.id}">${esc(r.name)}</button>`).join('');
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>2 jogadores</h2></header>
      <div class="two">
        <section><h3>Jogador 1 <small>W A S D · F topspin · G corte · H smash · T flick</small></h3><div class="chips">${list('a')}</div></section>
        <section><h3>Jogador 2 <small>setas · M (ou 1) topspin · vírgula (2) corte · ponto (3) smash</small></h3><div class="chips">${list('b')}</div></section>
        <h3>Arena</h3>
        <div class="seg">${ARENAS.map((a) => `<button class="${a.id === t.arena ? 'on' : ''}" data-arena="${a.id}">${esc(a.name)}</button>`).join('')}</div>
        <h3>Formato</h3>
        <div class="seg">${[1, 3, 5].map((n) => `<button class="${n === t.bestOf ? 'on' : ''}" data-bo="${n}">${n === 1 ? '1 game' : `Melhor de ${n}`}</button>`).join('')}</div>
        <p class="small">Câmera lateral. Com dois controles conectados, cada um usa o seu.</p>
        <button class="primary big" data-start>Começar</button>
      </div>`, 'wide');
    this.on('[data-back]', () => this.back());
    this.on('[data-a]', (el) => { t.a = el.dataset.a!; this.twoSetup(); });
    this.on('[data-b]', (el) => { t.b = el.dataset.b!; this.twoSetup(); });
    this.on('[data-arena]', (el) => { t.arena = el.dataset.arena!; this.twoSetup(); });
    this.on('[data-bo]', (el) => { t.bestOf = Number(el.dataset.bo); this.twoSetup(); });
    this.on('[data-start]', () => {
      const d = DIFFICULTIES[2];
      const A = RIVALS.find((r) => r.id === t.a)!, B = RIVALS.find((r) => r.id === t.b)!;
      const eq = { forca: 75, efeito: 75, controle: 75, velocidade: 75, reflexo: 75 };
      this.play({
        mode: 'dois', bestOf: t.bestOf, arena: ARENAS.find((a) => a.id === t.arena)!, title: '1P x 2P',
        players: [{ athlete: { ...A, attrs: eq }, human: true, diff: d }, { athlete: { ...B, attrs: eq, id: B.id + '_2' }, human: true, diff: d }],
      });
    });
  }

  startTraining(lesson = false) {
    const mine = loadCareer()?.player ?? DEFAULT_ME;
    this.play({
      mode: 'treino', bestOf: 1, arena: ARENAS[0], title: lesson ? 'Tutorial' : 'Treino', lesson,
      players: [{ athlete: mine, human: true, diff: DIFFICULTIES[2] }, { athlete: RIVALS[0], human: false, diff: DIFFICULTIES[2] }],
    });
  }

  private play(setup: MatchSetup) {
    this.lastSetup = setup;
    this.hide();
    this.app.startMatch(setup, (r) => this.result(setup, r));
  }

  // ----------------------------------------------------------------- resultado
  /** Conquistas que a partida liberou. */
  private checkAchievements(setup: MatchSetup, r: MatchResult) {
    const ids: string[] = [];
    if (r.lesson && !r.quit) ids.push('tutorial');
    if (setup.mode === 'treino') { if ((r.training?.score ?? 0) >= 2000) ids.push('train2000'); return ids; }
    const st = r.stats[0];
    if (st.aces > 0) ids.push('ace');
    if (r.longestRally >= 20) ids.push('rally20');
    if (st.topSpeed >= 80) ids.push('speed80');
    const vsCpu = !setup.players[1].human && setup.players[0].human;
    if (vsCpu && !r.quit && r.winner === 0) {
      ids.push('win1');
      if (r.history.some((h) => h[0] >= 11 && h[1] === 0)) ids.push('clean');
      if (r.history.length > 1 && r.history[0][0] < r.history[0][1]) ids.push('comeback');
      const d = setup.players[1].diff.id;
      if (d === 'pro' || d === 'lenda') ids.push('pro');
      if (d === 'lenda') ids.push('lenda');
    }
    return ids;
  }

  /** Aviso discreto de conquista nova (empilha se vierem várias). */
  toastAchievements(list: Achievement[]) {
    list.forEach((a, i) => setTimeout(() => {
      const el = document.createElement('div');
      el.className = 'ach-toast';
      el.innerHTML = '<i>🏆</i><div><b></b><span></span></div>';
      el.querySelector('b')!.textContent = a.name;
      el.querySelector('span')!.textContent = a.desc;
      document.body.append(el);
      Audio.play('jingle_point', { vol: 0.35 });
      setTimeout(() => el.classList.add('out'), 3200);
      setTimeout(() => el.remove(), 3700);
    }, i * 900));
  }

  achievements() {
    const got = unlocked();
    const daily = dailyChallenge();
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Conquistas</h2><span class="small">${Object.keys(got).length} de ${ACHIEVEMENTS.length} · ${daily.wins} desafios do dia vencidos</span></header>
      <div class="achs">${ACHIEVEMENTS.map((a) => `<div class="ach ${got[a.id] ? 'on' : ''}"><i>${got[a.id] ? '🏆' : '🔒'}</i><div><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div></div>`).join('')}</div>`, 'wide');
    this.on('[data-back]', () => this.back());
  }

  result(setup: MatchSetup, r: MatchResult): void {
    Audio.playMusic('music_menu');
    const ids = this.checkAchievements(setup, r);
    const daily = dailyChallenge();
    // vale também na revanche, mas só o desafio de hoje (partida começada antes da meia-noite não conta duas vezes)
    if (setup.title === 'Desafio do dia' && setup.players[1].athlete.id === daily.opp.id && !r.quit && r.winner === 0) {
      const wins = winDaily(daily.key);
      ids.push('daily');
      if (wins >= 5) ids.push('daily5');
    }
    this.toastAchievements(unlock(ids));
    if (r.lesson && !r.quit) {
      this.render(`
        <h2>Tutorial concluído</h2>
        <p>Você já sabe devolver, acertar o tempo, responder ao corte e mirar.<br>Dica: o anel em volta da bola mostra o momento de bater.</p>
        <div class="row"><button class="primary" data-career>Começar a carreira</button><button data-menu>Menu</button></div>`, 'center');
      this.on('[data-career]', () => { this.reset(() => this.menu()); this.push(() => this.careerHome()); });
      this.on('[data-menu]', () => this.reset(() => this.menu()));
      return;
    }
    if (setup.mode === 'carreira' && this.career) {
      // abandonar conta como derrota (W.O.): não dá para repetir uma partida perdida
      return this.careerAfterMatch(r.quit ? { ...r, winner: 1 } : r, !!r.quit);
    }
    if (r.quit) { this.reset(() => this.menu()); return; }
    if (setup.mode === 'treino' && r.training) {
      const t = r.training;
      this.render(`
        <h2>Fim do treino</h2>
        <div class="big-num">${t.score}<small>pontos</small></div>
        <p>${t.hits} rebatidas · recorde ${Math.max(t.best, t.score)}</p>
        <div class="row"><button class="primary" data-again>Treinar de novo</button><button data-menu>Menu</button></div>`, 'center');
      this.on('[data-again]', () => this.startTraining());
      this.on('[data-menu]', () => this.reset(() => this.menu()));
      return;
    }
    const [p0, p1] = setup.players;
    const st = r.stats;
    const rows: [string, (i: 0 | 1) => string][] = [
      ['Pontos', (i) => String(st[i].points)], ['Pontos vencedores', (i) => String(st[i].winners)], ['Erros', (i) => String(st[i].errors)],
      ['Aces', (i) => String(st[i].aces)], ['Golpe mais rápido', (i) => `${Math.round(st[i].topSpeed)} km/h`],
    ];
    const winner = setup.players[r.winner].athlete;
    this.render(`
      <h2>${esc(winner.name)} vence</h2>
      <p class="score-line">${r.history.map((h) => `<span>${h[0]}–${h[1]}</span>`).join('')}</p>
      <table class="stats"><thead><tr><th>${esc(p0.athlete.name)}</th><th></th><th>${esc(p1.athlete.name)}</th></tr></thead>
      <tbody>${rows.map(([l, f]) => `<tr><td>${f(0)}</td><th>${l}</th><td>${f(1)}</td></tr>`).join('')}
      <tr><td colspan="3" class="small">Rali mais longo: ${r.longestRally} golpes</td></tr></tbody></table>
      <div class="row"><button class="primary" data-again>Revanche</button><button data-menu>Menu</button></div>`, 'center');
    this.on('[data-again]', () => this.play(setup));
    this.on('[data-menu]', () => this.reset(() => this.menu()));
  }

  // ----------------------------------------------------------------- pausa
  pause(onResume: () => void, onQuit: () => void, onRestart: (() => void) | null, quitLabel = 'Sair da partida') {
    this.render(`
      <h2>Pausa</h2>
      <div class="menu narrow">
        <button class="primary" data-p="resume"><b>Continuar</b></button>
        ${onRestart ? '<button data-p="restart"><b>Reiniciar partida</b></button>' : ''}
        <button data-p="help"><b>Controles</b></button>
        ${canFullscreen() ? `<button data-p="fs"><b>${isFullscreen() ? 'Sair da tela cheia' : 'Tela cheia'}</b></button>` : ''}
        <button data-p="quit"><b>${esc(quitLabel)}</b></button>
      </div>`, 'center');
    this.on('[data-p]', (el) => {
      const p = el.dataset.p;
      if (p === 'resume') { this.hide(); onResume(); }
      if (p === 'restart') { this.hide(); onRestart?.(); }
      if (p === 'quit') {
        if (quitLabel !== 'Sair da partida') {
          // carreira: confirma antes de entregar a partida
          this.render(`<h2>Abandonar?</h2><p>Na carreira, sair conta como derrota por W.O. e você sai do torneio.</p>
            <div class="row"><button class="primary" data-k>Voltar ao jogo</button><button data-q>Abandonar</button></div>`, 'center');
          this.on('[data-k]', () => this.pause(onResume, onQuit, onRestart, quitLabel));
          this.on('[data-q]', () => { this.hide(); onQuit(); });
          return;
        }
        this.hide(); onQuit();
      }
      if (p === 'fs') void toggleFullscreen().then(() => setTimeout(() => this.pause(onResume, onQuit, onRestart, quitLabel), 150));
      if (p === 'help') { this.stack = [() => this.pause(onResume, onQuit, onRestart, quitLabel)]; this.push(() => this.help()); }
    });
  }

  // ----------------------------------------------------------------- carreira
  careerHome(tab: 'torneios' | 'ranking' | 'evolucao' | 'loja' | 'historico' = 'torneios'): void {
    const c = loadCareer();
    if (!c) return this.careerCreate();
    this.career = c;
    if (c.run) return this.careerBracket();
    const mine = me(c);
    const r = rankOf(c);
    let body = '';
    if (tab === 'torneios') {
      body = `<div class="tlist">${TOURNAMENTS.map((t, i) => {
        const rankOk = eligible(c, t);
        const left = playsLeft(c, t);
        const ok = canEnter(c, t);
        const next = i === c.event;
        return `<div class="tour ${ok ? '' : 'locked'} ${next ? 'next' : ''}">
          <div><b>${esc(t.name)}</b><span>${esc(ARENAS.find((a) => a.id === t.arena)!.name)} · chave de ${t.size} · melhor de ${t.bestOf}</span>
          <span>${!rankOk ? `Exige ranking nº ${t.rankMin} ou melhor` : left ? `Campeão: ${t.points[4]} pts · ${t.xp[4]} XP · $ ${t.prize[4].toLocaleString('pt-BR')} · ${left} de ${MAX_PLAYS} inscrições na temporada` : 'Já disputado ' + MAX_PLAYS + 'x nesta temporada'}</span></div>
          <button class="${ok ? 'primary' : ''}" data-t="${t.id}" ${ok ? '' : 'disabled'}>${ok ? 'Inscrever' : rankOk ? 'Esgotado' : 'Bloqueado'}</button></div>`;
      }).join('')}</div>`;
    } else if (tab === 'ranking') {
      body = `<ol class="rank">${c.ranking.map((e, i) => `<li class="${e.id === PLAYER_ID ? 'me' : ''}"><span class="n">${i + 1}</span><span class="nm">${esc(e.athlete.name)}</span><span class="ct">${e.athlete.country}</span><span class="ov">${overall(e.athlete.attrs)}</span><span class="pt">${e.points}</span></li>`).join('')}</ol>`;
    } else if (tab === 'evolucao') {
      const a = mine.athlete.attrs;
      body = `<p>Você tem <b>${c.xp} XP</b>. Cada torneio rende XP conforme a fase alcançada.</p>
        <div class="evo">${(Object.keys(ATTR_LABEL) as (keyof Attrs)[]).map((k) => `<div class="bar"><span>${ATTR_LABEL[k]}</span><i><b style="width:${a[k]}%"></b></i><em>${a[k]}</em>
        <button data-up="${k}" ${c.xp < upgradeCost(a[k]) || a[k] >= 99 ? 'disabled' : ''}>+1 (${upgradeCost(a[k])} XP)</button></div>`).join('')}</div>
        <p class="small">Força: velocidade da bola · Efeito: spin · Controle: precisão · Velocidade: deslocamento e alcance · Reflexo: janela de timing.</p>`;
    } else if (tab === 'loja') {
      body = `<p>Você tem <b>$ ${c.money.toLocaleString('pt-BR')}</b>. Equipamento soma <b>+${GEAR_STEP}</b> por nível no atributo durante as partidas.</p>
        <div class="tlist">${GEAR.map((g) => {
          const lv = c.gear[g.id] ?? 0;
          const max = lv >= g.costs.length;
          const cost = max ? 0 : g.costs[lv];
          return `<div class="tour ${max ? 'locked' : ''}"><div><b>${esc(g.name)} ${'★'.repeat(lv)}${'☆'.repeat(g.costs.length - lv)}</b>
            <span>${esc(g.desc)} · ${ATTR_LABEL[g.attr]} +${lv * GEAR_STEP}${max ? ' (máximo)' : ` → +${(lv + 1) * GEAR_STEP}`}</span></div>
            <button class="${!max && c.money >= cost ? 'primary' : ''}" data-buy="${g.id}" ${max || c.money < cost ? 'disabled' : ''}>${max ? 'Completo' : `$ ${cost.toLocaleString('pt-BR')}`}</button></div>`;
        }).join('')}</div>`;
    } else {
      const st = c.stats;
      const pct = st.matches ? Math.round((c.wins / st.matches) * 100) : 0;
      body = `<div class="kpis stats"><div><b>${st.matches}</b><span>partidas</span></div><div><b>${pct}%</b><span>aproveitamento</span></div>
        <div><b>${st.gamesWon}-${st.gamesLost}</b><span>games</span></div><div><b>${st.bestStreak}</b><span>maior sequência</span></div>
        <div><b>nº ${st.bestRank}</b><span>melhor ranking</span></div><div><b>${st.finals}</b><span>finais</span></div><div><b>$ ${st.spent.toLocaleString('pt-BR')}</b><span>gasto em equipamento</span></div></div>` + (c.log.length ? `<ul class="log">${c.log.map((l) => `<li><b>T${l.season} · ${esc(l.name)}</b><span>${esc(l.result)} · +${l.points} pts</span></li>`).join('')}</ul>` : '<p>Nenhum torneio disputado ainda.</p>');
    }
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Menu</button><h2>Carreira</h2></header>
      <div class="career-head">${avatar(mine.athlete, 64)}
        <div><h3>${esc(mine.athlete.name)}</h3><span>${mine.athlete.country} · ${STYLE_LABEL[mine.athlete.style]} · geral ${overall(mine.athlete.attrs)}</span></div>
        <div class="kpis"><div><b>nº ${r}</b><span>ranking</span></div><div><b>${mine.points}</b><span>pontos</span></div><div><b>$ ${c.money.toLocaleString('pt-BR')}</b><span>prêmios</span></div><div><b>${c.titles.length}</b><span>títulos</span></div><div><b>${c.wins}-${c.losses}</b><span>vitórias</span></div></div>
      </div>
      <nav class="tabs">${(['torneios', 'ranking', 'evolucao', 'loja', 'historico'] as const).map((k) => `<button class="${k === tab ? 'on' : ''}" data-tab="${k}">${{ torneios: 'Torneios', ranking: 'Ranking', evolucao: `Evolução${c.xp ? ` (${c.xp})` : ''}`, loja: 'Loja', historico: 'Histórico' }[k]}</button>`).join('')}</nav>
      <div class="tabbody">${body}</div>
      <p class="small">Temporada ${c.season} · dificuldade ${esc(DIFFICULTIES.find((d) => d.id === c.difficulty)?.name ?? '')} · <button class="link" data-del>Apagar carreira</button></p>`, 'wide');
    this.on('[data-back]', () => this.back());
    this.on('[data-tab]', (el) => this.careerHome(el.dataset.tab as 'torneios'));
    this.on('[data-up]', (el) => { upgrade(c, el.dataset.up as keyof Attrs); this.careerHome('evolucao'); });
    this.on('[data-buy]', (el) => { if (buyGear(c, el.dataset.buy as 'tenis')) Audio.play('ui_ok', { vol: 0.5 }); this.careerHome('loja'); });
    this.on('[data-t]', (el) => {
      const t = TOURNAMENTS.find((x) => x.id === el.dataset.t)!;
      import('../game/career').then((m) => { m.startTournament(c, t); this.careerBracket(); });
    });
    this.on('[data-del]', () => {
      this.render(`<h2>Apagar carreira?</h2><p>Seu atleta, ranking e títulos serão perdidos.</p>
        <div class="row"><button data-no class="primary">Manter</button><button data-yes>Apagar</button></div>`, 'center');
      this.on('[data-no]', () => this.careerHome());
      this.on('[data-yes]', () => { deleteCareer(); this.career = null; this.careerCreate(); });
    });
  }

  private draft = {
    name: '', country: 'BRA', style: 'equilibrado' as Style, shirt: SHIRT_COLORS[0], skin: SKIN_COLORS[2], hair: HAIR_COLORS[1],
    hairStyle: 'curto' as Athlete['look']['hairStyle'], difficulty: '', extra: { forca: 0, efeito: 0, controle: 0, velocidade: 0, reflexo: 0 } as Attrs,
  };
  careerCreate() {
    const d = this.draft;
    const base: Record<Style, Attrs> = {
      atacante: { forca: 52, efeito: 48, controle: 42, velocidade: 48, reflexo: 46 },
      equilibrado: { forca: 47, efeito: 47, controle: 47, velocidade: 47, reflexo: 47 },
      defensor: { forca: 40, efeito: 52, controle: 52, velocidade: 48, reflexo: 44 },
    };
    const POINTS = 12;
    const diff = d.difficulty || this.app.opts.difficulty;
    const used = Object.values(d.extra).reduce((a, b) => a + b, 0);
    const attrs = Object.fromEntries((Object.keys(base[d.style]) as (keyof Attrs)[]).map((k) => [k, base[d.style][k] + d.extra[k]])) as unknown as Attrs;
    const preview: Athlete = { ...DEFAULT_ME, name: d.name || 'Seu nome', look: { skin: d.skin, hair: d.hair, hairStyle: d.hairStyle, shirt: d.shirt, shorts: 0x111111, trim: 0xffffff } };
    const sw = (list: number[], key: 'shirt' | 'skin' | 'hair') => list.map((c) => `<button class="sw ${d[key] === c ? 'on' : ''}" style="background:${hex(c)}" data-${key}="${c}" aria-label="cor"></button>`).join('');
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Novo atleta</h2></header>
      <div class="create">
        <section>
          <label>Nome<input id="nm" maxlength="18" value="${esc(d.name)}" placeholder="Seu nome" data-focus></label>
          <label>País<select id="ct">${COUNTRIES.map((c) => `<option ${c === d.country ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <h3>Estilo</h3>
          <div class="seg">${(['atacante', 'equilibrado', 'defensor'] as Style[]).map((s) => `<button class="${s === d.style ? 'on' : ''}" data-style="${s}">${STYLE_LABEL[s]}</button>`).join('')}</div>
          <h3>Visual</h3>
          <div class="swatches"><span>Camisa</span>${sw(SHIRT_COLORS, 'shirt')}</div>
          <div class="swatches"><span>Pele</span>${sw(SKIN_COLORS, 'skin')}</div>
          <div class="swatches"><span>Cabelo</span>${sw(HAIR_COLORS, 'hair')}</div>
          <div class="seg">${(['curto', 'longo', 'coque', 'raspado'] as const).map((h) => `<button class="${h === d.hairStyle ? 'on' : ''}" data-hs="${h}">${h[0].toUpperCase() + h.slice(1)}</button>`).join('')}</div>
        </section>
        <section class="detail">
          <div class="who">${avatar(preview, 84)}<div><h3>${esc(preview.name)}</h3><p>${d.country} · ${STYLE_LABEL[d.style]}</p></div></div>
          <h3>Atributos <small>${POINTS - used} pontos para distribuir</small></h3>
          ${(Object.keys(ATTR_LABEL) as (keyof Attrs)[]).map((k) => `<div class="bar"><span>${ATTR_LABEL[k]}</span><i><b style="width:${attrs[k]}%"></b></i><em>${attrs[k]}</em>
            <button class="mini" data-minus="${k}" ${d.extra[k] <= 0 ? 'disabled' : ''}>−</button><button class="mini" data-plus="${k}" ${used >= POINTS ? 'disabled' : ''}>+</button></div>`).join('')}
          <h3>Dificuldade da carreira</h3>
          <div class="seg">${DIFFICULTIES.map((x) => `<button class="${x.id === diff ? 'on' : ''}" data-cdiff="${x.id}">${x.name}</button>`).join('')}</div>
          <p class="small">Fica fixa durante toda a carreira.</p>
          <p class="small">Você começa como nº 64 do mundo. Vença torneios para subir e liberar os maiores eventos.</p>
          <button class="primary big" data-create>Começar carreira</button>
        </section>
      </div>`, 'wide');
    const nm = this.root.querySelector<HTMLInputElement>('#nm')!;
    nm.addEventListener('input', () => { d.name = nm.value; });
    this.root.querySelector<HTMLSelectElement>('#ct')!.addEventListener('change', (e) => { d.country = (e.target as HTMLSelectElement).value; });
    this.on('[data-back]', () => this.back());
    this.on('[data-style]', (el) => { d.style = el.dataset.style as Style; this.careerCreate(); });
    this.on('[data-shirt]', (el) => { d.shirt = Number(el.dataset.shirt); this.careerCreate(); });
    this.on('[data-skin]', (el) => { d.skin = Number(el.dataset.skin); this.careerCreate(); });
    this.on('[data-hair]', (el) => { d.hair = Number(el.dataset.hair); this.careerCreate(); });
    this.on('[data-cdiff]', (el) => { d.difficulty = el.dataset.cdiff!; this.careerCreate(); });
    this.on('[data-hs]', (el) => { d.hairStyle = el.dataset.hs as Athlete['look']['hairStyle']; this.careerCreate(); });
    this.on('[data-plus]', (el) => { const k = el.dataset.plus as keyof Attrs; if (used < POINTS) d.extra[k]++; this.careerCreate(); });
    this.on('[data-minus]', (el) => { const k = el.dataset.minus as keyof Attrs; if (d.extra[k] > 0) d.extra[k]--; this.careerCreate(); });
    this.on('[data-create]', () => {
      const name = (d.name || '').trim() || 'Novato';
      const player: Athlete = { id: PLAYER_ID, name, nick: '', country: d.country, style: d.style, attrs, look: preview.look, bio: '' };
      this.career = newCareer(player, diff);
      this.stack = [() => this.menu(), () => this.careerHome()];
      this.careerHome();
    });
  }

  careerBracket(note = ''): void {
    const c = this.career ?? loadCareer();
    if (!c || !c.run) return this.careerHome();
    this.career = c;
    const run = c.run;
    const t = TOURNAMENTS.find((x) => x.id === run.id)!;
    const name = (id: string) => esc(entry(c, id).athlete.name);
    const rounds = Math.log2(t.size);
    let cols = '';
    for (let r = 0; r < rounds; r++) {
      const ms = run.rounds[r];
      cols += `<div class="col"><h4>${roundName(t.size, r)}</h4>${ms ? ms.map((m) => `
        <div class="m ${m.a === PLAYER_ID || m.b === PLAYER_ID ? 'mine' : ''}">
          <div class="${m.winner === m.a ? 'w' : m.winner ? 'l' : ''}"><span>${name(m.a)}</span><em>${m.score ? m.score.split('-')[0] : ''}</em></div>
          <div class="${m.winner === m.b ? 'w' : m.winner ? 'l' : ''}"><span>${name(m.b)}</span><em>${m.score ? m.score.split('-')[1] : ''}</em></div>
        </div>`).join('') : ''}</div>`;
    }
    const cur = currentMatch(c);
    const opp = cur ? entry(c, opponentId(cur)).athlete : null;
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Menu</button><h2>${esc(t.name)}</h2><span class="small">${esc(ARENAS.find((a) => a.id === t.arena)!.name)} · melhor de ${t.bestOf}</span></header>
      ${note ? `<p class="note">${esc(note)}</p>` : ''}
      <div class="bracket">${cols}</div>
      ${opp ? `<div class="next-opp">${avatar(opp, 56)}<div><b>${roundName(t.size, run.round)}: ${esc(opp.name)}</b><span>${opp.country} · ${STYLE_LABEL[opp.style]} · geral ${overall(opp.attrs)} · nº ${rankOf(c, opponentId(cur!))}</span></div><button class="primary big" data-play>Jogar</button></div>`
        : `<div class="row"><button class="primary big" data-close>${run.finished || !run.alive ? 'Encerrar torneio' : 'Continuar'}</button></div>`}`, 'wide');
    this.on('[data-back]', () => this.reset(() => this.menu()));
    this.on('[data-play]', () => {
      const diff = { ...(DIFFICULTIES.find((d) => d.id === c.difficulty) ?? DIFFICULTIES[1]), attrBonus: 0 };
      const setup: MatchSetup = {
        mode: 'carreira', bestOf: t.bestOf, arena: ARENAS.find((a) => a.id === t.arena)!, title: `${t.name} · ${roundName(t.size, run.round)}`,
        players: [{ athlete: withGear(c), human: true, diff }, { athlete: opp!, human: false, diff }],
      };
      this.lastSetup = setup;
      this.hide();
      this.app.startMatch(setup, (r) => this.result(setup, r));
    });
    this.on('[data-close]', () => {
      const pay = closeTournament(c);
      this.render(`
        <h2>${pay.champion ? 'Campeão!' : esc(pay.stage)}</h2>
        <p>${esc(t.name)}</p>
        <div class="kpis big"><div><b>+${pay.points}</b><span>pontos</span></div><div><b>+${pay.xp}</b><span>XP</span></div><div><b>$ ${pay.prize.toLocaleString('pt-BR')}</b><span>prêmio</span></div><div><b>nº ${rankOf(c)}</b><span>ranking</span></div></div>
        <div class="row"><button class="primary" data-ok>Continuar</button></div>`, 'center');
      if (pay.champion) Audio.play('jingle_win', { vol: 0.6 });
      const rk = rankOf(c);
      this.toastAchievements(unlock([...(pay.champion ? ['title'] : []), ...(rk <= 10 ? ['top10'] : []), ...(rk === 1 ? ['world'] : [])]));
      this.on('[data-ok]', () => { this.stack = [() => this.menu(), () => this.careerHome()]; this.careerHome(); });
    });
  }

  private careerAfterMatch(r: MatchResult, walkover = false) {
    const c = this.career!;
    import('../game/career').then((m) => {
      m.reportMatch(c, r.winner === 0, r.games);
      this.stack = [() => this.menu(), () => this.careerHome()];
      this.careerBracket(walkover ? 'Você abandonou a partida: derrota por W.O.' : r.winner === 0 ? `Vitória por ${r.games[0]} a ${r.games[1]}!` : `Derrota por ${r.games[0]} a ${r.games[1]}.`);
    });
  }

  // ----------------------------------------------------------------- opções, ajuda e créditos
  options() {
    const o = this.app.opts;
    const slider = (k: 'music' | 'sfx' | 'crowd' | 'voice', label: string) => `<label class="sl">${label}<input type="range" min="0" max="1" step="0.05" value="${o[k]}" data-vol="${k}"></label>`;
    const seg = (key: string, cur: string | number | boolean, items: [string | number | boolean, string][]) => `<div class="seg">${items.map(([v, l]) => `<button class="${v === cur ? 'on' : ''}" data-opt="${key}" data-v="${String(v)}">${l}</button>`).join('')}</div>`;
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Opções</h2></header>
      <div class="opts">
        <section><h3>Som</h3>${slider('music', 'Música')}${slider('sfx', 'Efeitos')}${slider('crowd', 'Torcida')}${slider('voice', 'Locução')}</section>
        <section>
          <h3>Ritmo do jogo</h3>${seg('speed', o.speed, [[0.55, 'Lento'], [0.72, 'Normal'], [0.86, 'Rápido'], [1, 'Real']])}
          <h3>Dificuldade padrão</h3>${seg('difficulty', o.difficulty, DIFFICULTIES.map((d) => [d.id, d.name]))}
          <h3>Câmera</h3>${seg('camera', o.camera, [['atras', 'Atrás'], ['alta', 'Alta'], ['dinamica', 'Dinâmica']])}
          <h3>Gráficos</h3>${seg('quality', o.quality, [['alta', 'Alta'], ['baixa', 'Leve']])}
          <h3>Movimento</h3>${seg('movement', o.movement, [['auto', 'Automático (só mira)'], ['manual', 'Manual']])}
          <h3>Ajudas</h3>${seg('assist', o.assist, [[true, 'Mira e timing'], [false, 'Sem marcadores']])}
          ${seg('autoBlock', o.autoBlock, [[false, 'Você faz todo golpe'], [true, 'Bloqueio automático']])}
          ${seg('replays', o.replays, [[true, 'Replays ligados'], [false, 'Sem replays']])}
          ${seg('shake', o.shake, [[true, 'Tremor e pausa no impacto'], [false, 'Sem efeitos de movimento']])}
          ${isTouch && isMobile ? '' : `<h3>Teclado</h3><div class="seg"><button data-keys>Trocar teclas (${KEY_ACTIONS.slice(0, 4).map((a) => keyLabel(o.keys[a.id])).join(' ')})</button></div>`}
          <h3>Texto</h3>${seg('textSize', o.textSize, [['normal', 'Normal'], ['grande', 'Grande']])}
          ${canFullscreen() ? `<h3>Tela</h3><div class="seg"><button data-fs>${isFullscreen() ? 'Sair da tela cheia' : 'Tela cheia'}</button></div>` : ''}
        </section>
      </div>`, 'wide');
    this.on('[data-back]', () => this.back());
    this.root.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((inp) => inp.addEventListener('input', () => {
      const k = inp.dataset.vol as 'music';
      o[k] = Number(inp.value); saveOptions(o); this.app.applyOptions();
    }));
    this.on('[data-opt]', (el) => {
      const k = el.dataset.opt as keyof Options, raw = el.dataset.v!;
      const v = raw === 'true' ? true : raw === 'false' ? false : isNaN(Number(raw)) ? raw : Number(raw);
      (o as unknown as Record<string, unknown>)[k] = v;
      saveOptions(o); this.app.applyOptions(); this.options();
    });
    this.on('[data-fs]', () => void toggleFullscreen().then(() => setTimeout(() => this.options(), 150)));
    this.on('[data-keys]', () => this.push(() => this.controls()));
  }

  /** Troca de teclas do jogo solo: clique na ação e aperte a tecla nova. Esc cancela. */
  controls(msg = '') {
    const o = this.app.opts;
    const changed = KEY_ACTIONS.some((a) => o.keys[a.id] !== DEFAULT_KEYS[a.id]);
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Teclas</h2></header>
      <p class="small">Clique numa ação e aperte a tecla nova. Se a tecla já era de outra ação, as duas trocam. Esc cancela.</p>
      <table class="keys remap"><tbody>
        ${KEY_ACTIONS.map((a) => `<tr><th>${a.label}</th><td><button class="mini" data-act="${a.id}">${keyLabel(o.keys[a.id])}</button>${a.id === 'topspin' && !Object.values(o.keys).includes('Space') ? ' <small>+ Espaço</small>' : ''}</td></tr>`).join('')}
      </tbody></table>
      <p class="small" data-msg aria-live="polite">${msg}</p>
      <div class="row"><button ${changed ? '' : 'disabled'} data-reset>Restaurar padrão</button><button class="primary" data-back>Pronto</button></div>
      <p class="small"><small>Valem no jogo solo. As setas continuam mirando enquanto não forem usadas em outra ação. No modo 2 jogadores as teclas são fixas (aparecem na tela 2 jogadores).</small></p>`);
    this.on('[data-back]', () => this.back());
    this.on('[data-reset]', () => { o.keys = { ...DEFAULT_KEYS }; saveOptions(o); this.app.applyOptions(); this.controls('Teclas padrão restauradas.'); });
    this.on('[data-act]', (btn) => {
      const action = btn.dataset.act as KeyAction;
      const label = KEY_ACTIONS.find((a) => a.id === action)!.label;
      this.root.querySelectorAll('[data-act]').forEach((b) => b.classList.remove('wait'));
      btn.classList.add('wait'); btn.textContent = 'Aperte…';
      const onKey = (e: KeyboardEvent) => {
        removeEventListener('keydown', onKey, true);
        if (!btn.isConnected || !btn.classList.contains('wait')) return; // saiu da tela ou escolheu outra ação
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.code === 'Escape') { this.controls(); return; }
        if (RESERVED_KEYS.includes(e.code) || !e.code) { this.controls(`${keyLabel(e.code) || 'Essa tecla'} é reservada (pausa, menus ou sistema). Escolha outra.`); return; }
        const before = o.keys;
        const swapped = KEY_ACTIONS.find((a) => a.id !== action && before[a.id] === e.code);
        o.keys = assignKey(before, action, e.code);
        saveOptions(o); this.app.applyOptions();
        this.controls(`${label}: ${keyLabel(e.code)}.` + (swapped ? ` ${swapped.label} ficou com ${keyLabel(o.keys[swapped.id])}.` : ''));
        this.root.querySelector<HTMLElement>(`[data-act="${action}"]`)?.focus();
      };
      addEventListener('keydown', onKey, true);
    });
  }

  help() {
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Como jogar</h2></header>
      <div class="help">
        <section>
          <h3>Controles</h3>
          <table class="keys"><tbody>
            <tr><th>Movimento</th><td><b>Automático</b> (padrão): o atleta corre sozinho até a bola. No modo <b>Manual</b> (Opções) você move com mouse, ${['up','left','down','right'].map((a) => soloKeyLabel(a as KeyAction)).join(' ')} / setas, analógico ou toque. As teclas podem ser trocadas em Opções.</td></tr>
            <tr><th>Topspin</th><td>Clique esquerdo · ${soloKeyLabel('topspin')} · Espaço · botão A</td></tr>
            <tr><th>Corte (backspin)</th><td>Clique direito · ${soloKeyLabel('corte')} · botão B</td></tr>
            <tr><th>Smash</th><td>Roda do mouse para cima · ${soloKeyLabel('smash')} · botão X/Y</td></tr>
            <tr><th>Flick</th><td>Roda do mouse para baixo · ${soloKeyLabel('flick')} · botão LB/RB</td></tr>
            <tr><th>Mirar</th><td>Direção segurada no contato (↑ fundo, ↓ curta, ← →). Com mouse: aponte para onde quer jogar. O alvo azul na mesa mostra a mira.</td></tr>
            <tr><th>Saque</th><td>Golpe escolhe o tipo e lança a bola · aperte de novo na faixa amarela</td></tr>
            <tr><th>Pausa</th><td>Esc · P · botão Start</td></tr>
          </tbody></table>
          <h3>No celular</h3>
          <table class="keys"><tbody>
            <tr><th>Mirar</th><td>Analógico à esquerda (no modo Manual, também move)</td></tr>
            <tr><th>Golpes</th><td>Botões à direita: TOP, CORTE, SMASH e FLICK. Segure para carregar a força e solte no anel</td></tr>
            <tr><th>Saque</th><td>TOP = rápido · CORTE = curto · SMASH = com efeito; toque de novo na faixa amarela</td></tr>
            <tr><th>Tela</th><td>Jogue com o celular na horizontal; o botão II pausa</td></tr>
          </tbody></table>
        </section>
        <section>
          <h3>Golpes</h3>
          <ul class="tips">
            <li><b>Segurar e soltar:</b> aperte o golpe e segure: a barra de força enche (SEGURA → FORTE → MÁXIMA) e o atleta arma o braço. A raquete bate quando você <b>solta</b>.</li>
            <li><b>Timing:</b> solte quando o anel branco que encolhe encaixar no anel do ponto de contato (ele fica dourado). "PERFEITO" dá mais velocidade e precisão. Segurar até a bola chegar = batida atrasada.</li>
            <li><b>Força:</b> um toque rápido é seguro, mas lento (o adversário ataca fácil). A carga máxima é rápida, com mais efeito, e aperta o adversário, mas erra mais em bola difícil ou fora do tempo. Carregue na bola alta e lenta; jogue seguro quando estiver sob pressão.</li>
            <li><b>Pressão:</b> bola rápida, com muito efeito ou que obriga a correr aumenta o erro de quem devolve. Abra o ângulo para forçar o erro.</li>
            <li><b>Topspin</b> é o ataque padrão: rápido e cai com o efeito. Rastro vermelho.</li>
            <li><b>Corte</b> é seguro contra backspin e saque curto. Rastro azul. Cortar uma bola com muito topspin faz ela subir.</li>
            <li><b>Smash</b> só funciona com a bola alta. Bola baixa vai para a rede ou para fora.</li>
            <li><b>Você faz todo golpe:</b> se não soltar o golpe no tempo, a bola passa. Soltar cedo demais fura (a raquete passa antes da bola); segurar demais deixa a bola passar. Quem preferir pode ligar o <b>Bloqueio automático</b> em Opções.</li>
            <li><b>Iniciativa:</b> bola alta, lenta ou que veio no seu corpo é "de graça": ataque com ângulo. Bola mole no meio da mesa, o adversário também ataca.</li>
            <li>Sem mexer na direção, a mira vai para o lado aberto (longe do adversário).</li>
            <li>No modo Manual, bater no limite do alcance aumenta o erro. Posicione-se antes.</li>
          </ul>
          <h3>Qual golpe usar</h3>
          <table class="keys"><tbody>
            <tr><th>Vem topspin ↻</th><td><b>Topspin</b> no tempo devolve com força (o bloqueio automático, se ligado, também). Corte perto da mesa: a bola sobe.</td></tr>
            <tr><th>Vem corte ↺</th><td><b>Corte</b> é seguro. Topspin exige bom timing e efeito, senão vai na rede. Bloqueio e smash erram.</td></tr>
            <tr><th>Bola curta</th><td><b>Flick</b> (o golpe da bola em cima da mesa) ou corte. Topspin fica sem espaço.</td></tr>
            <tr><th>Bola alta</th><td><b>Smash</b>.</td></tr>
            <tr><th>Efeito lateral ⟲</th><td>A bola sai de lado da raquete: timing bom compensa.</td></tr>
          </tbody></table>
          <p class="small">A etiqueta no alto da tela mostra o golpe e o efeito que vêm do adversário. Quando você perde um ponto por erro, a linha embaixo do placar explica o motivo.</p>
          <h3>Regras</h3>
          <ul class="tips">
            <li>Game até 11 com 2 de vantagem. Partidas em melhor de 1, 3, 5 ou 7.</li>
            <li>2 saques para cada; no 10–10, alterna a cada ponto.</li>
            <li>O saque quica primeiro do seu lado. Se tocar a rede e cair certo, é let.</li>
            <li>A bola precisa quicar uma vez do seu lado antes da devolução.</li>
          </ul>
        </section>
      </div>`, 'wide');
    this.on('[data-back]', () => this.back());
  }

  credits() {
    this.render(`
      <header class="bar-top"><button class="ghost" data-back>← Voltar</button><h2>Créditos</h2></header>
      <div class="help"><section>
        <p><b>MESA DE OURO</b> é um jogo original. Atletas, torneios, arenas e patrocinadores são fictícios.</p>
        <p>Física, regras, IA, atletas 3D e arenas feitos para este projeto com Three.js e TypeScript.</p>
        <h3>Áudio</h3>
        <ul class="tips">
          <li>Ping pong sounds — aj-0 (CC0)</li>
          <li>Free Crowd Cheering Sounds — Gregor Quendel (CC-BY 4.0)</li>
          <li>Applause — leezh (CC-BY 3.0)</li>
          <li>Crowd Shouting/Speaking Ambience — starninjas (CC0)</li>
          <li>Swishes Sound Pack — artisticdude (CC0)</li>
          <li>Thwack Sounds — Jordan Irwin (CC0)</li>
          <li>Interface Sounds, UI SFX Set, Music Jingles, Voiceover Pack — Kenney (CC0)</li>
          <li>Announcer Voice Pack (Sports, Female) — Aimee Smith (CC-BY 4.0)</li>
          <li>Camera — themightyglider (CC0)</li>
          <li>Músicas: Beach Sports Theme — trex0n (CC0); Funky Victory Loop — archonic (CC0); Hella Bumps — cynicmusic (CC0)</li>
        </ul>
        <h3>Fontes</h3>
        <p>Anton e Barlow Condensed — SIL Open Font License 1.1.</p>
      </section></div>`, 'wide');
    this.on('[data-back]', () => this.back());
  }

  /** Sai de qualquer tela de jogo para o menu principal. */
  toMenu() { this.reset(() => this.menu()); }
  replay() { if (this.lastSetup) this.play(this.lastSetup); }
}
