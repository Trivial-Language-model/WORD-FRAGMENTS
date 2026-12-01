export const SPECIAL = {
  LINE: { icon: '━', detail: '指定した横一列を全文字に公開します。対象文字だけ容量を1消費します。' },
  RECOVERY: { icon: '∞', detail: '対象文字のカード容量をこの問題中だけ無限にします。' },
  TIME: { icon: 'Ⅱ', detail: '3秒間、制限時間と背景、BGMを停止します。' },
  CHANGE: { icon: '↻', detail: '未出題の単語に入れ替え、制限時間を初期値に戻します。' },
  BURST: { icon: '✦', detail: '通常カードを連続使用し、残っている容量を使い切ります。' },
};

export const specialTypes = Object.keys(SPECIAL);
const key = 'mushikui-go.rules.v1';

export function normalizeRules(settings) {
  return {
    bonus: settings?.bonus !== false,
    special: settings?.special !== false,
    enabled: Object.fromEntries(specialTypes.map(type => [type, settings?.enabled?.[type] !== false])),
  };
}

export function readRules() {
  try {
    return normalizeRules(JSON.parse(localStorage.getItem(key)));
  } catch {
    return normalizeRules();
  }
}

export function saveRules(rules) {
  try { localStorage.setItem(key, JSON.stringify(rules)); } catch { /* Session settings still apply. */ }
}

export function specialAvailable(options) {
  if (typeof options?.special !== 'boolean') return undefined;
  return options.special && (!options.enabled || specialTypes.some(type => options.enabled[type] === true));
}
