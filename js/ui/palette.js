// Quick search and commands (Ctrl+K).
import { html } from '../core/html.js';
import { currentDocuments } from '../core/model.js';
import { t } from '../i18n/index.js';
import { store } from '../store.js';
import { openModal, closeModal } from './modal.js';
import { PAGES, navigate } from './router.js';
import { icon } from './icons.js';
import { courseOf, date, courseName } from './components.js';

export function openPalette({ commands, openTask, openExam, openCourseTasks, openDocument }) {
  const data = store.data;
  const items = [
    ...commands,
    ...PAGES.map(([page, name]) => ({ icon: name, label: t(`nav.${page}`), hint: t('search.page'), run: () => navigate(page) })),
    ...data.tasks.map(x => ({ icon: 'tasks', label: x.title, hint: `${x.course}${x.due ? ` · ${date(x.due)}` : ''}`, extra: `${x.notes} ${courseName(courseOf(x.course))}`, run: () => openTask(x.id) })),
    ...data.exams.map(x => ({ icon: 'cap', label: `${t('exam.final')} · ${courseName(courseOf(x.course))}`, hint: `${x.course}${x.date ? ` · ${date(x.date)}` : ''}`, extra: x.notes, run: () => openExam(x.id) })),
    ...data.courses.map(x => ({ icon: 'book', label: x.name, hint: x.id, extra: x.lecturer, run: () => openCourseTasks(x.id) })),
    ...currentDocuments(data).map(x => ({ icon: 'folder', label: x.name, hint: x.course, extra: x.notes, run: () => openDocument(x.id) }))
  ];
  let shown = [];
  let active = 0;

  const panel = openModal({
    title: t('search.title'),
    custom: html`<div class="palette-input">${icon('search')}<input id="palette-query" autofocus autocomplete="off" placeholder="${t('search.placeholder')}" aria-label="${t('search.title')}">
      <button type="button" class="icon-btn" data-action="close-modal" aria-label="${t('common.close')}">${icon('x')}</button></div>
      <div class="palette-list" role="listbox"></div>`
  });
  const query = panel.querySelector('#palette-query');
  const list = panel.querySelector('.palette-list');

  const draw = () => {
    const words = query.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = items.filter(item => words.every(w => `${item.label} ${item.hint} ${item.extra || ''}`.toLowerCase().includes(w))).slice(0, 12);
    active = Math.min(active, Math.max(0, shown.length - 1));
    list.innerHTML = shown.length
      ? shown.map((item, i) => html`<button type="button" class="palette-item" role="option" aria-selected="${String(i === active)}" data-index="${i}">
          ${icon(item.icon)}<span>${item.label}</span><small>${item.hint || ''}</small></button>`).join('')
      : html`<p class="muted" style="padding:14px">${t('search.none')}</p>`.toString();
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  const choose = index => {
    const item = shown[index];
    if (!item) return;
    closeModal();
    item.run();
  };

  query.addEventListener('input', () => { active = 0; draw(); });
  query.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); active = (active + 1) % (shown.length || 1); draw(); }
    if (event.key === 'ArrowUp') { event.preventDefault(); active = (active - 1 + shown.length) % (shown.length || 1); draw(); }
    if (event.key === 'Enter') { event.preventDefault(); choose(active); }
  });
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-index]');
    if (button) choose(Number(button.dataset.index));
  });
  draw();
}
