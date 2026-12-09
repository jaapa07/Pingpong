// HUD da partida (DOM): placar, chamadas, info do golpe, medidor de saque, dicas e controles de toque.
import { Input } from '../core/input';
import { vibrate } from '../core/platform';
import type { ShotType } from '../game/shots';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export class Hud {
  root = el('div', 'hud hidden');
  private board = el('div', 'sb');
  private rows: HTMLElement[] = [];
  private call = el('div', 'callout');
  private sub = el('div', 'subcall');
  private shot = el('div', 'shotinfo');
  private opp = el('div', 'oppshot');
  private oppTimer = 0;
  private meter = el('div', 'meter hidden', '<div class="meter-fill"></div><div class="meter-ideal"></div><span>SAQUE</span>');
  private hint = el('div', 'hint');
  private chargeEl = el('div', 'charge hidden', '<div class="charge-bar"><div class="charge-fill"></div></div><span></span>');
  private chargeKey = '';
  private stats = el('div', 'rally');
  private lessonEl = el('div', 'lesson hidden');
  private touch = el('div', 'touch hidden');
  private callTimer = 0;
  private shotTimer = 0;
  private pauseBtn = el('button', 'pausebtn', 'II');
  onPause: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    for (let i = 0; i < 2; i++) {
      const r = el('div', 'sb-row', '<span class="sb-serve"></span><span class="sb-flag"></span><span class="sb-name"></span><span class="sb-games"></span><span class="sb-pts"></span>');
      this.rows.push(r);
      this.board.append(r);
    }
    this.pauseBtn.setAttribute('aria-label', 'Pausar');
    this.pauseBtn.addEventListener('click', () => this.onPause?.());
    this.root.append(this.board, this.call, this.sub, this.shot, this.opp, this.meter, this.chargeEl, this.hint, this.stats, this.lessonEl, this.touch, this.pauseBtn);
    parent.append(this.root);
    this.buildTouch();
    addEventListener('pointerdown', this.onAnyPointer);
  }

  private buildTouch() {
    const stick = el('div', 'stick', '<div class="knob"></div>');
    const knob = stick.firstElementChild as HTMLElement;
    let id = -1, cx = 0, cy = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const dx = (e.clientX - cx) / 50, dy = (e.clientY - cy) / 50;
      const m = Math.min(1, Math.hypot(dx, dy)) / (Math.hypot(dx, dy) || 1);
      Input.touch.sx = dx * m; Input.touch.sy = -dy * m;
      knob.style.transform = `translate(${dx * m * 40}px, ${dy * m * 40}px)`;
    };
    stick.addEventListener('pointerdown', (e) => {
      id = e.pointerId; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      Input.touch.active = true; Input.touch.held = true; stick.setPointerCapture(id); move(e);
    });
    stick.addEventListener('pointermove', move);
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; Input.touch.held = false; Input.touch.sx = Input.touch.sy = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    const btns = el('div', 'tbtns');
    const mk = (label: string, shot: ShotType, cls: string) => {
      const b = el('button', 'tbtn ' + cls, label);
      let pid = -1;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); pid = e.pointerId; try { b.setPointerCapture(pid); } catch { /* ponteiro sintético ou já solto */ }
        Input.touch.btn = shot; Input.touch.hold = shot; Input.touch.active = true; b.classList.add('hold'); vibrate(8);
      });
      // segurar carrega a força; soltar é a hora da batida
      const up = (e: PointerEvent) => {
        if (e.pointerId !== pid) return; pid = -1; b.classList.remove('hold');
        if (Input.touch.hold === shot) { Input.touch.hold = null; Input.touch.up = shot; }
      };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
      btns.append(b);
    };
    mk('SMASH', 'smash', 'b-smash'); mk('FLICK', 'flick', 'b-flick'); mk('TOP', 'topspin', 'b-top'); mk('CORTE', 'corte', 'b-corte');
    this.touch.append(stick, btns);
  }

  dispose() {
    removeEventListener('pointerdown', this.onAnyPointer);
    Input.touch.held = false; Input.touch.sx = Input.touch.sy = 0; Input.touch.btn = null; Input.touch.hold = null; Input.touch.up = null;
    this.root.remove();
  }

  showBoard(on: boolean) { this.board.classList.toggle('hidden', !on); }
  show(on: boolean) { this.root.classList.toggle('hidden', !on); }
  showTouch(on: boolean) { this.touch.classList.toggle('hidden', !on); }
  get touchOn() { return !this.touch.classList.contains('hidden'); }
  /** PC com tela de toque: mostra os controles na primeira vez que o jogador toca na tela. */
  autoTouch = false;
  private onAnyPointer = (e: PointerEvent) => { if (this.autoTouch && e.pointerType === 'touch' && !this.touchOn) this.showTouch(true); };

  setPlayers(names: [string, string], flags: [string, string], colors: [number, number]) {
    this.rows.forEach((r, i) => {
      (r.querySelector('.sb-name') as HTMLElement).textContent = names[i];
      (r.querySelector('.sb-flag') as HTMLElement).textContent = flags[i];
      r.style.setProperty('--pc', '#' + colors[i].toString(16).padStart(6, '0'));
    });
  }

  setScore(points: [number, number], games: [number, number], server: 0 | 1 | -1) {
    this.rows.forEach((r, i) => {
      const pe = r.querySelector('.sb-pts') as HTMLElement, v = String(points[i]);
      if (pe.textContent !== v) {
        pe.textContent = v;
        if (v !== '0') { pe.classList.remove('bump'); void pe.offsetWidth; pe.classList.add('bump'); }
      }
      (r.querySelector('.sb-games') as HTMLElement).textContent = String(games[i]);
      r.classList.toggle('serving', server === i);
    });
  }

  callout(text: string, kind: 'big' | 'info' | 'good' | 'bad' = 'big', dur = 1.4, sub = '') {
    this.call.textContent = text;
    this.call.className = 'callout show ' + kind;
    this.sub.textContent = sub;
    this.sub.className = 'subcall' + (sub ? ' show' : '');
    this.callTimer = dur;
  }

  /** Barra de força enquanto o golpe é segurado (null esconde). */
  charge(v: number | null, label = '') {
    if (v === null) { if (this.chargeKey !== 'off') { this.chargeEl.classList.add('hidden'); this.chargeKey = 'off'; } return; }
    const zone = v < 0.34 ? 'c-safe' : v < 0.8 ? 'c-strong' : 'c-max';
    const text = `${label} · ${v < 0.34 ? 'SEGURA' : v < 0.8 ? 'FORTE' : 'MÁXIMA'}`;
    (this.chargeEl.querySelector('.charge-fill') as HTMLElement).style.width = `${Math.round(v * 100)}%`;
    const key = zone + text;
    if (key === this.chargeKey) return;
    this.chargeKey = key;
    this.chargeEl.className = `charge ${zone}`;
    (this.chargeEl.querySelector('span') as HTMLElement).textContent = text;
  }

  shotInfo(label: string, quality: string, speed: number, spinRpm: number, cls: string) {
    this.shot.innerHTML = `<b>${esc(label)}</b><i class="${cls}">${esc(quality)}</i><span>${Math.round(speed)} km/h · ${Math.round(spinRpm)} rpm</span>`;
    this.shot.className = 'shotinfo show';
    this.shotTimer = 1.6;
  }

  /** Golpe que vem do adversário: nome e efeito (com ícone e texto, para quem não distingue as cores do rastro). */
  oppShot(label: string, spin: string, kind: 'top' | 'back' | 'side' | 'flat') {
    const ico = kind === 'top' ? '↻' : kind === 'back' ? '↺' : kind === 'side' ? '⟲' : '•';
    this.opp.innerHTML = `<b>${esc(label)}</b><i class="sp-${kind}">${ico} ${esc(spin)}</i>`;
    this.opp.className = 'oppshot show';
    this.oppTimer = 1.3;
  }

  serveMeter(on: boolean, value = 0, ideal = 0.6) {
    this.meter.classList.toggle('hidden', !on);
    if (!on) return;
    (this.meter.querySelector('.meter-fill') as HTMLElement).style.height = `${Math.max(0, Math.min(1, value)) * 100}%`;
    (this.meter.querySelector('.meter-ideal') as HTMLElement).style.bottom = `${ideal * 100}%`;
  }

  setHint(text: string) { this.hint.textContent = text; this.hint.classList.toggle('show', !!text); }
  setRally(text: string) { this.stats.textContent = text; }
  /** Instrução fixa do tutorial (vazio esconde). */
  private lessonKey = '';
  lesson(title: string, text = '', progress = '') {
    const key = title + text + progress;
    if (key === this.lessonKey) return;
    this.lessonKey = key;
    this.lessonEl.classList.toggle('hidden', !title);
    if (!title) return;
    this.lessonEl.innerHTML = '<b></b><span></span><em></em>';
    this.lessonEl.querySelector('b')!.textContent = title;
    this.lessonEl.querySelector('span')!.textContent = text;
    this.lessonEl.querySelector('em')!.textContent = progress;
  }

  update(dt: number) {
    if (this.callTimer > 0) { this.callTimer -= dt; if (this.callTimer <= 0) { this.call.classList.remove('show'); this.sub.classList.remove('show'); } }
    if (this.shotTimer > 0) { this.shotTimer -= dt; if (this.shotTimer <= 0) this.shot.classList.remove('show'); }
    if (this.oppTimer > 0) { this.oppTimer -= dt; if (this.oppTimer <= 0) this.opp.classList.remove('show'); }
  }
}
