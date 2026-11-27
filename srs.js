const KEY = 'noi-trung-v2';
const OLD_KEYS = ['noi-trung-v1'];
// Khoảng ôn theo bậc 1..6 (ngày)
export const INTERVALS = [1, 3, 7, 14, 30, 60];
export const SPEAK_FROM = 3;
export const NEW_PER_DAY = 4;
export const REVIEW_CAP = 30;

export function today(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shuffle(list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const empty = () => ({ cards: {}, log: {} });

export function isValid(s) {
  if (!s || typeof s.cards !== 'object' || typeof s.log !== 'object' || !s.cards || !s.log) return false;
  return Object.values(s.cards).every((c) => c && Number.isInteger(c.level)
      && c.level >= 1 && c.level <= INTERVALS.length && typeof c.due === 'string')
    && Object.values(s.log).every((d) => d && Number.isFinite(d.new) && Number.isFinite(d.done));
}

export function load() {
  try {
    OLD_KEYS.forEach((k) => localStorage.removeItem(k));
    const s = JSON.parse(localStorage.getItem(KEY));
    return isValid(s) ? s : empty();
  } catch {
    return empty();
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function reset() {
  const state = empty();
  return { state, saved: save(state) };
}

export const cardType = (state, id) => ((state.cards[id]?.level ?? 0) >= SPEAK_FROM ? 'speak' : 'listen');

export function dueIds(state, sentences) {
  return sentences
    .map((s) => s.id)
    .filter((id) => state.cards[id] && state.cards[id].due <= today())
    .sort((a, b) => state.cards[a].due.localeCompare(state.cards[b].due));
}

export function buildQueue(state, sentences) {
  const due = dueIds(state, sentences);
  // Nợ nhiều thì bớt câu mới để buổi học không phình quá 15 phút
  const limit = due.length >= REVIEW_CAP ? 0 : due.length >= 20 ? 2 : NEW_PER_DAY;
  const room = Math.max(0, limit - (state.log[today()]?.new ?? 0));
  const fresh = sentences.filter((s) => !state.cards[s.id]).slice(0, room).map((s) => s.id);
  // Ôn cũ trước, xáo để nghe và nói xen kẽ
  return [...shuffle(due.slice(0, REVIEW_CAP)), ...fresh];
}

// outcome: 'again' | 'hard' | 'good'
export function grade(state, id, outcome) {
  const old = state.cards[id];
  const log = (state.log[today()] ??= { new: 0, done: 0 });
  if (!old) log.new += 1;
  log.done += 1;
  const level = old?.level ?? 0;
  const next = outcome === 'good' ? Math.min(level + 1, INTERVALS.length)
    : outcome === 'hard' ? Math.max(level, 1)
      : Math.max(level - 2, 1);
  state.cards[id] = { level: next, due: today(outcome === 'again' ? 1 : INTERVALS[next - 1]) };
}

export function streak(state) {
  let n = 0;
  let offset = state.log[today()]?.done ? 0 : -1;
  while (state.log[today(offset)]?.done) { n += 1; offset -= 1; }
  return n;
}
