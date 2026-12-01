'use strict';

const get = (id) => document.getElementById(id);
const preview = get('preview');
const source = get('source');
const scale = get('scale');
const status = get('status');
const saveButton = get('save');
const copyButton = get('copy');
const originalButton = get('original');
const maskButtons = Array.from(get('mask-grid').querySelectorAll('button'));
const allCells = maskButtons.map((_, index) => index);
const selected = new Set([0, 4, 8]);
const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const fonts = {
  gothic: '"Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif',
  serif: '"Hiragino Mincho ProN", "Yu Mincho", "MS PMincho", serif',
  round: '"Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", "Yu Gothic", sans-serif',
};

let showOriginal = false;
let currentLayout;
let frame;
let busy = false;
let previewReady = false;
let lastPreviewLayout;

function readNumber(id) {
  const input = get(id);
  const value = Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : Number(input.defaultValue);
  return Math.min(Number(input.max), Math.max(Number(input.min), Math.round(value)));
}

function getLayout() {
  const size = readNumber('size');
  const spacing = readNumber('spacing');
  const lineGap = readNumber('line-gap');
  const padding = readNumber('padding');
  const columns = readNumber('columns');
  const rows = [];
  for (const line of source.value.split(/\r\n?|\n/)) {
    const characters = Array.from(segmenter.segment(line), ({ segment }) => segment);
    for (let start = 0; start < Math.max(1, characters.length); start += columns) {
      rows.push(characters.slice(start, start + columns));
    }
  }

  const rowWidth = (length) => length * size + Math.max(0, length - 1) * spacing;
  const contentWidth = rows.reduce((max, row) => Math.max(max, rowWidth(row.length)), 0);
  return {
    rows, size, spacing, lineGap, padding, rowWidth, contentWidth,
    width: Math.max(1, contentWidth + 2 * padding),
    height: rows.length * size + (rows.length - 1) * lineGap + 2 * padding,
    align: get('align').value,
    font: fonts[get('family').value],
    weight: get('weight').value,
    ink: get('ink').value,
    paper: get('paper').value,
    lineMode: get('line-mode').value,
    lineColor: get('line-color').value,
    lineWidth: readNumber('line-width'),
  };
}

function dimensionsFit(width, height) {
  return width <= 16384 && height <= 16384 && width * height <= 16777216;
}

function draw(canvas, layout, cells, factor) {
  const { width, height, size, spacing, lineGap, padding } = layout;
  canvas.width = width * factor;
  canvas.height = height * factor;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');

  ctx.fillStyle = layout.paper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const side = size * factor;
  const edges = [0, Math.round(side / 3), Math.round(2 * side / 3), side];
  const fontSize = size;
  const setFont = (px) => { ctx.font = `${layout.weight} ${px}px ${layout.font}`; };
  setFont(fontSize);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const reference = ctx.measureText('国');
  const baseline = (size + reference.actualBoundingBoxAscent - reference.actualBoundingBoxDescent) / 2;
  const metrics = new Map();
  const alignment = { left: 0, center: 0.5, right: 1 }[layout.align];

  layout.rows.forEach((row, rowIndex) => {
    const offset = (layout.contentWidth - layout.rowWidth(row.length)) * alignment;
    const startX = (padding + Math.round(offset)) * factor;
    const y = (padding + rowIndex * (size + lineGap)) * factor;
    row.forEach((character, column) => {
      const x = startX + column * (size + spacing) * factor;
      if (cells.length && /\S/u.test(character)) {
        if (!metrics.has(character)) {
          setFont(fontSize);
          const measured = ctx.measureText(character);
          // Keep glyphs inside their own square and maintain a shared baseline.
          const fit = Math.min(1,
            (size / 2) / Math.max(0, measured.actualBoundingBoxLeft, measured.actualBoundingBoxRight),
            baseline / Math.max(0, measured.actualBoundingBoxAscent),
            (size - baseline) / Math.max(0, measured.actualBoundingBoxDescent));
          metrics.set(character, fontSize * fit);
        }
        ctx.save();
        ctx.beginPath();
        if (cells.length === 9) {
          ctx.rect(x, y, side, side);
        } else {
          for (const cell of cells) {
            const col = cell % 3;
            const row = Math.floor(cell / 3);
            ctx.rect(x + edges[col], y + edges[row],
              edges[col + 1] - edges[col], edges[row + 1] - edges[row]);
          }
        }
        ctx.clip();
        ctx.scale(factor, factor);
        setFont(metrics.get(character));
        ctx.fillStyle = layout.ink;
        ctx.fillText(character, x / factor + size / 2, y / factor + baseline);
        ctx.restore();
      }

      if (layout.lineMode !== 'none') {
        const thickness = Math.min(layout.lineWidth * factor, side);
        ctx.fillStyle = layout.lineColor;
        ctx.fillRect(x, y, side, thickness);
        ctx.fillRect(x, y + side - thickness, side, thickness);
        ctx.fillRect(x, y, thickness, side);
        ctx.fillRect(x + side - thickness, y, thickness, side);
        if (layout.lineMode === 'grid') {
          for (const edge of edges.slice(1, 3)) {
            const start = Math.max(0, Math.min(side - thickness, Math.round(edge - thickness / 2)));
            ctx.fillRect(x + start, y, thickness, side);
            ctx.fillRect(x, y + start, side, thickness);
          }
        }
      }
    });
  });
}

