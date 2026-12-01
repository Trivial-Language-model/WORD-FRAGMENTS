import { cells, difficulties } from './cards.js';
import { Game, CLEAR_TARGET, stages } from './game.js';
import { drawTile } from './renderer.js';
import { matchingRecords, readRecords, saveRecord, endlessRanks, resetRecords } from './records.js';
import { audioSettings, setAudioSettings, unlockAudio, music, sound, pauseMusic } from './audio.js';
import { paintTunnel } from './tunnel.js';
import { breakTiles, refill, sendCard, stepEffects, stopEffects, lineFlash, recoveryFlash } from './effects.js';

import { readRules, saveRules, SPECIAL, specialTypes, specialAvailable } from './special.js';

const get = id => document.getElementById(id);
const answer = get('answer');
const advance = get('advance');
const screens = document.querySelectorAll('.screen');
const stageKeys = Object.keys(stages);
const difficultyKeys = Object.keys(difficulties);
const dateFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeStyle: 'short' });
const pools = new Map();
let game;
let timerFrame;
let nextTimer;
let retryNotice;
let bonusNotice;
let specialSelected = false;
let burstNext = null;
let specialNotice;
let rules = readRules();
let loading = false;
let composing = false;
let imeEnter = false;

function showScreen(name) {
  if (name === 'records') {
    clearRecordFilters();
    get('record-sort').value = 'date';
    paintRecords();
  }
  music(name === 'result' ? get('result').dataset.result : ['setup', 'play'].includes(name) ? name : 'title');
  document.body.classList.toggle('in-play', name === 'play');
  screens.forEach(screen => { screen.hidden = screen.id !== name; });
  window.scrollTo(0, 0);
  if (name !== 'play') {
    const heading = get(name).querySelector('h1, h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

document.addEventListener('click', event => {
  unlockAudio();
  const button = event.target.closest('button, a.button');
  if (!button || button.closest('#play')) return;
  sound(button.matches('[data-screen], a.button') ? 'menu' : 'confirm');
}, { capture: true });

for (const name of ['music', 'effects']) {
  const slider = get(`${name}-volume`);
  const output = get(`${name}-value`);
  slider.value = audioSettings[name];
  output.value = `${slider.value}%`;
  slider.addEventListener('input', () => {
    unlockAudio();
    setAudioSettings({ [name]: Number(slider.value) });
    output.value = `${slider.value}%`;
  });
  if (name === 'effects') slider.addEventListener('change', () => sound('confirm'));
}
const mute = get('mute-audio');
mute.checked = audioSettings.muted;
mute.addEventListener('change', () => setAudioSettings({ muted: mute.checked }));

document.querySelectorAll('[data-screen]').forEach(button => {
  button.addEventListener('click', () => showScreen(button.dataset.screen));
});

function radio(group, name, value, label, detail, checked) {
  const option = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  const title = document.createElement('strong');
  title.textContent = label;
  const subtitle = document.createElement('small');
  subtitle.textContent = detail;
  option.append(input, title, subtitle);
  if (name === 'stage') {
    option.dataset.stage = value;
    option.dataset.glyph = { hiragana: 'あ', katakana: 'カ', kanji: '漢', mixed: '混', endless: '∞' }[value];
  }
  get(group).append(option);
}

function setOptions(select, options, initial) {
  for (const [value, label] of options) select.add(new Option(label, value));
  select.value = initial;
}

const lifeOptions = Array.from({ length: 9 }, (_, i) => [i + 1, i + 1]);
const stageDetails = {
  hiragana: 'さいたま・かかし', katakana: 'スター・テレビ',
  kanji: '教官・水族館', mixed: '認証コード・消しゴム', endless: '全ジャンル・時間切れで終了',
};
for (const [key, label] of Object.entries(stages)) {
  radio('stage-options', 'stage', key, label, stageDetails[key], key === stageKeys[0]);
}
for (const [key, rule] of Object.entries(difficulties)) {
  radio('difficulty-options', 'difficulty', key, key,
    `${rule.seconds}秒 / 最大${cells(rule.pool.at(-1)).length}マス`, key === 'NORMAL');
}

setOptions(get('lives'), lifeOptions, 3);
const allOption = ['', 'すべて'];
setOptions(get('record-lives'), [allOption, ...lifeOptions], '');
setOptions(get('record-stage'), [allOption, ...Object.entries(stages)], '');
setOptions(get('record-difficulty'), [allOption, ...difficultyKeys.map(key => [key, key])], '');

function syncLives(select, endless) {
  if (endless && !select.disabled) select.dataset.previous = select.value;
  if (!endless && select.disabled) select.value = select.dataset.previous || '3';
  if (endless) select.value = 1;
  select.disabled = endless;
}

const setup = get('setup-form');
get('rule-bonus').checked = rules.bonus;
get('rule-special').checked = rules.special;
const typeControls = specialTypes.map(type => {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = rules.enabled[type];
  input.disabled = !rules.special;
  label.append(input, type);
  get('rule-types').append(label);
  return input;
});
get('rule-types').closest('fieldset').addEventListener('change', () => {
  rules = {
    bonus: get('rule-bonus').checked,
    special: get('rule-special').checked,
    enabled: Object.fromEntries(specialTypes.map((type, index) => [type, typeControls[index].checked])),
  };
  typeControls.forEach(input => { input.disabled = !rules.special; });
  saveRules(rules);
});
setup.addEventListener('change', () => {
  syncLives(get('lives'), setup.elements.stage.value === 'endless');
  sound('menu');
});
setup.addEventListener('submit', event => {
  event.preventDefault();
  launch({
    stage: setup.elements.stage.value,
    difficulty: setup.elements.difficulty.value,
    lives: Number(get('lives').value),
    options: rules,
  });
});
get('retry').addEventListener('click', () => launch(game.settings));

async function loadWords(stage) {
  if (stage === 'endless') {
    const lists = await Promise.all(stageKeys.filter(key => key !== 'endless').map(loadWords));
    return lists.flat();
  }
  if (pools.has(stage)) return pools.get(stage);
  const response = await fetch(`data/${stage}.json`);
  if (!response.ok) throw new Error('Word data unavailable');
  const list = await response.json();
  if (!Array.isArray(list) || list.some(word => typeof word !== 'string' || !word)) {
    throw new Error('Invalid word data');
  }
  const words = [...new Set(list.map(word => word.normalize('NFC')))];
  if (words.length < CLEAR_TARGET) throw new Error('Word data incomplete');
  pools.set(stage, words);
  return words;
}

async function launch(settings) {
  if (loading) return;
  loading = true;
  const message = get('result').hidden ? get('setup-status') : get('result-status');
  message.hidden = false;
  message.textContent = '問題を読み込んでいます…';
  const activeScreen = document.querySelector('.screen:not([hidden])');
  get('start').disabled = get('retry').disabled = true;
  try {
    const words = await loadWords(settings.stage);
    if (activeScreen.hidden) return;
    if (settings.stage !== 'endless' && words.length < (CLEAR_TARGET + settings.lives - 1) * (settings.options?.special && settings.options.enabled.CHANGE ? 2 : 1)) {
      throw new Error('Word data incomplete');
    }
    game = new Game(settings, words);
    message.textContent = '';
    showScreen('play');
    beginQuestion();
  } catch {
    message.textContent = '単語データを読み込めませんでした。ローカルサーバーで開いて再試行してください。';
  } finally {
    loading = false;
    get('start').disabled = get('retry').disabled = false;
  }
}

const handButtons = Array.from({ length: 3 }, (_, index) => {
  const card = get('card-template').content.firstElementChild.cloneNode(true);
  card.addEventListener('click', () => {
    if (!stillPlaying()) return;
    specialSelected = false;
    game.select(index);
    sound('select');
    paintHand();
    answer.focus({ preventScroll: true });
  });
  get('hand').append(card);
  return card;
});

function paintHand() {
  handButtons.forEach((button, index) => {
    const active = cells(game.hand[index]);
    button.querySelectorAll('.card-grid i').forEach((cell, i) => {
      cell.classList.toggle('active', active.includes(i));
    });
    button.querySelector('.card-label').textContent = `${active.length}マス`;
    button.setAttribute('aria-label', `カード${index + 1}、有効マス ${active.map(i => i + 1).join('・')}`);
    button.setAttribute('aria-pressed', game.selected === index);
    button.disabled = game.phase !== 'playing';
  });
  paintSpecial();
}

function paintTile(button, tile, index) {
  drawTile(button.querySelector('canvas'), tile.character, tile.mask);
  button.querySelectorAll('.capacity i').forEach((light, i) => {
    light.classList.toggle('active', i < tile.capacity);
  });
  button.classList.toggle('spent', tile.capacity === 0);
  button.classList.toggle('unlimited', tile.capacity === Infinity);
  const locked = game.phase !== 'playing' || tile.capacity === 0 && !(specialSelected && game.specialCard?.type === 'RECOVERY');
  button.setAttribute('aria-disabled', locked);
  button.disabled = game.phase !== 'playing';
  button.setAttribute('aria-label', game.phase === 'feedback' ? tile.character :
    `${index + 1}文字目、カード残り${tile.capacity === Infinity ? '無限' : tile.capacity + '枚'}`);
}

function showCounts() {
  const { stage, difficulty } = game.settings;
  get('stage-name').textContent = stages[stage];
  get('difficulty-name').textContent = difficulty;
  get('play').dataset.stage = stage;
  get('question-no').textContent = game.round;
  get('correct-no').textContent = formatCorrect(game.correct, stage);
  get('clear-track').style.visibility = game.endless ? 'hidden' : '';
  get('clear-bar').value = game.correct;
  get('life-no').textContent = game.lives;
}

const defaultHint = 'カードを選んでから、公開したい文字を選びます。';

function paintSpecial() {
  const slot = get('special-slot');
  const button = get('special-card');
  const card = game.specialCard;
  const type = card?.type;
  slot.hidden = game.specialPool.length === 0;
  button.dataset.type = type ?? '';
  button.setAttribute('aria-pressed', specialSelected);
  button.disabled = !game.canSpecial();
  const row = type === 'LINE' ? ({ 7: '上段', 56: '中段', 448: '下段' })[card.mask] : '';
  get('special-icon').textContent = type ? SPECIAL[type].icon : '—';
  get('special-name').textContent = type ?? '使用済み';
  button.dataset.row = row;
  button.title = type ? [row, SPECIAL[type].detail].filter(Boolean).join('：') : '使用済み';
  button.setAttribute('aria-label', type ? [type, row, SPECIAL[type].detail].filter(Boolean).join('。') : '特殊カード使用済み');
  get('play-hint').textContent = specialSelected && type ? button.title : defaultHint;
  const tiles = get('tiles');
  tiles.classList.toggle('targeting', game.selected !== null || specialSelected);
  tiles.classList.toggle('targeting-recovery', specialSelected && type === 'RECOVERY');
  if (game.phase === 'playing') {
    Array.from(tiles.children).forEach((tile, index) => {
      tile.setAttribute('aria-disabled', game.tiles[index].capacity === 0 && !tiles.classList.contains('targeting-recovery'));
    });
  }
}

get('special-card').addEventListener('click', () => {
  if (!stillPlaying() || !game.canSpecial()) return;
  const { type } = game.specialCard;
  if (type === 'LINE' || type === 'RECOVERY') {
    game.selected = null;
    specialSelected = !specialSelected;
    sound('select');
    paintHand();
  } else {
    activateSpecial();
  }
  if (!answer.disabled) answer.focus({ preventScroll: true });
});

function specialBanner(text, type, duration) {
  const banner = get('special-banner');
  clearTimeout(specialNotice);
  banner.textContent = text;
  banner.dataset.type = type;
  banner.hidden = false;
  if (duration) specialNotice = setTimeout(() => { banner.hidden = true; }, duration);
}

function setFrozen(frozen) {
  get('arena').dataset.frozen = frozen;
  get('play').classList.toggle('time-frozen', frozen);
  pauseMusic(frozen);
  if (!frozen && get('special-banner').dataset.type === 'TIME') get('special-banner').hidden = true;
}

function playCardFlight({ index, slot, mask }, burst = false) {
  const tile = game.tiles[index];
  const button = get('tiles').children[index];
  const source = handButtons[slot];
  sound('fly');
  sendCard(source, button.querySelector('.tile-face'), mask, () => {
    sound('hit');
    tile.mask |= mask;
    paintTile(button, tile, index);
  }, burst ? 'orange' : '');
  paintTile(button, tile, index);
  paintHand();
  sound('refill', .045);
  refill(source, button.querySelectorAll('.capacity i')[tile.capacity]);
}

function activateSpecial(index) {
  const now = performance.now();
  const used = game.useSpecial(now, index);
  if (!used) return;
  specialSelected = false;
  const tiles = get('tiles');
  const button = tiles.children[index];
  switch (used.type) {
    case 'LINE':
      sound('fly');
      sendCard(get('special-card'), button.querySelector('.tile-face'), used.mask, () => {
        sound('line');
        game.tiles.forEach((tile, i) => {
          tile.mask |= used.mask;
          paintTile(tiles.children[i], tile, i);
        });
        lineFlash(tiles, used.mask);
      }, 'blue');
      paintTile(button, game.tiles[index], index);
      break;
    case 'RECOVERY':
      sound('recovery');
      paintTile(button, game.tiles[index], index);
      recoveryFlash(button);
      break;
    case 'TIME':
      sound('time');
      paintTimer(now);
      setFrozen(true);
      specialBanner('TIME STOP', used.type);
      break;
    case 'CHANGE':
      cancelAnimationFrame(timerFrame);
      stopEffects();
      breakTiles(tiles, [], 'purple');
      sound('change');
      specialBanner('QUESTION CHANGE', used.type);
      beginQuestion(true);
      return;
    case 'BURST':
      sound('burst');
      specialBanner('CARD BURST', used.type, 1100);
      burstNext = now;
      break;
  }
  paintHand();
}

function beginQuestion(changed = false) {
  if (!changed) stopEffects();
  clearTimeout(specialNotice);
  specialSelected = false;
  burstNext = null;
  setFrozen(false);
  if (!changed) get('special-banner').hidden = true;
  clearTimeout(bonusNotice);
  get('bonus-banner').hidden = true;
  if (!changed) game.next();
  composing = imeEnter = false;
  answer.value = '';
  answer.disabled = get('submit').disabled = true;
  advance.hidden = true;
  clearTimeout(retryNotice);
  get('feedback').textContent = '';
  const arena = get('arena');
  arena.dataset.outcome = 'charge';
  arena.dataset.bonus = game.bonusActive ? 'active' : '';
  const tiles = get('tiles');
  tiles.classList.remove('targeting');
  tiles.style.setProperty('--tile-count', game.tiles.length);
  tiles.replaceChildren(...game.tiles.map((tile, index) => {
    const button = get('tile-template').content.firstElementChild.cloneNode(true);
    paintTile(button, tile, index);
    button.addEventListener('click', () => {
      if (!stillPlaying()) return;
      if (specialSelected) activateSpecial(index);
      else {
        const slot = game.selected;
        const mask = game.use(index);
        if (mask) playCardFlight({ index, slot, mask });
      }
      answer.focus({ preventScroll: true });
    });
    return button;
  }));
  showCounts();
  paintHand();
  const duration = game.rules.seconds * 1000;
  paintClock(duration);
  const started = performance.now();
  let chargeCue = false;
  let appearCue = false;
  function chargeFrame(now) {
    const energy = Math.max(0, Math.min(1, (now - started) / (game.bonusActive ? 1100 : 1000)));
    if (!chargeCue && energy >= .3) {
      chargeCue = true;
      if (energy < .82) sound(game.bonusActive ? 'bonusCharge' : 'charge');
    }
    if (!appearCue && energy >= .9) {
      appearCue = true;
      sound(game.bonusActive ? 'bonusOpen' : 'appear');
      if (game.bonusActive) {
        game.revealBonus();
        Array.from(tiles.children).forEach((button, index) => paintTile(button, game.tiles[index], index));
        arena.dataset.bonus = 'sweep';
      }
    }
    if (energy < 1) {
      tiles.style.setProperty('--formation', Math.max(0, Math.min(1, (energy - .70) / .20)));
      tiles.style.setProperty('--approach', '.58');
      paintTunnel(0, duration, changed ? 'change-charge' : game.bonusActive ? 'bonus-charge' : 'charge', energy);
      timerFrame = requestAnimationFrame(chargeFrame);
      return;
    }
    arena.dataset.outcome = '';
    if (changed) get('special-banner').hidden = true;
    arena.dataset.bonus = '';
    game.start(performance.now());
    for (const [index, button] of Array.from(tiles.children).entries()) paintTile(button, game.tiles[index], index);
    paintHand();
    answer.disabled = get('submit').disabled = false;
    answer.focus({ preventScroll: true });
    tick();
  }
  chargeFrame(started);
}

function paintClock(remaining) {
  get('time-number').textContent = `${(remaining / 1000).toFixed(1)} 秒`;
  get('time-bar').max = game.rules.seconds * 1000;
  get('time-bar').value = remaining;
  get('timer').classList.toggle('urgent', remaining <= 4000);
}

function paintTimer(now) {
  const remaining = game.remaining(now);
  paintClock(remaining);
  const duration = game.rules.seconds * 1000;
  const elapsed = duration - remaining;
  const approach = .58 + .42 * (elapsed / duration) ** 1.55;
  get('tiles').style.setProperty('--approach', approach);
  paintTunnel(elapsed, duration, game.phase === 'feedback' ? game.outcome : '');
}

function tick() {
  if (!stillPlaying()) return;
  const now = performance.now();
  const frozen = game.isFrozen(now);
  if (!frozen && get('arena').dataset.frozen === 'true') {
    setFrozen(false);
    sound('resume');
  }
  if (!frozen) paintTimer(now);
  if (burstNext !== null && now >= burstNext) {
    const card = game.burstCard();
    if (card) playCardFlight(card, true);
    burstNext = card ? now + 36 : null;
  }
  stepEffects(now);
  timerFrame = requestAnimationFrame(tick);
}

function stillPlaying() {
  const now = performance.now();
  if (game.expire(now)) showFeedback();
  return game.phase === 'playing';
}

answer.addEventListener('compositionstart', () => { composing = true; });
answer.addEventListener('compositionend', () => { composing = false; });
answer.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  imeEnter = event.isComposing || composing || event.keyCode === 229;
  if (imeEnter) return;
  event.preventDefault();
  if (!event.repeat) submitAnswer();
});
answer.addEventListener('keyup', event => {
  if (event.key === 'Enter' && !composing) imeEnter = false;
});

get('answer-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!composing && (!imeEnter || event.submitter?.id === 'submit' && document.activeElement === event.submitter)) {
    submitAnswer();
  }
});

