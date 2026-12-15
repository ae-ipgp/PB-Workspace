// Small celebrations: a burst of confetti where something was ticked off, and a shower when the whole semester is done.
// The pieces live in their own layer on <body>, so redrawing the page does not cut them off.
const COLOURS = ['#ffc857', '#8b9bff', '#2ab5a0', '#ff7a90', '#b595f0', '#6fb7ff'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function layer() {
  let root = document.getElementById('fx-root');
  if (!root) {
    root = Object.assign(document.createElement('div'), { id: 'fx-root' });
    root.setAttribute('aria-hidden', 'true');
    document.body.append(root);
  }
  return root;
}

function piece(root, x, y, { size, colour, shape }) {
  const node = document.createElement('i');
  node.className = `fx ${shape}`;
  node.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${shape === 'strip' ? size * 2.4 : size}px;background:${colour}`;
  root.append(node);
  return node;
}

const between = (low, high) => low + Math.random() * (high - low);
const pick = list => list[Math.floor(Math.random() * list.length)];
const shape = () => pick(['dot', 'dot', 'square', 'strip']);

/** Confetti flying out of the middle of `element` (read before the page is redrawn). */
export function burst(element) {
  if (calm() || !element?.getBoundingClientRect) return;
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const root = layer();

  const ring = piece(root, x, y, { size: 30, colour: 'transparent', shape: 'ring' });
  ring.animate([{ opacity: .9, transform: 'translate(-50%, -50%) scale(.3)' }, { opacity: 0, transform: 'translate(-50%, -50%) scale(2.6)' }],
    { duration: 520, easing: 'cubic-bezier(.2, .7, .3, 1)' }).onfinish = () => ring.remove();

  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2 + between(-.25, .25);
    const power = between(46, 120);
    const dx = Math.cos(angle) * power;
    const dy = Math.sin(angle) * power - 30;
    const node = piece(root, x, y, { size: between(6, 10), colour: pick(COLOURS), shape: shape() });
    node.animate([
      { transform: 'translate(-50%, -50%) rotate(0) scale(.4)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${between(-200, 200)}deg) scale(1)`, opacity: 1, offset: .55 },
      { transform: `translate(calc(-50% + ${dx * 1.15}px), calc(-50% + ${dy + 90}px)) rotate(${between(-360, 360)}deg) scale(.8)`, opacity: 0 }
    ], { duration: between(750, 1100), easing: 'cubic-bezier(.2, .6, .4, 1)' }).onfinish = () => node.remove();
  }
}

/** Confetti falling over the whole screen, for finishing everything. */
export function shower() {
  if (calm()) return;
  const root = layer();
  for (let i = 0; i < 72; i++) {
    const startX = between(0, innerWidth);
    const node = piece(root, startX, -24, { size: between(7, 12), colour: pick(COLOURS), shape: shape() });
    const sway = between(-90, 90);
    node.animate([
      { transform: 'translate(-50%, 0) rotate(0)', opacity: 1 },
      { transform: `translate(calc(-50% + ${sway}px), ${innerHeight * .55}px) rotate(${between(180, 540)}deg)`, opacity: 1, offset: .7 },
      { transform: `translate(calc(-50% + ${sway * 1.4}px), ${innerHeight + 40}px) rotate(${between(360, 900)}deg)`, opacity: 0 }
    ], { duration: between(1600, 2800), delay: between(0, 700), easing: 'cubic-bezier(.3, .1, .5, 1)', fill: 'backwards' }).onfinish = () => node.remove();
  }
}

/** Counts a number up from zero, for the dashboard figures. */
export function countUp(element) {
  const end = Number(element.dataset.count);
  if (calm() || !Number.isFinite(end) || end <= 0) return;
  const suffix = element.dataset.suffix || '';
  const start = performance.now();
  const duration = 650;
  const frame = now => {
    const progress = Math.min(1, (now - start) / duration);
    element.textContent = `${Math.round(end * (1 - (1 - progress) ** 3))}${suffix}`;
    if (progress < 1) requestAnimationFrame(frame);
  };
  element.textContent = `0${suffix}`;
  requestAnimationFrame(frame);
}