function fitPreview() {
  if (!previewReady) return;
  const stage = preview.parentElement;
  const availableWidth = stage.clientWidth - 32;
  const availableHeight = Math.max(120, Math.min(540, window.innerHeight * 0.56));
  const ratio = Math.max(0, Math.min(1, availableWidth / preview.width, availableHeight / preview.height));
  preview.style.width = `${preview.width * ratio}px`;
  preview.style.height = `${preview.height * ratio}px`;
}

function refreshExport() {
  const factor = Number(scale.value);
  const { width, height } = currentLayout;
  const outputWidth = width * factor;
  const outputHeight = height * factor;
  const allowed = previewReady && dimensionsFit(outputWidth, outputHeight);
  get('dimensions').textContent = `画像サイズ ${outputWidth} × ${outputHeight} px（${factor}倍）`;
  saveButton.disabled = copyButton.disabled = busy || !allowed;
  return allowed;
}

function renderPreview() {
  const layout = currentLayout;
  previewReady = dimensionsFit(layout.width, layout.height);
  if (previewReady) {
    try {
      draw(preview, layout, showOriginal ? allCells : Array.from(selected), 1);
    } catch {
      previewReady = false;
    }
  }
  if (!previewReady) preview.width = preview.height = 1;
  preview.hidden = !previewReady;
  get('preview-error').hidden = previewReady;
  get('mode').textContent = showOriginal ? '原文を表示中' : 'クイズ表示';
  preview.setAttribute('aria-label', showOriginal ? '原文画像のプレビュー' : 'クイズ画像のプレビュー');
  lastPreviewLayout = layout;
  fitPreview();
  updateExportStatus();
}

function updateExportStatus() {
  const allowed = refreshExport();
  if (!busy) status.textContent = allowed ? '' : 'この解像度では書き出せません。倍率や画像サイズを下げてください。';
}

function requestPreview() {
  currentLayout = getLayout();
  if (frame !== undefined) return;
  frame = requestAnimationFrame(() => {
    frame = undefined;
    renderPreview();
  });
}

function updateSelection() {
  maskButtons.forEach((button, index) => button.setAttribute('aria-pressed', selected.has(index)));
  const numbers = allCells.filter((cell) => selected.has(cell)).map((cell) => cell + 1);
  get('selection').textContent = numbers.length ? `${numbers.length}マス（${numbers.join('・')}）` : '0マス（選択なし）';
  requestPreview();
}

maskButtons.forEach((button, index) => button.addEventListener('click', () => {
  if (selected.has(index)) selected.delete(index);
  else selected.add(index);
  updateSelection();
}));
get('all').addEventListener('click', () => {
  allCells.forEach((cell) => selected.add(cell));
  updateSelection();
});
get('none').addEventListener('click', () => {
  selected.clear();
  updateSelection();
});
get('invert').addEventListener('click', () => {
  allCells.forEach((cell) => {
    if (selected.has(cell)) selected.delete(cell);
    else selected.add(cell);
  });
  updateSelection();
});
get('random').addEventListener('click', () => {
  const pool = [...allCells];
  const count = Number(get('random-count').value);
  selected.clear();
  for (let i = 0; i < count; i++) {
    const pick = Math.floor(Math.random() * pool.length);
    selected.add(pool.splice(pick, 1)[0]);
  }
  updateSelection();
});

source.addEventListener('input', requestPreview);
for (const group of [get('type-settings'), get('line-settings')]) {
  group.addEventListener('input', requestPreview);
  group.addEventListener('change', (event) => {
    if (event.target.type === 'number') event.target.value = readNumber(event.target.id);
    requestPreview();
  });
}
originalButton.addEventListener('click', () => {
  showOriginal = !showOriginal;
  originalButton.setAttribute('aria-pressed', showOriginal);
  originalButton.textContent = showOriginal ? 'クイズ表示に戻す' : '原文表示';
  requestPreview();
});
scale.addEventListener('change', updateExportStatus);
new ResizeObserver(fitPreview).observe(preview.parentElement);
window.addEventListener('resize', fitPreview);

function makePng() {
  const canvas = document.createElement('canvas');
  draw(canvas, currentLayout, Array.from(selected), Number(scale.value));
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 1;
      if (blob) resolve(blob);
      else reject(new Error('PNG encoding failed'));
    }, 'image/png');
  });
}

async function exportImage(copy) {
  if (busy) return;
  if (lastPreviewLayout !== currentLayout) renderPreview();
  if (!refreshExport()) return;
  if (copy && (!navigator.clipboard?.write || typeof ClipboardItem !== 'function')) {
    status.textContent = 'このブラウザでは画像をコピーできません。「PNG画像を保存」を使ってください。';
    return;
  }

  busy = true;
  refreshExport();
  status.textContent = copy ? '画像をコピーしています…' : 'PNG画像を作成しています…';
  try {
    if (copy) {
      // Start the clipboard write within the click gesture, even if encoding takes longer.
      const image = makePng();
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
      } finally {
        await image.catch(() => {});
      }
      status.textContent = '画像をコピーしました。';
    } else {
      const blob = await makePng();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = '9分割文字クイズ.png';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      status.textContent = 'PNG画像のダウンロードを開始しました。';
    }
  } catch {
    status.textContent = copy
      ? '画像をコピーできませんでした。「PNG画像を保存」を使ってください。'
      : 'PNG画像を作成できませんでした。書き出し解像度や画像サイズを下げてください。';
  } finally {
    busy = false;
    refreshExport();
  }
}

saveButton.addEventListener('click', () => exportImage(false));
copyButton.addEventListener('click', () => exportImage(true));
updateSelection();
