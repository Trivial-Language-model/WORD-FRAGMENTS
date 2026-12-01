import { ALL, difficulties } from './cards.js';
import { normalizeRules, specialTypes } from './special.js';

export const stages = {
  hiragana: 'ひらがな',
  katakana: 'カタカナ',
  kanji: '漢字',
  mixed: '複合',
  endless: 'エンドレス',
};

export const CLEAR_TARGET = 15;

function shuffled(words, random) {
  const deck = [...new Set(words)];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export class Game {
  constructor(settings, words, random = Math.random) {
    this.settings = settings;
    this.random = random;
    this.rules = difficulties[settings.difficulty];
    this.endless = settings.stage === 'endless';
    this.deck = shuffled(words, random);
    this.lives = this.endless ? 1 : settings.lives;
    this.hand = Array.from({ length: 3 }, () => this.drawCard());
    this.index = -1;
    this.round = 0;
    this.correct = 0;
    this.correctTime = 0;
    this.cardsUsed = 0;
    this.phase = 'idle';
    this.options = normalizeRules(settings.options);
    this.specialPool = this.options.special ? specialTypes.filter(type => this.options.enabled[type]) : [];
    this.specialCounts = Object.fromEntries(specialTypes.map(type => [type, 0]));
    this.bonusCount = 0;
    this.specialCard = null;
    this.bonusPending = false;
    this.bonusActive = false;
    this.bonusEarned = [];
  }

  drawCard() {
    const { pool } = this.rules;
    return pool[Math.floor(this.random() * pool.length)];
  }

  next() {
    if (this.phase === 'idle' || (this.phase === 'feedback' && !this.finished)) {
      this.prepare(this.bonusPending);
      this.round++;
      if (!this.specialCard && this.specialPool.length) {
        const type = this.pick(this.specialPool);
        this.specialCard = { type, mask: type === 'LINE' ? this.pick([7, 56, 448]) : 0 };
      }
    }
  }

  prepare(bonus) {
    this.word = this.deck[++this.index];
    this.bonusActive = bonus;
    this.bonusPending = false;
    this.bonusEarned = [];
    this.tiles = Array.from(this.word, character => ({ character, mask: 0, capacity: 2 }));
    this.selected = null;
    this.freeze = null;
    this.phase = 'ready';
  }

  pick(values) {
    return values[Math.floor(this.random() * values.length)];
  }

  start(now) {
    if (this.phase !== 'ready') return;
    this.revealBonus();
    this.started = now;
    this.deadline = now + this.rules.seconds * 1000;
    this.phase = 'playing';
  }

  revealBonus() {
    if (this.phase !== 'ready' || !this.bonusActive || this.tiles[0].mask) return;
    const pool = this.rules.bonus;
    for (const tile of this.tiles) tile.mask = pool[Math.floor(this.random() * pool.length)];
  }

  get finished() {
    return this.lives === 0 || (this.endless ? this.index + 1 === this.deck.length : this.correct === CLEAR_TARGET);
  }

  isFrozen(now) {
    return this.freeze !== null && now < this.freeze.end;
  }

  remaining(now) {
    return Math.max(0, this.deadline - (this.isFrozen(now) ? this.freeze.end : now));
  }

  canSpecial(index) {
    if (this.phase !== 'playing' || !this.specialCard) return false;
    switch (this.specialCard.type) {
      case 'CHANGE': return this.index + 1 < this.deck.length;
      case 'BURST': return this.tiles.some(tile => tile.capacity > 0 && Number.isFinite(tile.capacity));
      case 'LINE': return index === undefined || this.tiles[index].capacity > 0;
      default: return true;
    }
  }

  useSpecial(now, index) {
    if (!this.canSpecial(index) || now >= this.deadline) return null;
    const card = this.specialCard;
    if ((card.type === 'LINE' || card.type === 'RECOVERY') && index === undefined) return null;
    this.specialCard = null;
    this.specialCounts[card.type]++;
    this.selected = null;
    if (card.type === 'LINE') this.tiles[index].capacity--;
    if (card.type === 'RECOVERY') this.tiles[index].capacity = Infinity;
    if (card.type === 'TIME') {
      this.freeze = { start: now, end: now + 3000 };
      this.deadline += 3000;
    }
    if (card.type === 'CHANGE') this.prepare(false);
    return card;
  }

  burstCard() {
    if (this.phase !== 'playing') return null;
    const targets = this.tiles.flatMap((tile, index) =>
      tile.capacity > 0 && Number.isFinite(tile.capacity) ? [index] : []);
    if (!targets.length) return null;
    const slot = this.pick([0, 1, 2]);
    const index = this.pick(targets);
    return { index, slot, mask: this.use(index, slot) };
  }

  select(index) {
    if (this.phase !== 'playing') return;
    this.selected = this.selected === index ? null : index;
  }

  use(index, slot = this.selected) {
    const tile = this.tiles[index];
    if (this.phase !== 'playing' || slot === null || tile.capacity === 0) return false;
    const card = this.hand[slot];
    tile.capacity--;
    this.cardsUsed++;
    this.hand[slot] = this.drawCard();
    this.selected = null;
    return card;
  }

  expire(now) {
    if (this.phase !== 'playing' || now < this.deadline) return false;
    return this.resolve('timeout', this.deadline);
  }

  answer(value, now) {
    if (this.expire(now)) return 'timeout';
    const text = value.trim().normalize('NFC');
    if (!text || this.phase !== 'playing') return null;
    if (text !== this.word) return 'retry';
    this.resolve('correct', now);
    return 'correct';
  }

  resolve(outcome, now) {
    if (this.phase !== 'playing') return false;
    this.phase = 'feedback';
    this.outcome = outcome;
    this.stopped = now;
    this.selected = null;
    if (outcome === 'correct') {
      this.correct++;
      this.correctTime += this.rules.seconds * 1000 - this.remaining(now);
      if (this.options.bonus) {
        this.bonusEarned = this.tiles.flatMap((tile, index) => tile.mask === 0 ? [index] : []);
        if (this.bonusEarned.length) this.bonusCount++;
      }
      this.bonusPending = !this.finished && this.bonusEarned.length > 0;
    } else {
      this.lives--;
    }
    if (this.finished) {
      this.bonusPending = false;
      this.specialCard = null;
    }
    this.tiles.forEach(tile => { tile.mask = ALL; });
    return true;
  }

  result() {
    return {
      correct: this.correct,
      average: this.correct ? this.correctTime / this.correct / 1000 : null,
      cards: this.cardsUsed,
      specialTotal: Object.values(this.specialCounts).reduce((sum, count) => sum + count, 0),
      specialCounts: { ...this.specialCounts },
      bonusCount: this.bonusCount,
    };
  }
}
