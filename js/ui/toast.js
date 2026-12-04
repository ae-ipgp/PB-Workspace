/** toast('Saved') or toast('Deleted', {label: 'Undo', run}) */
export function toast(message, action) {
  const root = document.getElementById('toast-root');
  const box = document.createElement('div');
  box.className = 'toast';
  box.append(Object.assign(document.createElement('span'), { textContent: message }));
  if (action) {
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: action.label });
    button.addEventListener('click', () => { box.remove(); action.run(); });
    box.append(button);
  }
  root.append(box);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => box.remove(), action ? 7000 : 3600);
}
