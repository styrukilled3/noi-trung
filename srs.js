const KEY = 'noi-trung-v1';
const INTERVALS = [1, 2, 4, 8, 16];
export const NEW_PER_DAY = 4;
export const REVIEW_CAP = 30;

export function today(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const empty = () => ({ cards: {}, log: {} });

export function isValid(s) {
  if (!s || typeof s.cards !== 'object' || typeof s.log !== 'object' || !s.cards || !s.log) return false;
  return Object.values(s.cards).every((c) => c && c.box >= 1 && c.box <= 5 && typeof c.due === 'string')
    && Object.values(s.log).every((d) => d && Number.isFinite(d.new) && Number.isFinite(d.done));
}

export function reset() {
  const state = empty();
  return { state, saved: save(state) };
}

export function load() {
  try {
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

const dayLog = (state) => (state.log[today()] ??= { new: 0, done: 0 });

export function dueKeys(state, sentences) {
  const keys = sentences.flatMap((s) => [`${s.id}:listen`, `${s.id}:speak`]);
  return keys
    .filter((k) => state.cards[k] && state.cards[k].due <= today())
    .sort((a, b) => state.cards[a].due.localeCompare(state.cards[b].due));
}

export function buildQueue(state, sentences) {
  const due = dueKeys(state, sentences);
  // Nợ nhiều thì bớt câu mới để buổi học không phình quá 15 phút
  const limit = due.length >= REVIEW_CAP ? 0 : due.length >= 20 ? 2 : NEW_PER_DAY;
  const room = Math.max(0, limit - (state.log[today()]?.new ?? 0));
  const fresh = sentences
    .filter((s) => !state.cards[`${s.id}:listen`])
    .slice(0, room)
    .map((s) => `${s.id}:listen`);
  return [...due.slice(0, REVIEW_CAP), ...fresh];
}

export function grade(state, key, ok) {
  const old = state.cards[key];
  const log = dayLog(state);
  const [id, mode] = key.split(':');
  if (!old && mode === 'listen') log.new += 1;
  log.done += 1;

  // Thẻ vừa quên trong hôm nay: trả lời đúng lại vẫn ở hộp 1
  const relearn = old?.lapsed === today();
  const box = ok ? (old && !relearn ? Math.min(old.box + 1, 5) : 1) : 1;
  state.cards[key] = {
    box,
    due: ok ? today(INTERVALS[box - 1]) : today(),
    ...(ok ? {} : { lapsed: today() }),
  };
  const speakKey = `${id}:speak`;
  if (mode === 'listen' && ok && !state.cards[speakKey]) {
    state.cards[speakKey] = { box: 1, due: today(1) };
  }
}

export function streak(state) {
  let n = 0;
  let offset = state.log[today()]?.done ? 0 : -1;
  while (state.log[today(offset)]?.done) { n += 1; offset -= 1; }
  return n;
}
