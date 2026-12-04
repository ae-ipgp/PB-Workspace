// Startup animation: shown once each time the app is opened (not on reloads), and a tap or key skips it.
// A plain script in <head>, so it can decide before anything is painted.
(() => {
  const SEEN = 'pb-ws-splash';
  try {
    if (sessionStorage.getItem(SEEN)) return void document.documentElement.classList.add('no-splash');
    sessionStorage.setItem(SEEN, '1');
  } catch { /* storage blocked: just show it */ }

  const skip = () => document.querySelector('.splash')?.classList.add('skip');
  document.addEventListener('pointerdown', skip, { once: true });
  document.addEventListener('keydown', skip, { once: true });
})();
