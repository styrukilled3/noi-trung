const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let active = null;

export const supported = Boolean(Recognition);
export const isListening = () => active !== null;

const clean = (text) => [...text.replace(/[^\p{L}\p{N}]/gu, '')];

// So từng chữ theo chuỗi con chung dài nhất: thừa hoặc thiếu chữ không làm lệch cả câu
export function compare(target, heard) {
  const a = clean(target);
  const b = clean(heard);
  const lcs = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const hits = new Array(a.length).fill(false);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { hits[i] = true; i += 1; j += 1; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) i += 1;
    else j += 1;
  }
  // Chia theo chuỗi dài hơn để nói thừa chữ cũng bị trừ điểm
  const score = Math.round((100 * lcs[0][0]) / Math.max(a.length, b.length, 1));
  return { chars: a, hits, score, heard };
}

export function listen(onText, onError) {
  cancel();
  const rec = new Recognition();
  rec.lang = 'zh-CN';
  rec.interimResults = false;
  rec.continuous = false;
  let settled = false;
  const timeout = setTimeout(() => rec.stop(), 8000);
  const settle = (fn, value) => {
    if (settled || active !== rec) return;
    settled = true;
    active = null;
    clearTimeout(timeout);
    fn(value);
  };
  rec.onresult = (e) => settle(onText, e.results[0][0].transcript);
  rec.onerror = (e) => settle(onError, e.error);
  rec.onend = () => settle(onError, 'no-speech');
  active = rec;
  try {
    rec.start();
  } catch (e) {
    settle(onError, e.name);
  }
}

export const finish = () => active?.stop();

export function cancel() {
  const rec = active;
  active = null;
  rec?.abort();
}
