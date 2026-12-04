import { html } from '../core/html.js';
import { t } from '../i18n/index.js';
import { icon } from './icons.js';

const root = () => document.getElementById('modal-root');
let returnFocus = null;
let closing = null;

export const modalOpen = () => root().childElementCount > 0;

export function closeModal() {
  if (!modalOpen()) return;
  root().innerHTML = '';
  document.body.classList.remove('modal-open');
  const done = closing;
  closing = null;
  done?.();
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
}

/**
 * onSubmit(form) may return a string (shown as an error), false (stay open) or nothing (close).
 * `custom` replaces the standard header/body layout.
 */
export function openModal({ title, body, actions, wide = false, onSubmit, onClose, custom }) {
  const opener = modalOpen() ? returnFocus : document.activeElement;
  closeModal();
  returnFocus = opener;
  closing = onClose || null;
  const inner = custom || html`
    <header class="modal-head"><h2 id="modal-title">${title}</h2>
      <button type="button" class="icon-btn" data-action="close-modal" aria-label="${t('common.close')}">${icon('x')}</button></header>
    <div class="modal-body">${body}<p class="form-error" role="alert"></p></div>
    ${actions ? html`<footer class="modal-actions">${actions}</footer>` : ''}`;
  root().innerHTML = html`<div class="modal-backdrop" data-action="close-modal"></div>
    <div class="modal-panel ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${title}">
      ${onSubmit ? html`<form novalidate>${inner}</form>` : inner}
    </div>`.toString();
  document.body.classList.add('modal-open');

  const form = root().querySelector('form');
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    let result;
    try { result = await onSubmit(form); } catch (error) { result = error.message; }
    if (!form.isConnected) return;
    if (submit) submit.disabled = false;
    if (typeof result === 'string') {
      const box = form.querySelector('.form-error');
      box.textContent = result;
      box.scrollIntoView({ block: 'nearest' });
    } else if (result !== false) closeModal();
  });

  const first = root().querySelector('[autofocus], .modal-body input:not([type="file"]):not([type="radio"]), .modal-body select')
    || root().querySelector('.modal-panel button');
  first?.focus({ preventScroll: true });
  return root().querySelector('.modal-panel');
}

/** Keeps Tab inside the dialog. */
export function trapFocus(event) {
  if (event.key !== 'Tab' || !modalOpen()) return;
  const items = [...root().querySelectorAll('a[href], button:not(:disabled), input:not(:disabled), select, textarea, summary')]
    .filter(el => el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

/** Resolves true only if the user confirms. `typeWord` requires typing that word. */
export function confirmDialog({ title, message, confirm, danger = true, typeWord = '' }) {
  return new Promise(resolve => {
    let answer = false;
    openModal({
      title,
      body: html`<p>${message}</p>${typeWord ? html`<div class="field"><label for="confirm-word">${t('confirm.type', { word: typeWord })}</label>
        <input id="confirm-word" name="word" autocomplete="off"></div>` : ''}`,
      actions: html`<button type="button" class="btn" data-action="close-modal">${t('common.cancel')}</button>
        <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${confirm}</button>`,
      onSubmit: form => {
        if (typeWord && form.elements.word.value.trim().toUpperCase() !== typeWord) return t('confirm.mismatch', { word: typeWord });
        answer = true;
      },
      onClose: () => resolve(answer)
    });
  });
}
