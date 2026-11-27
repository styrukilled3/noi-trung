import * as srs from './srs.js';
import * as audio from './audio.js';
import * as speech from './speech.js';

const $ = (id) => document.getElementById(id);
const TICKS = 48;

let sentences = [];
let state = srs.load();
let queue = [];
let total = 0;
let cleared = 0;
let revealed = false;
let options = null;
let picked = null;
let heard = false;
let result = null;
let micFailed = false;
let tab = 'study';
let notice = '';
let day = srs.today();
let rate = 1;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, onClick, ghost = false) {
  const b = el('button', ghost ? 'pill ghost' : 'pill', label);
  b.addEventListener('click', onClick);
  return b;
}

function drawTicks() {
  const ns = 'http://www.w3.org/2000/svg';
  for (let i = 0; i < TICKS; i += 1) {
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', 100);
    line.setAttribute('x2', 100);
    line.setAttribute('y1', 8);
    line.setAttribute('y2', 22);
    line.setAttribute('transform', `rotate(${(360 / TICKS) * i} 100 100)`);
    line.style.setProperty('--i', i);
    $('ticks').append(line);
  }
}

function setDial(ratio, value, label) {
  [...$('ticks').children].forEach((t, i) => t.classList.toggle('on', i < Math.round(ratio * TICKS)));
  $('dialValue').textContent = value;
  $('dialLabel').textContent = label;
}

const current = () => {
  if (!queue.length) return null;
  const [id, mode] = queue[0].split(':');
  return { key: queue[0], mode, s: sentences.find((x) => x.id === id) };
};

const dialIdle = () => $('dial').classList.remove('playing', 'recording');

function fail(message) {
  dialIdle();
  notice = message;
  render();
}

function play() {
  const c = current();
  if (!c || audio.isRecording() || speech.isListening()) return;
  dialIdle();
  $('dial').classList.add('playing');
  const done = () => {
    dialIdle();
    // Chỉ mở đáp án khi đúng thẻ đó phát hết câu
    if (current() === null || current().key !== c.key || heard) return;
    heard = true;
    if (c.mode === 'listen' && !revealed && tab === 'study') render();
  };
  audio.playSentence(c.s, rate, done, () => fail('Máy không phát được giọng tiếng Trung. Chạy workflow tạo mp3.'), dialIdle);
}

async function toggleRecord() {
  if (audio.isRecording()) { audio.stopRecording(); return; }
  notice = '';
  try {
    const started = await audio.startRecording(() => { dialIdle(); render(); });
    if (!started) return;
    dialIdle();
    $('dial').classList.add('recording');
    render();
  } catch (e) {
    micFailed = true;
    fail(`Không mở được mic (${e.name}). Cấp quyền mic rồi thử lại.`);
  }
}

const SPEECH_ERRORS = {
  'not-allowed': 'Mic hoặc nhận dạng giọng nói đang bị chặn.',
  'service-not-allowed': 'Bật Đọc chính tả trên iPhone. Mở bằng icon mà vẫn lỗi thì thử Safari.',
  'no-speech': 'Không nghe thấy gì, nói lại.',
  network: 'Nhận dạng giọng nói cần mạng.',
};

function check() {
  if (speech.isListening()) { speech.finish(); return; }
  const c = current();
  audio.stopRecording();
  audio.stop();
  dialIdle();
  notice = '';
  result = null;
  speech.listen((text) => {
    dialIdle();
    result = speech.compare(c.s.zh, text);
    revealed = true;
    render();
  }, (code) => {
    // Máy không nhận dạng được thì vẫn cho tự chấm để khỏi kẹt thẻ
    if (code !== 'no-speech') micFailed = true;
    fail(`${SPEECH_ERRORS[code] ?? 'Không chấm được.'} (${code})`);
  });
  if (speech.isListening()) $('dial').classList.add('recording');
  render();
}

function scoreView(s) {
  const box = el('div', 'score');
  box.append(el('p', 'verdict', result.score >= 80 ? `Khớp ${result.score}%. Ổn.` : `Khớp ${result.score}%. Nói lại thử.`));
  const syllables = s.syllables?.split(' ');
  const row = el('p', 'syllables');
  result.chars.forEach((ch, i) => {
    row.append(el('span', result.hits[i] ? 'hit' : 'miss', syllables?.[i] ?? ch), ' ');
  });
  box.append(row, el('p', 'eyebrow', `Máy nghe được: ${result.heard}`));
  return box;
}

