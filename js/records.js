import { specialAvailable } from "./special.js";

const KEY = 'mushikui-go.records.v1';

export function readRecords() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function saveRecord(settings, result) {
  try {
    const entry = {
      stage: settings.stage, difficulty: settings.difficulty,
      lives: settings.stage === 'endless' ? 1 : settings.lives,
      date: new Date().toISOString(), options: settings.options, ...result,
    };
    localStorage.setItem(KEY, JSON.stringify([entry, ...readRecords()]));
    return true;
  } catch {
    return false;
  }
}

export function matchingRecords(records, { stage, difficulty, lives, special, bonus }) {
  return records.filter(record =>
    (!stage || record.stage === stage) &&
    (!difficulty || record.difficulty === difficulty) &&
    (!lives || record.lives === Number(lives)) &&
    (!special || specialAvailable(record.options) === (special === "on")) &&
    (!bonus || record.options?.bonus === (bonus === "on")));
}

export function endlessRanks(records) {
  const groups = new Map();
  for (const record of records) {
    if (record.stage !== 'endless') continue;
    if (!groups.has(record.difficulty)) groups.set(record.difficulty, []);
    groups.get(record.difficulty).push(record);
  }
  const ranks = new Map();
  for (const group of groups.values()) {
    group.sort((a, b) => b.correct - a.correct);
    let rank = 1;
    group.forEach((entry, index) => {
      if (index && entry.correct !== group[index - 1].correct) rank = index + 1;
      ranks.set(entry, rank);
    });
  }
  return ranks;
}

export function resetRecords() {
  try {
    localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
