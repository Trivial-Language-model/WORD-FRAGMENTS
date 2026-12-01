import { cells } from './cards.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const layer = document.getElementById('effects');
const flights = new Set();
const active = new Set();

function center(box) {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function track(animation, node) {
  const entry = { animation, node };
  active.add(entry);
  animation.onfinish = () => {
    active.delete(entry);
    node?.remove();
  };
}

export function stopEffects() {
  flights.clear();
  for (const { animation, node } of active) {
    animation.cancel();
    node?.remove();
  }
  active.clear();
  layer.replaceChildren();
}

export function sendCard(source, target, mask, impact, color = '') {
  if (reduced.matches) {
    impact();
    return;
  }
  const origin = center(source.getBoundingClientRect());
  const copy = source.cloneNode(true);
  copy.classList.add('flight-card');
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  copy.setAttribute('aria-hidden', 'true');
  copy.tabIndex = -1;
  copy.disabled = true;
  layer.append(copy);
  copy.style.transform = `translate(${origin.x}px,${origin.y}px) translate(-50%,-50%)`;
  flights.add({ copy, target, mask, origin, impact, color, start: performance.now() });
}

export function stepEffects(now) {
  for (const flight of flights) {
    const { copy, target, mask, origin, impact, color, start } = flight;
    const progress = Math.max(0, Math.min(1, (now - start) / 170));
    const destination = center(target.getBoundingClientRect());
    const ease = progress ** 1.65;
    const x = origin.x + (destination.x - origin.x) * ease;
    const y = origin.y + (destination.y - origin.y) * ease - 40 * Math.sin(progress * Math.PI);
    copy.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${Math.sin(progress * Math.PI) * 34}deg) scale(${1 - progress * .68})`;
    if (progress < 1) continue;
    flights.delete(flight);
    copy.remove();
    impact();
    track(target.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-3px)' },
      { transform: 'translateX(2px)' }, { transform: 'translateX(0)' },
    ], { duration: 72 }));
    const box = target.getBoundingClientRect();
    for (const cell of cells(mask)) {
      const x = box.left + (cell % 3 + .5) * box.width / 3;
      const y = box.top + (Math.floor(cell / 3) + .5) * box.height / 3;
      spark(x, y, cell * 2.4, 80, cell === 4 ? 10 : 6, 22, color);
    }
  }
}

function spark(x, y, angle, duration, size, distance = 22, color = '') {
  const node = document.createElement('i');
  node.className = color ? `spark ${color}` : 'spark';
  node.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`;
  layer.append(node);
  track(node.animate([
    { transform: 'translate(-50%, -50%) scale(.65)', opacity: 1 },
    { transform: `translate(${Math.cos(angle) * distance}px,${Math.sin(angle) * distance}px) rotate(70deg) scale(.2)`, opacity: 0 },
  ], { duration, easing: 'ease-out' }), node);
}

export function breakTiles(tiles, gold = [], color = '') {
  if (reduced.matches) return;
  for (const [index, tile] of Array.from(tiles.querySelectorAll('.tile-face')).entries()) {
    const highlighted = gold.includes(index);
    if (highlighted) tile.classList.add('bonus-gold');
    const box = tile.getBoundingClientRect();
    for (let cell = 0; cell < 9; cell++) {
      spark(box.left + (cell % 3 + .5) * box.width / 3,
        box.top + (Math.floor(cell / 3) + .5) * box.height / 3,
        cell * 2.4, highlighted ? 580 : 430, Math.min(10, box.width / 7), 38, highlighted ? 'gold' : color);
    }
  }
}

export function refill(card, lamp) {
  if (reduced.matches) return;
  track(card.querySelector('.card-grid').animate([
    { opacity: .42, transform: 'translateY(5px) scale(.9)' },
    { opacity: 1, transform: 'none' },
  ], { duration: 155, easing: 'ease-out' }));
  if (lamp) track(lamp.animate([
    { opacity: 1, backgroundColor: '#fff3a1', transform: 'scale(1.25)' },
    { opacity: 1, transform: 'scale(1)' },
  ], { duration: 170, easing: 'ease-out' }));
}

export function lineFlash(tiles, mask) {
  if (reduced.matches) return;
  const row = Math.floor(cells(mask)[0] / 3);
  const boxes = Array.from(tiles.querySelectorAll('.tile-face'), tile => tile.getBoundingClientRect());
  const first = boxes[0];
  const last = boxes.at(-1);
  const ray = document.createElement('i');
  ray.className = 'line-flash';
  ray.style.cssText = `left:${first.left}px;top:${first.top + (row + .5) * first.height / 3}px;width:${last.right - first.left}px`;
  layer.append(ray);
  track(ray.animate([{ transform: 'scaleX(.05)' }, { transform: 'scaleX(1)', offset: .3 }, { opacity: 0 }],
    { duration: 285, easing: 'ease-out' }), ray);
}

export function recoveryFlash(button) {
  if (reduced.matches) return;
  track(button.querySelector('.tile-face').animate([
    { boxShadow: '0 0 24px 8px #5aff91, inset 0 0 22px #55ff9f' },
    { boxShadow: '0 0 0 transparent' },
  ], { duration: 420, easing: 'ease-out' }));
}