function submitAnswer() {
  if (!stillPlaying()) return;
  const outcome = game.answer(answer.value, performance.now());
  if (outcome === 'retry') {
    sound('retry');
    const feedback = get('feedback');
    feedback.dataset.outcome = 'retry';
    feedback.textContent = '不正解。もう一度！';
    answer.value = '';
    answer.focus({ preventScroll: true });
    clearTimeout(retryNotice);
    retryNotice = setTimeout(() => { feedback.textContent = ''; }, 900);
  } else if (outcome) {
    showFeedback();
  }
}

function showFeedback() {
  cancelAnimationFrame(timerFrame);
  stopEffects();
  burstNext = null;
  specialSelected = false;
  setFrozen(false);
  clearTimeout(specialNotice);
  get('special-banner').hidden = true;
  clearTimeout(retryNotice);
  get('arena').dataset.outcome = game.outcome;
  paintTimer(game.stopped);
  answer.disabled = get('submit').disabled = true;
  const tiles = get('tiles');
  tiles.classList.remove('targeting');
  game.tiles.forEach((tile, index) => paintTile(tiles.children[index], tile, index));
  paintHand();
  showCounts();
  const feedback = get('feedback');
  feedback.dataset.outcome = game.outcome;
  if (game.outcome === 'correct') {
    sound('correct');
    const gold = game.bonusEarned;
    breakTiles(tiles, gold);
    if (gold.length) {
      get('arena').dataset.bonus = 'earned';
      get('bonus-detail').textContent = game.finished
        ? '最終問題で達成しました。'
        : '次の問題では全文字が部分公開されます。';
      bonusNotice = setTimeout(() => {
        get('bonus-banner').hidden = false;
        sound('bonusEarn');
      }, 390);
    }
    feedback.textContent = `正解　${game.word}`;
    nextTimer = setTimeout(continueGame, 2000);
  } else {
    sound('timeout');
    sound('life', .13);
    feedback.textContent = `時間切れ　正解は「${game.word}」`;
    advance.textContent = game.finished ? 'リザルトへ' : '次へ';
    advance.hidden = false;
  }
}

