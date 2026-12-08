// Ponto de entrada: renderizador, loop principal, menu com arena de fundo, pausa e partidas.
import * as THREE from 'three';
import './ui/style.css';
import { Audio } from './core/audio';
import { Input } from './core/input';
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
  if (match && match.state !== 'intro' && match.setup.mode !== 'dois') rig.mode = opts.camera;
  if (maxRatio() !== pixelRatio) applyQuality();
}

function startMatch(setup: MatchSetup, after: (r: MatchResult) => void) {
  Audio.unlock();
  void enterGameMode();
  document.body.classList.add('in-match');
  hideMenuVenue();
  setAtmosphere(setup.arena);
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

function openPause() {
  const m = match;
  if (!m) return;
  m.paused = true;
  pausedByRotate = false;
  Audio.setRate(1);
  screens.pause(
    () => { m.paused = false; Input.clearAll(); },
    () => { m.paused = false; m.quit(); },
    m.setup.mode === 'carreira' ? null : () => { const s = m.setup; m.onEnd = null; m.dispose(); match = null; startMatch(s, (r) => screens.result(s, r)); },
  );
}

addEventListener('keydown', (e) => {
  if (!match) return;
  if ((e.code === 'Escape' || e.code === 'KeyP') && !match.paused && match.state !== 'replay') openPause();
});
// botão Start do controle
let startPrev = false;
function pollStart() {
  const gp = navigator.getGamepads?.()[0];
  const now = !!gp?.buttons[9]?.pressed;
  if (now && !startPrev && match && !match.paused) openPause();
  startPrev = now;
}

const screens = new Screens(app, { opts, startMatch, applyOptions });
Input.attach(renderer.domElement);
Input.enabled = false;
addEventListener('pointerdown', () => Audio.unlock(), { once: false });
addEventListener('keydown', (e) => {
  Audio.unlock();
  if (e.code === 'Enter' && !match) {
    const btn = document.querySelector<HTMLButtonElement>('.screens [data-go]');
    btn?.click();
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && match && !match.paused && match.state !== 'replay') openPause(); });

applyQuality();
applyOptions();
showMenuVenue();
screens.title();

// FPS: reduz a resolução sozinho se ficar lento
const TURBO = Number(new URLSearchParams(location.search).get('turbo')) || 1; // só para testes automatizados
let slow = 0;
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (dt > 0.034) slow += dt; else slow = Math.max(0, slow - dt * 0.5);
  if (slow > 3 && pixelRatio > 0.8) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); slow = 0; }
  pollStart();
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
(window as unknown as { __game: unknown }).__game = { get match() { return match; }, screens, opts, startMatch };
