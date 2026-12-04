// Hash routes (#/tasks) so the phone's back button works.
export const PAGES = [
  ['dashboard', 'home'], ['tasks', 'tasks'], ['calendar', 'calendar'], ['exams', 'cap'], ['courses', 'book'],
  ['results', 'award'], ['documents', 'folder'], ['semesters', 'archive'], ['settings', 'gear']
];
export const TAB_PAGES = ['dashboard', 'tasks', 'calendar', 'exams'];

export function currentPage() {
  const name = location.hash.replace(/^#\/?/, '');
  return PAGES.some(([page]) => page === name) ? name : 'dashboard';
}

export function navigate(page) {
  if (currentPage() === page) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = `/${page}`;
}
