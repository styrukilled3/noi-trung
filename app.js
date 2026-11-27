import * as srs from './srs.js';
import * as audio from './audio.js';
import * as speech from './speech.js';

const $ = (id) => document.getElementById(id);
const TICKS = 48;
const SPEECH_ERRORS = {
  'not-allowed': 'Mic hoặc nhận dạng giọng nói đang bị chặn.',
  'service-not-allowed': 'Bật Đọc chính tả trên iPhone. Mở bằng icon mà lỗi thì thử Safari.',
  'audio-capture': 'Không mở được mic.',
  network: 'Nhận dạng giọng nói cần mạng.',
};

let sentences = [];
let state = srs.load();
let queue = [];
let total = 0;
let cleared = 0;
let graded = new Set();
let card = null;
let started = false;
let tab = 'study';
let notice = '';
let day = srs.today();
let rate = 1;
let speechBroken = !speech.supported;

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

const dialIdle = () => $('dial').classList.remove('playing', 'recording');

function fail(message) {
  dialIdle();
  notice = message;
  render();
}

function makeOptions(s) {
  const others = [...new Set(sentences.map((x) => x.vi).filter((vi) => vi !== s.vi))];
  return srs.shuffle([s.vi, ...srs.shuffle(others).slice(0, 3)]);
}

function loadCard() {
  speech.cancel();
  audio.stop();
  dialIdle();
  notice = '';
  if (!queue.length) { card = null; return; }
  const id = queue[0];
  const type = srs.cardType(state, id);
  card = {
    id,
    s: sentences.find((x) => x.id === id),
    type,
    isNew: !state.cards[id],
    phase: type === 'listen' ? 'listen' : speechBroken ? 'recall' : 'speak',
    plays: 0,
    picked: null,
    options: null,
    result: null,
    failed: false,
  };
}

function play() {
  if (!card || speech.isListening()) return;
  const mine = card;
  dialIdle();
  $('dial').classList.add('playing');
  audio.playSentence(mine.s, rate, () => {
    dialIdle();
    if (card !== mine) return;
    mine.plays += 1;
    if (mine.phase === 'listen' && tab === 'study') { mine.phase = 'choose'; render(); }
  }, () => fail('Máy không phát được câu mẫu.'), dialIdle);
}

// Chỉ lần làm đầu tiên trong buổi mới tính vào lịch ôn; lần học lại chỉ để luyện
function commit(outcome) {
  if (outcome === 'again') card.failed = true;
  if (graded.has(card.id)) return;
  graded.add(card.id);
  srs.grade(state, card.id, outcome);
  if (!srs.save(state)) notice = 'Trình duyệt không cho lưu tiến độ.';
}

function next() {
  const { failed } = card;
  const id = queue.shift();
  // Câu sai quay lại sau 3 thẻ để nhớ lại khi còn nóng
  if (failed) queue.splice(Math.min(3, queue.length), 0, id);
  else cleared += 1;
  loadCard();
  render();
  if (card?.phase === 'listen') play();
}

function choose(vi) {
  card.picked = vi;
  commit(vi !== card.s.vi ? 'again' : card.plays >= 3 ? 'hard' : 'good');
  card.phase = 'shadow';
  render();
  play();
}

function talk() {
  if (speech.isListening()) { speech.finish(); return; }
  const mine = card;
  audio.stop();
  dialIdle();
  notice = '';
  speech.listen((text) => {
    dialIdle();
    if (card !== mine) return;
    mine.result = speech.compare(mine.s.zh, text);
    if (mine.phase === 'speak') {
      const { score } = mine.result;
      commit(score >= 80 ? 'good' : score >= 60 ? 'hard' : 'again');
      mine.phase = 'speakResult';
      render();
      play();
      return;
    }
    render();
  }, (code) => {
    dialIdle();
    if (card !== mine) return;
    if (code === 'no-speech' || code === 'aborted') { notice = 'Không nghe thấy gì, nói lại.'; render(); return; }
    // Máy không nhận dạng được thì chuyển sang tự chấm cho hết buổi
    speechBroken = true;
    notice = `${SPEECH_ERRORS[code] ?? 'Máy không chấm được.'} (${code}) Chuyển sang tự chấm.`;
    if (mine.phase === 'speak') mine.phase = 'recall';
    render();
  });
  if (speech.isListening()) $('dial').classList.add('recording');
  render();
}

function forget() {
  commit('again');
  card.phase = 'speakResult';
  render();
  play();
}

function reveal() {
  card.phase = 'recallResult';
  render();
  play();
}

function selfGrade(ok) {
  commit(ok ? 'good' : 'again');
  next();
}

function begin() {
  started = true;
  render();
  if (card?.phase === 'listen') play();
}

function startSession() {
  day = srs.today();
  queue = srs.buildQueue(state, sentences);
  total = queue.length;
  cleared = 0;
  graded = new Set();
  started = false;
  loadCard();
  render();
}

function pinyinView() {
  const p = el('p', 'pinyin');
  if (!card.result) { p.textContent = card.s.pinyin; return p; }
  const syllables = card.s.syllables?.split(' ');
  card.result.chars.forEach((ch, i) => {
    p.append(el('span', card.result.hits[i] ? 'hit' : 'miss', syllables?.[i] ?? ch), ' ');
  });
  return p;
}

function answerView(body) {
  const hanzi = el('p', 'hanzi', card.s.zh);
  hanzi.lang = 'zh-CN';
  body.append(pinyinView(), el('p', 'meaning', card.s.vi), hanzi);
  if (card.result) body.append(el('p', 'eyebrow', `Máy nghe được: ${card.result.heard}`));
}

