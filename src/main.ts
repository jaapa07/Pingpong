// Ponto de entrada: renderizador, loop principal, menu com arena de fundo, pausa e partidas.
import * as THREE from 'three';
import './ui/style.css';
import { Audio } from './core/audio';
import { Input, setSoloKeys } from './core/input';
import { loadOptions } from './core/save';
import { enterGameMode, hardenTouch, isMobile, isPortrait, isTouch, registerServiceWorker } from './core/platform';
import { ARENAS, type Arena } from './data/content';
import { Match, type MatchResult, type MatchSetup } from './game/match';
import { CameraRig } from './render/camera';
import { Fx } from './render/fx';
import { Screens } from './ui/screens';
import { buildVenue, type Venue } from './world/venue';

const app = document.getElementById('app')!;
hardenTouch();
registerServiceWorker();
const opts = loadOptions();

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.append(renderer.domElement);

const scene = new THREE.Scene();
const rig = new CameraRig(innerWidth / innerHeight);
const fx = new Fx();
scene.add(fx.group);
const hudRoot = document.createElement('div');
hudRoot.className = 'hud-root';
app.append(hudRoot);

let pixelRatio = 1;
// no celular a tela já é densa: limita a resolução para manter 60 quadros
const maxRatio = () => Math.min(devicePixelRatio, opts.quality === 'alta' ? (isMobile ? 1.6 : 2) : (isMobile ? 1 : 1.25));
function applyQuality() {
  pixelRatio = maxRatio();
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  resize();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  rig.cam.aspect = innerWidth / innerHeight;
  rig.cam.updateProjectionMatrix();
  checkOrientation();
}
addEventListener('resize', resize);
screen.orientation?.addEventListener?.('change', () => setTimeout(resize, 120));

// celular em pé durante a partida: pausa e pede para girar (ou jogar assim mesmo)
const rotate = document.createElement('div');
rotate.className = 'rotate hidden';
rotate.innerHTML = '<div class="rotate-ico"></div><b>Gire o celular</b><p>O jogo fica melhor na horizontal.</p><button class="ghost" data-portrait>Jogar assim mesmo</button>';
app.append(rotate);
let portraitOk = false;
let pausedByRotate = false;
rotate.querySelector('[data-portrait]')!.addEventListener('click', () => { portraitOk = true; checkOrientation(); });
function checkOrientation() {
  const m = match;
  const show = !!m && isTouch && isPortrait() && !portraitOk;
  rotate.classList.toggle('hidden', !show);
  if (!m) { pausedByRotate = false; return; }
  if (show && !m.paused) { m.paused = true; pausedByRotate = true; }
  else if (!show && pausedByRotate) { pausedByRotate = false; m.paused = false; Input.clearAll(); }
}

function setAtmosphere(a: Arena) {
  scene.background = new THREE.Color(a.fog);
  scene.fog = new THREE.Fog(a.fog, a.stands ? 22 : 14, a.stands ? 48 : 30);
}

// arena de fundo do menu
let menuVenue: Venue | null = null;
function showMenuVenue() {
  if (menuVenue) return;
  const a = ARENAS[2];
  menuVenue = buildVenue(a, opts.quality);
  scene.add(menuVenue.group);
  setAtmosphere(a);
  menuVenue.board.draw({ names: ['Mesa de Ouro', 'Circuito mundial'], points: [0, 0], games: [0, 0], server: 0, title: 'Bem-vindo', flags: ['', ''] });
  rig.mode = 'orbita';
  fx.setBall(0, -5, 0, false);
}
function hideMenuVenue() {
  if (!menuVenue) return;
  scene.remove(menuVenue.group);
  menuVenue.dispose();
  menuVenue = null;
}

let match: Match | null = null;

function applyOptions() {
  Audio.setVolume('music', opts.music);
  Audio.setVolume('sfx', opts.sfx);
  Audio.setVolume('crowd', opts.crowd);
  Audio.setVolume('voice', opts.voice);
  rig.shakeOn = opts.shake;
  setSoloKeys(opts.keys);
  document.body.classList.toggle('big-text', opts.textSize === 'grande');
  if (match && match.state !== 'intro' && match.setup.mode !== 'dois') rig.mode = opts.camera;
  if (maxRatio() !== pixelRatio) applyQuality();
}

function startMatch(setup: MatchSetup, after: (r: MatchResult) => void) {
  Audio.unlock();
  void enterGameMode();
  document.body.classList.add('in-match');
  hideMenuVenue();
  setAtmosphere(setup.arena);
  screens.clearStack();
  const m = new Match({ scene, rig, fx, opts, hudRoot }, setup);
  match = m;
  Input.enabled = true;
  m.onPause = () => openPause();
  checkOrientation();
  m.onEnd = (r) => {
    m.dispose();
    match = null;
    Input.enabled = false;
    document.body.classList.remove('in-match');
    checkOrientation();
    showMenuVenue();
    after(r);
  };
}

// pausa: um único dono (main). Esc/P/Start abre e fecha; na tela de ajuda da pausa, Esc volta para a pausa.
let pauseResume: (() => void) | null = null;
function openPause() {
  const m = match;
  if (!m || pauseResume) return;
  m.paused = true;
  pausedByRotate = false;
  Audio.setRate(1);
  const resume = () => {
    pauseResume = null;
    screens.hide();
    m.paused = false;
    Input.clearAll();
    if (m.state === 'replay') Audio.setRate(0.6);
  };
  pauseResume = resume;
  screens.pause(
    resume,
    () => { pauseResume = null; m.paused = false; m.quit(); },
    m.setup.mode === 'carreira' ? null : () => { pauseResume = null; const s = m.setup; m.onEnd = null; m.dispose(); match = null; startMatch(s, (r) => screens.result(s, r)); },
    m.setup.mode === 'carreira' ? 'Abandonar (derrota por W.O.)' : 'Sair da partida',
  );
}