advance.addEventListener('keydown', event => {
  if (event.key === 'Enter') event.preventDefault();
});
advance.addEventListener('click', () => {
  sound('confirm');
  continueGame();
});

function continueGame() {
  clearTimeout(nextTimer);
  if (game.phase !== 'feedback') return;
  if (game.finished) finish();
  else beginQuestion();
}

const formatAverage = average => average === null ? '―' : `${average.toFixed(2)} 秒`;
const formatCorrect = (score, stage) => stage === 'endless' ? String(score) : `${score} / ${CLEAR_TARGET}`;

function finish() {
  game.phase = 'result';
  const result = game.result();
  const saved = saveRecord(game.settings, result);
  const { stage, difficulty } = game.settings;
  const outcome = game.lives === 0 ? 'ゲーム終了' : game.endless ? '完全クリア' : 'ステージクリア';
  get('result').dataset.result = game.lives === 0 ? 'loss' : 'clear';
  get('result-context').textContent = `${stages[stage]} / ${difficulty} / ${outcome}`;
  get('result-correct').textContent = formatCorrect(result.correct, stage);
  get('result-average').textContent = formatAverage(result.average);
  get('result-cards').textContent = `${result.cards} 枚`;
  get('result-special').textContent = `${result.specialTotal} 枚`;
  get('result-bonus').textContent = `${result.bonusCount} 回`;
  get('result-breakdown').replaceChildren(...specialTypes.map(type => {
    const group = document.createElement('div');
    const name = document.createElement('dt');
    const count = document.createElement('dd');
    name.textContent = type;
    count.textContent = `${result.specialCounts[type]} 枚`;
    group.append(name, count);
    return group;
  }));
  const status = get('result-status');
  status.hidden = saved;
  status.textContent = saved ? '' : 'このブラウザでは記録を保存できませんでした。';
  showScreen('result');
  sound(get('result').dataset.result);
}