function renderStudy(body, actions) {
  const row = (...buttons) => {
    const r = el('div', 'actions');
    r.append(...buttons);
    actions.push(r);
  };

  if (!card) {
    const done = state.log[srs.today()]?.done ?? 0;
    setDial(done ? 1 : 0, srs.streak(state), 'ngày liên tiếp');
    body.append(
      el('p', 'title', done ? 'Xong bài hôm nay' : 'Chưa có thẻ nào đến hạn'),
      el('p', 'meaning', 'Quay lại vào ngày mai.'),
    );
    return;
  }

  if (!started) {
    setDial(0, queue.length, 'thẻ hôm nay');
    body.append(el('p', 'title', `Hôm nay ${queue.length} thẻ`), el('p', 'meaning', 'Khoảng 15 phút. Bật tiếng lên.'));
    row(button('Bắt đầu', begin));
    return;
  }

  const listening = speech.isListening();
  const progress = total ? cleared / total : 0;
  const label = (idle) => (listening ? 'đang nghe mày nói' : idle);
  body.append(el('p', 'eyebrow', `${card.s.topic} · ${card.type === 'listen' ? 'Nghe hiểu' : 'Nói'}${card.isNew ? ' · Câu mới' : ''}`));

  switch (card.phase) {
    case 'listen':
      setDial(progress, queue.length, 'chạm để nghe');
      body.append(el('p', 'title', 'Nghe hết câu'), el('p', 'meaning', 'Đáp án hiện ra khi nghe xong.'));
      row(button('Nghe', play));
      break;

    case 'choose': {
      setDial(progress, queue.length, 'chạm để nghe lại');
      card.options ??= makeOptions(card.s);
      const list = el('div', 'options');
      card.options.forEach((vi) => {
        const b = el('button', 'option', vi);
        b.addEventListener('click', () => choose(vi));
        list.append(b);
      });
      body.append(el('p', 'meaning', 'Câu này nghĩa là gì?'), list);
      row(button('Nghe lại', play, true));
      break;
    }

    case 'shadow': {
      const right = card.picked === card.s.vi;
      setDial(progress, queue.length, label(speechBroken ? 'chạm để nghe mẫu' : 'chạm để nói theo'));
      body.append(el('p', right ? 'verdict' : 'verdict wrong', right ? 'Đúng. Giờ nói theo.' : `Sai, mày chọn: ${card.picked}`));
      if (card.result) body.append(el('p', 'verdict', `Khớp ${card.result.score}%`));
      answerView(body);
      if (speechBroken) {
        body.append(el('p', 'eyebrow', 'Nói theo thành tiếng rồi bấm Tiếp.'));
        row(button('Nghe mẫu', play, true), button('Tiếp', next));
      } else if (listening) row(button('Xong', talk));
      else if (card.result) row(button('Nói lại', talk, true), button('Tiếp', next));
      else row(button('Bỏ qua', next, true), button('Nói', talk));
      break;
    }

    case 'speak':
      setDial(progress, queue.length, label('chạm để nói'));
      body.append(el('p', 'title', card.s.vi), el('p', 'meaning', 'Nói câu này bằng tiếng Trung.'));
      if (listening) row(button('Xong', talk));
      else row(button('Không nhớ', forget, true), button('Nói', talk));
      break;

    case 'speakResult': {
      setDial(progress, queue.length, label('chạm để nghe mẫu'));
      const score = card.result?.score;
      const verdict = score === undefined ? 'Ôn lại sau vài thẻ.'
        : score >= 80 ? `Khớp ${score}%. Chuẩn.`
          : score >= 60 ? `Khớp ${score}%. Tạm được.` : `Khớp ${score}%. Ôn lại sau vài thẻ.`;
      body.append(el('p', score >= 60 ? 'verdict' : 'verdict wrong', verdict));
      answerView(body);
      if (listening) row(button('Xong', talk));
      else if (score >= 80) row(button('Tiếp', next));
      else row(button('Nói lại', talk, true), button('Tiếp', next));
      break;
    }

    case 'recall':
      setDial(progress, queue.length, 'tự nhớ rồi lật');
      body.append(el('p', 'title', card.s.vi), el('p', 'meaning', 'Nói thành tiếng rồi lật đáp án.'));
      row(button('Lật đáp án', reveal));
      break;

    case 'recallResult':
      setDial(progress, queue.length, 'chạm để nghe mẫu');
      answerView(body);
      row(button('Chưa nhớ', () => selfGrade(false), true), button('Nhớ', () => selfGrade(true)));
      break;

    default:
      break;
  }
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
  startSession();
  showTab('study');
  if (!fresh.saved) fail('Trình duyệt không cho lưu tiến độ.');
}

function renderStats(body, actions) {
  const levels = Object.values(state.cards).map((c) => c.level);
  setDial(sentences.length ? levels.length / sentences.length : 0, levels.length, `trên ${sentences.length} câu đã học`);
  const metrics = el('div', 'metrics');
  for (const [value, label] of [
    [srs.streak(state), 'ngày liên tiếp'],
    [srs.dueIds(state, sentences).length, 'thẻ đến hạn'],
    [levels.filter((l) => l >= 4).length, 'câu đã chắc'],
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
  $('dialButton').setAttribute('aria-label', 'Nghe câu mẫu hoặc nói');
  $('dialButton').addEventListener('click', () => {
    if (tab !== 'study' || !card) return;
    if (!started) { begin(); return; }
    if (speech.isListening()) { speech.finish(); return; }
    if (['shadow', 'speak'].includes(card.phase) && !speechBroken) { talk(); return; }
    if (card.phase !== 'recall') play();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && day !== srs.today()) startSession();
  });
  startSession();
}

init();
