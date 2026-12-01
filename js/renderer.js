import { cells } from './cards.js';

const SIDE = 144;
const STEP = SIDE / 3;
const FONT = '"Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif';
const glyph = document.createElement('canvas');
glyph.width = glyph.height = SIDE;
const glyphContext = glyph.getContext('2d');

export function drawTile(canvas, character, mask) {
  canvas.width = canvas.height = SIDE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#121c2c';
  ctx.fillRect(0, 0, SIDE, SIDE);
  const visible = cells(mask);
  if (visible.length === 0) return;

  // As in the maker, position the complete glyph once and clip at pixel boundaries.
  const size = SIDE - 12;
  glyphContext.font = `700 ${size}px ${FONT}`;
  glyphContext.textAlign = 'center';
  glyphContext.textBaseline = 'alphabetic';
  const reference = glyphContext.measureText('国');
  const baseline = (SIDE + reference.actualBoundingBoxAscent - reference.actualBoundingBoxDescent) / 2;
  const bounds = glyphContext.measureText(character);
  const fit = Math.min(1,
    (SIDE / 2 - 4) / Math.max(0, bounds.actualBoundingBoxLeft, bounds.actualBoundingBoxRight),
    (baseline - 4) / Math.max(0, bounds.actualBoundingBoxAscent),
    (SIDE - baseline - 4) / Math.max(0, bounds.actualBoundingBoxDescent));
  glyphContext.fillStyle = '#243a50';
  glyphContext.fillRect(0, 0, SIDE, SIDE);
  glyphContext.font = `700 ${size * fit}px ${FONT}`;
  glyphContext.fillStyle = '#f0fff9';
  glyphContext.fillText(character, SIDE / 2, baseline);
  for (const cell of visible) {
    const x = (cell % 3) * STEP;
    const y = Math.floor(cell / 3) * STEP;
    ctx.drawImage(glyph, x, y, STEP, STEP, x, y, STEP, STEP);
  }
}