function resetCard() {
  revealed = false;
  options = null;
  picked = null;
  heard = false;
  result = null;
  speech.cancel();
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function makeOptions(s) {
  const others = [...new Set(sentences.map((x) => x.vi).filter((vi) => vi !== s.vi))];
  return shuffle([s.vi, ...shuffle(others).slice(0, 3)]);
}

function choose(vi) {
  picked = vi;
  revealed = true;
  render();
  play();
}

function startSession() {
  audio.discardTake();
  audio.stop();
  dialIdle();
  day = srs.today();
  queue = srs.buildQueue(state, sentences);
  total = queue.length;
  cleared = 0;
  resetCard();
  render();
}

function answer(ok) {
  const key = queue.shift();
  srs.grade(state, key, ok);
  notice = srs.save(state) ? '' : 'Trình duyệt không cho lưu tiến độ.';
  if (ok) cleared += 1; else queue.push(key);
  audio.discardTake();
  audio.stop();
  dialIdle();
  resetCard();
  render();
  if (current()?.mode === 'listen') play();
}

function renderStudy(body, actions) {
  const c = current();
  if (!c) {
    const done = state.log[srs.today()]?.done ?? 0;
    setDial(done ? 1 : 0, srs.streak(state), 'ngày liên tiếp');
    body.append(
      el('p', 'title', done ? 'Xong bài hôm nay' : 'Chưa có thẻ nào đến hạn'),
      el('p', 'meaning', 'Quay lại vào ngày mai.'),
    );
    return;
  }
  const listening = c.mode === 'listen';
  const recording = audio.isRecording();
  const checking = speech.isListening();
  setDial(total ? cleared / total : 0, queue.length,
    checking ? 'đang nghe mày nói' : recording ? 'đang thu, chạm để dừng' : listening || revealed ? 'còn lại · chạm để nghe' : 'còn lại');
  body.append(el('p', 'eyebrow', `${c.s.topic} · ${listening ? 'Nghe hiểu' : 'Nói'}`));

  const choosing = listening && !revealed;
  const correct = !listening || picked === c.s.vi;

  if (revealed) {
    if (listening) {
      body.append(el('p', correct ? 'verdict' : 'verdict wrong', correct ? 'Chọn đúng. Giờ nói lại.' : `Sai, mày chọn: ${picked}. Nói lại câu này.`));
    }
    const hanzi = el('p', 'hanzi', c.s.zh);
    hanzi.lang = 'zh-CN';
    body.append(el('p', 'pinyin', c.s.pinyin), el('p', 'meaning', c.s.vi), hanzi);
  } else if (listening && !heard) {
    body.append(el('p', 'title', 'Nghe hết câu rồi chọn nghĩa'));
  } else if (listening) {
    options ??= makeOptions(c.s);
    const list = el('div', 'options');
    options.forEach((vi) => {
      const b = el('button', 'option', vi);
      b.addEventListener('click', () => choose(vi));
      list.append(b);
    });
    body.append(el('p', 'meaning', 'Câu này nghĩa là gì?'), list);
  } else {
    body.append(el('p', 'title', c.s.vi), el('p', 'meaning', 'Nói câu này bằng tiếng Trung.'));
  }

  if (result) body.append(scoreView(c.s));

  if (!choosing) {
    const row = el('div', 'actions');
    row.append(button(recording ? 'Dừng' : audio.hasTake() ? 'Thu lại' : 'Thu âm', toggleRecord, true));
    const mine = button('Nghe lại tao', () => {
      dialIdle();
      audio.playTake(dialIdle, () => fail('Không phát được bản thu.'));
    }, true);
    mine.disabled = recording || checking || !audio.hasTake();
    row.firstChild.disabled = checking;
    row.append(mine);
    actions.push(row);
  }

  const checkButton = speech.supported ? button(checking ? 'Xong' : 'Chấm nói', check, result !== null) : null;
  if (checkButton) checkButton.disabled = recording;

  const main = el('div', 'actions');
  if (choosing) {
    main.append(button(heard ? 'Nghe lại' : 'Nghe', play));
    actions.push(main);
    return;
  }
  if (revealed) main.append(button('Nghe mẫu', play, true));
  if (checkButton) main.append(checkButton);
  if (!revealed) {
    main.append(button('Lật đáp án', () => {
      audio.stopRecording();
      speech.cancel();
      dialIdle();
      revealed = true;
      render();
      play();
    }, checkButton !== null));
    actions.push(main);
    return;
  }

  const suggestOk = result === null || result.score >= 80;
  const grades = correct
    ? [button('Chưa được', () => answer(false), suggestOk), button('Được', () => answer(true), !suggestOk)]
    : [button('Học lại sau', () => answer(false))];
  // Thẻ nghe bắt buộc nói lại rồi mới chấm, trừ khi máy không mở được mic
  const spoke = audio.hasTake() || result !== null || micFailed;
  grades.forEach((g) => { g.disabled = recording || checking || (listening && !spoke); });
  const gradeRow = el('div', 'actions');
  gradeRow.append(...grades);
  if (main.childElementCount) actions.push(main);
  actions.push(gradeRow);
}

function exportData() {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
  a.download = `noi-trung-${srs.today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function importData() {
  const input = el('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    try {
      const data = JSON.parse(await input.files[0].text());
      if (!srs.isValid(data)) throw new Error('invalid');
      if (!confirm('Ghi đè tiến độ hiện tại?')) return;
      state = data;
      notice = srs.save(state) ? 'Đã nhập tiến độ.' : 'Trình duyệt không cho lưu tiến độ.';
      startSession();
      showTab('stats');
    } catch {
      fail('File không đúng định dạng.');
    }
  };
  input.click();
}

function resetData() {
  if (!confirm('Xóa toàn bộ tiến độ và học lại từ đầu?')) return;
  const fresh = srs.reset();
  state = fresh.state;
  notice = fresh.saved ? '' : 'Trình duyệt không cho lưu tiến độ.';
  micFailed = false;
  startSession();
  showTab('study');
}

function renderStats(body, actions) {
  const learned = sentences.filter((s) => state.cards[`${s.id}:listen`]).length;
  const solid = Object.values(state.cards).filter((c) => c.box >= 4).length;
  setDial(sentences.length ? learned / sentences.length : 0, learned, `trên ${sentences.length} câu đã học`);
  const metrics = el('div', 'metrics');
  for (const [value, label] of [
    [srs.streak(state), 'ngày liên tiếp'],
    [srs.dueKeys(state, sentences).length, 'thẻ đến hạn'],
    [solid, 'thẻ đã chắc'],
  ]) {
    const item = el('div');
    item.append(el('b', '', value), el('span', '', label));
    metrics.append(item);
  }
  body.append(el('p', 'title', 'Tiến độ'), metrics);
  const row = el('div', 'actions');
  row.append(button('Nhập file', importData, true), button('Xuất file', exportData));
  const danger = el('div', 'actions');
  danger.append(button('Học lại từ đầu', resetData, true));
  actions.push(row, danger);
}

function render() {
  const body = el('div', 'body');
  const actions = [];
  (tab === 'study' ? renderStudy : renderStats)(body, actions);
  if (notice) body.append(el('p', 'eyebrow', notice));
  $('sheet').replaceChildren(body, ...actions);
}

function showTab(name) {
  tab = name;
  speech.cancel();
  audio.discardTake();
  audio.stop();
  dialIdle();
  document.querySelectorAll('[data-tab]').forEach((b) => {
    if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  render();
}

async function init() {
  drawTicks();
  try {
    const res = await fetch('data/sentences.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    sentences = await res.json();
  } catch {
    $('sheet').replaceChildren(el('p', 'body', 'Không tải được dữ liệu. Chạy qua web server, đừng mở file trực tiếp.'));
    return;
  }
  await audio.loadManifest();
  window.speechSynthesis?.getVoices();

  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { notice = ''; showTab(b.dataset.tab); }));
  $('speed').addEventListener('click', () => {
    rate = rate === 1 ? 0.75 : 1;
    $('speed').textContent = `${rate}x`;
    $('speed').setAttribute('aria-pressed', rate !== 1);
  });
  $('dialButton').setAttribute('aria-label', 'Nghe câu mẫu hoặc dừng thu');
  $('dialButton').addEventListener('click', () => {
    if (tab !== 'study') return;
    if (audio.isRecording()) { audio.stopRecording(); return; }
    if (speech.isListening()) { speech.finish(); return; }
    if (current()?.mode === 'listen' || revealed) play();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && day !== srs.today()) startSession();
  });
  startSession();
}

init();
