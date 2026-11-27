const player = new Audio();
let manifest = {};
let recorder = null;
let take = null;
let session = 0;

export async function loadManifest() {
  try {
    const res = await fetch('audio/manifest.json', { cache: 'no-cache' });
    if (res.ok) manifest = await res.json();
  } catch { /* chưa có mp3 thì dùng giọng máy */ }
}

export function stop() {
  player.onended = player.onerror = null;
  player.pause();
  window.speechSynthesis?.cancel();
}

function playUrl(url, rate, onEnd, onError, onAbort) {
  stop();
  player.src = url;
  player.defaultPlaybackRate = player.playbackRate = rate;
  player.onended = onEnd;
  player.onerror = onError;
  // Lỗi tải file đã có onerror lo; ở đây chỉ xử lý trường hợp trình duyệt chặn phát
  player.play().catch((e) => e.name === 'NotAllowedError' && onAbort());
}

function speak(text, rate, onEnd, onError, onAbort) {
  stop();
  if (!window.speechSynthesis) { onError(); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === 'zh-CN') ?? null;
  u.rate = rate;
  u.onend = onEnd;
  u.onerror = (e) => (['canceled', 'interrupted'].includes(e.error) ? onAbort() : onError());
  speechSynthesis.speak(u);
}

export function playSentence(s, rate, onEnd, onError, onAbort) {
  const fallback = () => speak(s.zh, rate, onEnd, onError, onAbort);
  if (manifest[s.id] === s.zh) playUrl(`audio/${s.id}.mp3`, rate, onEnd, fallback, onAbort);
  else fallback();
}

export const hasTake = () => take !== null;
export const isRecording = () => recorder?.state === 'recording';
export const playTake = (onEnd, onError) => take && playUrl(take, 1, onEnd, onError, onEnd);
export const stopRecording = () => isRecording() && recorder.stop();

export function discardTake() {
  session += 1;
  stopRecording();
  if (take) URL.revokeObjectURL(take);
  take = null;
}

export async function startRecording(onDone) {
  discardTake();
  stop();
  const mine = session;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  if (mine !== session) { release(); return false; }
  const chunks = [];
  const rec = new MediaRecorder(stream);
  const timeout = setTimeout(() => rec.state === 'recording' && rec.stop(), 10000);
  rec.ondataavailable = (e) => chunks.push(e.data);
  rec.onstop = () => {
    clearTimeout(timeout);
    release();
    if (mine !== session) return;
    take = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }));
    onDone();
  };
  rec.start();
  recorder = rec;
  return true;
}
