// Plataforma: detecção de PC/celular, tela cheia, orientação, vibração, instalação como app (PWA) e modo offline.

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Nav = Navigator & { standalone?: boolean };

const mq = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;

export const isTouch = mq('(pointer: coarse)') || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && !mq('(pointer: fine)'));
export const isIOS = typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
/** Celular ou tablet: toque como entrada principal e tela pequena ou média. */
export const isMobile = isTouch && typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 900;
export const isStandalone = () => mq('(display-mode: standalone)') || mq('(display-mode: fullscreen)') || (navigator as Nav).standalone === true;

// ---------------------------------------------------------------- tela cheia e orientação
const doc = (typeof document !== 'undefined' ? document : {}) as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

export const canFullscreen = () => !!(document.documentElement.requestFullscreen || (document.documentElement as FsEl).webkitRequestFullscreen);
export const isFullscreen = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);

export async function enterFullscreen() {
  if (isFullscreen()) return;
  const el = document.documentElement as FsEl;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else el.webkitRequestFullscreen?.();
  } catch { /* o navegador recusou: segue sem tela cheia */ }
}
export async function exitFullscreen() {
  try {
    if (doc.exitFullscreen) await doc.exitFullscreen();
    else doc.webkitExitFullscreen?.();
  } catch { /* ok */ }
}
export function toggleFullscreen() { return isFullscreen() ? exitFullscreen() : enterFullscreen(); }

/** No celular: tela cheia e trava na horizontal (onde o navegador permite; no iPhone o jogador gira). */
export async function enterGameMode() {
  if (!isMobile) return;
  if (!isStandalone()) await enterFullscreen();
  const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
  try { await o.lock?.('landscape'); } catch { /* não suportado */ }
}

export const isPortrait = () => innerHeight > innerWidth * 1.05;

// ---------------------------------------------------------------- vibração
export function vibrate(ms: number | number[]) {
  if (!isTouch) return;
  try { navigator.vibrate?.(ms); } catch { /* ok */ }
}

// ---------------------------------------------------------------- instalação (PWA)
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; listeners.forEach((f) => f()); });
addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });

/** 'prompt': o navegador oferece instalar; 'ios': instrução manual (Compartilhar → Tela de Início); null: já instalado ou sem suporte. */
export function installMode(): 'prompt' | 'ios' | null {
  if (isStandalone()) return null;
  if (deferred) return 'prompt';
  if (isIOS) return 'ios';
  return null;
}
export function onInstallChange(f: () => void) { listeners.add(f); return () => listeners.delete(f); }
export async function install(): Promise<boolean> {
  const d = deferred;
  if (!d) return false;
  deferred = null;
  await d.prompt();
  const r = await d.userChoice.catch(() => ({ outcome: 'dismissed' }));
  listeners.forEach((f) => f());
  return r.outcome === 'accepted';
}

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD || location.protocol === 'file:') return;
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* sem offline */ }); });
}

/** Evita zoom por gesto, menu de contexto e seleção de texto que atrapalham o jogo no celular. */
export function hardenTouch() {
  document.documentElement.classList.toggle('is-touch', isTouch);
  document.documentElement.classList.toggle('is-mobile', isMobile);
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false } as AddEventListenerOptions);
  document.addEventListener('contextmenu', (e) => { if (isTouch) e.preventDefault(); });
}
