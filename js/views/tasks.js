import { html } from '../core/html.js';
import { daysUntil } from '../core/dates.js';
import { counts, actionable, needsSubmission, sortDue, setTaskFlags, semesterComplete } from '../core/model.js';
import { t } from '../i18n/index.js';
import { store, save, savePrefs } from '../store.js';
import { pageHead, empty, taskCard, courseOf, courseName, markFresh } from '../ui/components.js';
import { celebrateDone } from '../ui/finish.js';
import { navigate } from '../ui/router.js';
import { toast } from '../ui/toast.js';
import { icon } from '../ui/icons.js';

export const filters = { status: 'all', course: 'all', search: '' };

const isOverdue = x => actionable(x) && x.due && daysUntil(x.due) < 0;
const STATUS = {
  all: () => true,
  open: actionable,
  overdue: isOverdue,
  completed: x => x.completed,
  submitted: x => x.submitted
};

function visible() {
  const query = filters.search.trim().toLowerCase();
  return store.data.tasks
    .filter(STATUS[filters.status])
    .filter(x => filters.course === 'all' || x.course === filters.course)
    .filter(x => !query || [x.title, x.course, x.number, x.type, x.notes, x.group, courseName(courseOf(x.course)), courseOf(x.course).lecturer,
      ...x.checklist.map(s => s.text)].join(' ').toLowerCase().includes(query))
    .sort(sortDue);
}

function groups(tasks) {
  const bucket = x => {
    if (!actionable(x)) return 'finished';
    if (!x.due) return 'undated';
    const days = daysUntil(x.due);
    return days < 0 ? 'overdue' : days <= 7 ? 'week' : 'later';
  };
  return ['overdue', 'week', 'later', 'undated', 'finished']
    .map(key => [key, tasks.filter(x => bucket(x) === key)])
    .filter(([, list]) => list.length);
}

function results() {
  const tasks = visible();
  if (!tasks.length) return empty(t('task.noneFound'), t('task.noneFoundHelp'), null, 'search');
  if (store.prefs.taskView === 'board') {
    const columns = [
      ['todo', x => !x.completed && !x.submitted],
      ['ready', x => x.completed && !x.submitted && needsSubmission(x)],
      ['finished', x => x.submitted || (x.completed && !needsSubmission(x))]
    ];
    return html`<div class="board">${columns.map(([key, test]) => {
      const list = tasks.filter(test);
      return html`<section class="column"><h3>${t(`board.${key}`)}<span class="muted">${list.length}</span></h3>${list.map(taskCard)}</section>`;
    })}</div>`;
  }
  return groups(tasks).map(([key, list]) => html`<h2 class="group-title">${t(`group.${key}`)} · ${list.length}</h2>
    <div class="task-list">${list.map(taskCard)}</div>`);
}

export function render() {
  const n = counts(store.data.tasks);
  const view = store.prefs.taskView;
  return html`${pageHead(t('nav.tasks'), t('task.summary', { open: n.remaining, done: n.done, sent: n.submitted }),
    html`<button type="button" class="btn primary" data-action="add-task">${icon('plus')}${t('task.add')}</button>`)}
    <div class="toolbar">
      <div class="seg">${Object.keys(STATUS).map(key => html`<button type="button" data-action="task-filter" data-filter="${key}" aria-pressed="${String(filters.status === key)}">${t(`filter.${key}`)}</button>`)}</div>
      <div class="seg">${[['list', 'list'], ['board', 'board']].map(([key, name]) => html`<button type="button" data-action="task-view" data-view="${key}" aria-pressed="${String(view === key)}">${icon(name)}${t(`view.${key}`)}</button>`)}</div>
    </div>
    <div class="toolbar">
      <label class="search-box">${icon('search')}<input id="task-search" type="search" data-input="task-search" value="${filters.search}" placeholder="${t('task.search')}" aria-label="${t('task.search')}"></label>
      <select class="input" id="task-course" data-change="task-course" aria-label="${t('form.course')}" style="width:auto">
        <option value="all">${t('common.allCourses')}</option>
        ${store.data.courses.map(c => html`<option value="${c.id}" ${filters.course === c.id ? 'selected' : ''}>${c.id}</option>`)}</select>
    </div>
    <div id="task-results">${results()}</div>`;
}

function find(id) { return store.data.tasks.find(x => x.id === id); }

export const actions = {
  'task-filter': (button, rerender) => { filters.status = button.dataset.filter; rerender(); },
  'task-view': (button, rerender) => { savePrefs({ taskView: button.dataset.view }); rerender(); },
  'open-tasks': button => { Object.assign(filters, { status: button.dataset.filter, course: 'all', search: '' }); navigate('tasks'); },
  'open-course-tasks': button => { Object.assign(filters, { status: 'all', course: button.dataset.id, search: '' }); navigate('tasks'); },
  'toggle-complete': button => {
    const task = find(button.dataset.id);
    if (!task) return;
    const was = semesterComplete(store.data);
    setTaskFlags(task, { completed: !task.completed });
    if (task.completed) { markFresh(task.id); celebrateDone(button, was); }
    save();
    toast(t(task.completed ? 'toast.completed' : 'toast.uncompleted'));
    if (task.completed) celebrateDone.after(was);
  },
  'toggle-submitted': button => {
    const task = find(button.dataset.id);
    if (!task) return;
    const was = semesterComplete(store.data);
    setTaskFlags(task, { submitted: !task.submitted });
    if (task.submitted) { markFresh(task.id); celebrateDone(button, was); }
    save();
    toast(t(task.submitted ? 'toast.submitted' : 'toast.unsubmitted'));
    if (task.submitted) celebrateDone.after(was);
  }
};

export const inputs = {
  'task-search': element => {
    filters.search = element.value;
    document.getElementById('task-results').innerHTML = [results()].flat().join('');
  }
};
export const changes = {
  'task-course': (element, rerender) => { filters.course = element.value; rerender(); }
};