for (const id of ['record-special', 'record-bonus']) {
  setOptions(get(id), [allOption, ['on', 'ON'], ['off', 'OFF']], '');
}
const recordFilters = ['record-stage', 'record-difficulty', 'record-lives', 'record-special', 'record-bonus'];
for (const id of [...recordFilters, 'record-sort']) get(id).addEventListener('change', paintRecords);

function clearRecordFilters() {
  for (const id of recordFilters) get(id).value = '';
}

get('record-clear').addEventListener('click', () => {
  clearRecordFilters();
  paintRecords();
});

function paintRecords() {
  const [stage, difficulty, lives, special, bonus] = recordFilters.map(id => get(id).value);
  const saved = readRecords();
  const ranks = endlessRanks(saved);
  const records = matchingRecords(saved, { stage, difficulty, lives, special, bonus });
  const newest = (a, b) => Date.parse(b.date) - Date.parse(a.date);
  const compare = {
    date: newest,
    correct: (a, b) => b.correct - a.correct,
    average: (a, b) => (a.average ?? Infinity) - (b.average ?? Infinity),
    cards: (a, b) => a.cards - b.cards,
  }[get('record-sort').value];
  records.sort((a, b) => compare(a, b) || newest(a, b));
  const showRank = records.some(entry => entry.stage === 'endless');
  get('rank-head').hidden = !showRank;
  get('record-table').hidden = records.length === 0;
  const highest = records.reduce((max, entry) => Math.max(max, entry.correct), 0);
  get('record-summary').textContent = records.length
    ? `${records.length}件　最高正解数 ${highest}`
    : 'この条件のプレイ記録はありません。';
  const rows = document.createDocumentFragment();
  for (const entry of records) {
    const row = document.createElement('tr');
    const values = [dateFormat.format(new Date(entry.date)), stages[entry.stage], entry.difficulty, entry.lives,
      formatCorrect(entry.correct, entry.stage), formatAverage(entry.average), `${entry.cards} 枚`,
      entry.specialTotal == null ? '未記録' : `${entry.specialTotal} 枚`,
      entry.bonusCount == null ? '未記録' : `${entry.bonusCount} 回`,
      entry.options ? `特殊 ${specialAvailable(entry.options) ? 'ON' : 'OFF'} / ボーナス ${entry.options.bonus ? 'ON' : 'OFF'}` : '未記録'];
    if (showRank) values.unshift(ranks.get(entry) ?? '―');
    for (const value of values) row.insertCell().textContent = value;
    const first = Number(showRank);
    row.cells[first + 1].dataset.stage = entry.stage;
    row.cells[first + 2].dataset.difficulty = entry.difficulty;
    rows.append(row);
  }
  get('record-body').replaceChildren(rows);
}

const resetDialog = get('reset-dialog');
get('record-reset').addEventListener('click', () => {
  resetDialog.returnValue = 'cancel';
  resetDialog.showModal();
});
resetDialog.addEventListener('close', () => {
  if (resetDialog.returnValue !== 'reset') return;
  if (resetRecords()) paintRecords();
  else get('record-summary').textContent = '記録を削除できませんでした。';
});
