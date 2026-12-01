export const ALL = 511;
export const cells = (mask) => Array.from({ length: 9 }, (_, i) => i).filter(i => mask & (1 << i));

const patterns = Array.from({ length: ALL - 1 }, (_, i) => i + 1)
  .map(mask => ({ mask, count: cells(mask).length }));

export const difficulties = Object.freeze({
  EASY: { seconds: 18, pool: pool(7), bonus: exact(5) },
  NORMAL: { seconds: 14, pool: pool(5), bonus: exact(4) },
  HARD: { seconds: 10, pool: pool(3), bonus: exact(3) },
});

function pool(limit) {
  return patterns.filter(({ count }) => count <= limit).map(({ mask }) => mask);
}

function exact(count) {
  return patterns.filter(pattern => pattern.count === count).map(({ mask }) => mask);
}
