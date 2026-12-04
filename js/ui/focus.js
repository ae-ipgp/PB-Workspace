// Study focus timer (25 minutes focus, 5 minutes break). Survives reloads.
import { html } from '../core/html.js';
import { today } from '../core/dates.js';
import { t } from '../i18n/index.js';
import { readJSON, writeJSON } from '../store.js';
import { supported, permission } from '../services/notify.js';
import { toast } from './toast.js';
import { icon } from './icons.js';

const KEY = 'pb-ws-focus';
const LENGTH = { focus: 25 * 60, break: 5 * 60 };
let state = { open: false, mode: 'focus', left: LENGTH.focus, end: 0, sessions: 0, day: '', ...readJSON(KEY, {}) };
let ticker = null;

const root = () => document.getElementById('focus-root');
const remaining = () => (state.end ? Math.max(0, Math.round((state.end - Date.now()) / 1000)) : state.left);
const clock = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
const persist = () => writeJSON(KEY, state);

export function renderFocus() {
  if (state.day !== today()) Object.assign(state, { day: today(), sessions: 0 });
  if (!state.open) { root().innerHTML = ''; return; }
  root().innerHTML = html`<section class="focus-widget" aria-label="${t('focus.title')}">
    <div class="spread"><strong>${t(state.mode === 'focus' ? 'focus.focus' : 'focus.break')}</strong>
      <button type="button" class="mini-btn" data-action="focus-close" aria-label="${t('common.close')}">${icon('x')}</button></div>
    <div class="focus-time" id="focus-time">${clock(remaining())}</div>
    <p>${t('focus.sessions', { n: state.sessions })}</p>
    <div class="row">
      <button type="button" class="btn primary sm" data-action="focus-toggle">${t(state.end ? 'focus.pause' : 'focus.start')}</button>
      <button type="button" class="btn sm" data-action="focus-reset">${t('focus.reset')}</button></div>
  </section>`.toString();
  clearInterval(ticker);
  if (state.end) ticker = setInterval(tick, 500);
}

function tick() {
  const left = remaining();
  const label = document.getElementById('focus-time');
  if (label) label.textContent = clock(left);
  if (left > 0) return;
  clearInterval(ticker);
  const finished = state.mode;
  if (finished === 'focus') state.sessions++;
  const mode = finished === 'focus' ? 'break' : 'focus';
  Object.assign(state, { mode, left: LENGTH[mode], end: 0, open: true });
  persist();
  renderFocus();
  const message = t(finished === 'focus' ? 'focus.doneFocus' : 'focus.doneBreak');
  toast(message);
  if (supported() && permission() === 'granted' && document.hidden) {
    navigator.serviceWorker?.getRegistration().then(r => r?.showNotification('PB Workspace', { body: message }));
  }
}

export const focusActions = {
  'focus-open': () => { state.open = true; persist(); renderFocus(); },
  'focus-close': () => { Object.assign(state, { open: false, left: remaining(), end: 0 }); clearInterval(ticker); persist(); renderFocus(); },
  'focus-toggle': () => {
    if (state.end) Object.assign(state, { left: remaining(), end: 0 });
    else state.end = Date.now() + state.left * 1000;
    persist();
    renderFocus();
  },
  'focus-reset': () => { Object.assign(state, { mode: 'focus', left: LENGTH.focus, end: 0 }); persist(); renderFocus(); }
};
