const canvas = document.getElementById('tunnel');
const ctx = canvas.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function paintTunnel(elapsed, duration, outcome = '', energy = 0) {
  const { clientWidth, clientHeight } = canvas;
  if (!clientWidth || !clientHeight) return;
  const density = Math.min(devicePixelRatio, 2);
  const width = Math.round(clientWidth * density);
  const height = Math.round(clientHeight * density);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.clearRect(0, 0, width, height);
  const progress = Math.min(1, elapsed / duration);
  const travel = reducedMotion.matches ? 0 : elapsed / 1200 + progress ** 4 * 2.5;
  const gold = outcome === 'bonus-charge';
  const changed = outcome === 'change-charge';
  const hue = gold ? 43 : changed ? 277 : outcome === 'correct' ? 77 : outcome === 'timeout' ? 18 : 159 - 135 * progress ** 5;
  const cx = width / 2;
  const cy = height / 2;
  const rx = width * 0.73;
  const ry = height * 0.8;
  const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.65);
  light.addColorStop(0, `hsla(${hue}, 68%, 48%, 0.22)`);
  light.addColorStop(1, 'transparent');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);

  ctx.lineWidth = density;
  ctx.strokeStyle = `hsla(${hue}, 65%, 58%, 0.19)`;
  ctx.beginPath();
  for (let i = 0; i < 20; i++) {
    const angle = i * Math.PI / 10;
    const vx = Math.cos(angle) * rx;
    const vy = Math.sin(angle) * ry;
    ctx.moveTo(cx + vx * .04, cy + vy * .04);
    ctx.lineTo(cx + vx, cy + vy);
  }
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const depth = ((i + travel) % 7) / 7;
    const scale = .035 + depth ** 2.4;
    ctx.strokeStyle = `hsla(${hue}, 70%, 62%, ${.15 + depth * .27})`;
    ctx.strokeRect(cx - rx * scale, cy - ry * scale, rx * scale * 2, ry * scale * 2);
  }
  if (outcome === 'charge' || changed || gold) paintCharge(cx, cy, Math.min(width, height), energy, gold);
}

function paintCharge(x, y, size, energy, gold) {
  const strength = Math.min(1, energy / .72);
  const released = Math.max(0, (energy - .72) / .28);
  const glow = size * (.055 + strength * .13 + released * .17);
  const light = ctx.createRadialGradient(x, y, 0, x, y, glow);
  light.addColorStop(0, `rgba(218,255,247,${(1 - released * .75) * (.25 + strength * .6)})`);
  light.addColorStop(.23, `rgba(${gold ? '255,187,68' : '111,255,223'},${strength * .55 * (1 - released)})`);
  light.addColorStop(1, 'transparent');
  ctx.fillStyle = light;
  ctx.fillRect(x - glow, y - glow, glow * 2, glow * 2);

  if (reducedMotion.matches) return;
  for (let i = 0; i < (gold ? 48 : 32); i++) {
    const angle = i * 2.39996 + strength * .75;
    const distance = size * (.12 + (i % 9) * .035) *
      (energy < .72 ? 1 - strength ** 1.35 : released * 1.65);
    const px = x + Math.cos(angle) * distance;
    const py = y + Math.sin(angle) * distance;
    ctx.fillStyle = `rgba(${gold ? '255,226,131' : '174,255,231'},${(.30 + (i % 4) * .12) * (1 - released)})`;
    ctx.beginPath();
    ctx.arc(px, py, 1 + (i % 4) * .48, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < (gold ? 5 : 3); i++) {
    const radius = size * (energy < .72
      ? .028 + (.28 + i * .10) * (1 - strength)
      : .035 + released * (.42 + i * .13));
    ctx.strokeStyle = `rgba(${gold ? '255,199,72' : '145,255,231'},${strength * (.72 - i * .12) * (1 - released)})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}