addEventListener('keydown', (e) => {
  if (!match || (e.code !== 'Escape' && e.code !== 'KeyP')) return;
  if (!match.paused) {
    // Esc no replay pula o replay (tratado na partida); P pausa sempre
    if (match.state === 'replay' && e.code === 'Escape') return;
    openPause();
    e.stopImmediatePropagation();
  } else if (pauseResume && screens.depth <= 1) {
    pauseResume();
    e.stopImmediatePropagation();
  }
});

// controle: Start abre/fecha a pausa; nos menus, direcional/analógico move o foco, A confirma e B volta
const padPrev: boolean[] = [];
let padAxisHeld = 0;
function pollPad(dt: number) {
  const gp = navigator.getGamepads?.()[0];
  if (!gp) return;
  const pressed = (n: number) => { const now = !!gp.buttons[n]?.pressed; const edge = now && !padPrev[n]; padPrev[n] = now; return edge; };
  const start = pressed(9), a = pressed(0), bBtn = pressed(1), up = pressed(12), down = pressed(13), left = pressed(14), right = pressed(15);
  if (start && match) { if (!match.paused) openPause(); else if (pauseResume) pauseResume(); return; }
  if (!screens.visible) return;
  const ay = gp.axes[1] ?? 0, ax = gp.axes[0] ?? 0;
  let step = up || left ? -1 : down || right ? 1 : 0;
  if (!step && Math.abs(ay) + Math.abs(ax) > 0.6) {
    padAxisHeld -= dt;
    if (padAxisHeld <= 0) { step = ay > 0.6 || ax > 0.6 ? 1 : -1; padAxisHeld = 0.22; }
  } else if (Math.abs(ay) + Math.abs(ax) <= 0.6) padAxisHeld = 0;
  if (step) screens.moveFocus(step);
  if (a) (document.activeElement as HTMLElement | null)?.closest('.screens') ? (document.activeElement as HTMLElement).click() : screens.clickPrimary();
  if (bBtn) { if (screens.depth > 1) screens.goBack(); else if (pauseResume) pauseResume(); }
}

const screens = new Screens(app, { opts, startMatch, applyOptions });
Input.attach(renderer.domElement);
Input.enabled = false;
addEventListener('pointerdown', () => Audio.unlock(), { once: false });
addEventListener('keydown', (e) => {
  Audio.unlock();
  if (e.code === 'Enter' && !match) {
    const btn = document.querySelector<HTMLButtonElement>('.screens [data-go]');
    if (btn) { e.preventDefault(); btn.click(); } // sem o preventDefault o mesmo Enter "clica" o botão focado do menu
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && match && !match.paused) openPause(); });

applyQuality();
applyOptions();
showMenuVenue();
screens.title();

// avisos de falha: perda do contexto WebGL (driver/aba em segundo plano) e erros inesperados
function fault(msg: string, action?: [string, () => void]) {
  if (document.querySelector('.fault')) return;
  const el = document.createElement('div');
  el.className = 'fault';
  el.setAttribute('role', 'alert');
  el.innerHTML = `<span></span>${action ? '<button class="primary" data-act></button>' : ''}<button class="ghost" data-x aria-label="Fechar">✕</button>`;
  el.querySelector('span')!.textContent = msg;
  if (action) { const b = el.querySelector<HTMLButtonElement>('[data-act]')!; b.textContent = action[0]; b.onclick = action[1]; }
  el.querySelector<HTMLButtonElement>('[data-x]')!.onclick = () => el.remove();
  document.body.append(el);
}
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();   // permite que o navegador restaure o contexto
  if (match && !match.paused) openPause();
  fault('Os gráficos foram interrompidos pelo navegador.', ['Recarregar', () => location.reload()]);
});
renderer.domElement.addEventListener('webglcontextrestored', () => { document.querySelector('.fault')?.remove(); });
let faults = 0;
const onFault = (err: unknown) => {
  console.error(err);
  if (++faults <= 3) fault('Algo deu errado. Se o jogo travar, recarregue a página.', ['Recarregar', () => location.reload()]);
};
addEventListener('error', (e) => onFault(e.error ?? e.message));
addEventListener('unhandledrejection', (e) => onFault(e.reason));

// FPS: reduz a resolução sozinho se ficar lento e volta a subir quando sobra folga
const TURBO = Number(new URLSearchParams(location.search).get('turbo')) || 1; // só para testes automatizados
let slow = 0, fast = 0, drops = 0;
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (dt > 0.034) slow += dt; else slow = Math.max(0, slow - dt * 0.5);
  if (dt < 0.02 && !document.hidden) fast += dt; else fast = 0;
  if (slow > 3 && pixelRatio > 0.8) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); slow = 0; fast = 0; drops++; }
  else if (fast > 10 * (1 + drops) && pixelRatio < maxRatio()) { pixelRatio = Math.min(maxRatio(), pixelRatio + 0.25); renderer.setPixelRatio(pixelRatio); fast = 0; }
  pollPad(dt);
  if (match) {
    for (let i = 1; i < TURBO; i++) match?.update(dt);
    match?.update(dt);
    match?.tickTraining(dt);
  } else {
    menuVenue?.update(dt);
    rig.update(dt);
    fx.update(dt, false);
  }
  renderer.render(scene, rig.cam);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// para testes automatizados
(window as unknown as { __game: unknown }).__game = { get match() { return match; }, screens, opts, startMatch, renderer, scene };
