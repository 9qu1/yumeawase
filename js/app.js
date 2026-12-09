// ユメアワセ: 画面
//   画面は「いまの state（サーバーから届く）」をそのまま描く。選びかけ（能力の相手・重ねる地図・館づくりの道具など）は UI に持つ
//   館の主には館と影が、眠り人には自分たちの地図だけが届く（隠し情報はサーバーの view.js で切ってある）
import { NET } from './net.js?v=0.1.0';
import {
  DIRS, DIR_KEYS, DIR_NAME, MIRROR_KINDS, mirrorExits, CHARS, charOf, CANDLE_LENS, TIMERS, CPU_LEVELS, MIN_SLEEPERS, MAX_SLEEPERS,
  idx, inB, isRoom, validateMaze, shadowDistances, sizeFor, keyOf,
} from './shared/rules.js?v=0.1.0';
import { el, makeBoard, putTokens, addExits, sleeperIcon, shadowIcon, bigIcon, mirrorIcon, lampIcon, colorHex } from './board.js?v=0.1.0';

const $ = (s) => document.querySelector(s);
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
const ss = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch {} },
  del(k) { try { sessionStorage.removeItem(k); } catch {} },
};
function btn(text, cls, onclick, disabled = false) {
  const b = el('button', cls, text);
  b.type = 'button';
  if (onclick) b.onclick = onclick;
  b.disabled = !!disabled;
  return b;
}

// ---------- じぶん ----------
function makePid() {
  const ok = (p) => typeof p === 'string' && /^[a-z0-9]{6,40}$/.test(p);
  let p = ss.get('ya-pid');
  if (!ok(p)) p = ls.get('ya-pid');
  if (!ok(p)) p = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 24).toLowerCase();
  ss.set('ya-pid', p);
  ls.set('ya-pid', p);
  return p;
}
const PID = makePid();
const myName = () => ($('#t-name').value || ls.get('ya-name') || '').trim().slice(0, 10);

// ---------- 知らせ ----------
let toastT = 0;
function toast(msg, ms = 2800) {
  if (!msg) return;
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------- 通信 ----------
const sock = NET.create();
let S = null;
const UI = {
  skew: 0,          // サーバーの時計 − 手元の時計
  tab: null,        // いま操作している眠り人（自分の担当の番号）
  ov: {},           // 重ねる地図 { [自分の眠り人]: { mate, ox, oy } }
  abil: null,       // 能力の相手を選んでいる眠り人
  sel: null,        // 館の主が選んでいる影（番号か 'big'）
  tool: 'wall',     // 館づくりの道具
  draft: null,      // 館づくりの写し（送っている間はサーバーの版で上書きしない）
  draftBusy: 0,
  plan: {},         // カード選び { [眠り人]: { card, wake } }
  rf: null,         // 答え合わせのコマ
  rplay: null,
  gid: null,
  gphase: null,
  logSeen: 0,
};

// 部屋の中の操作（失敗したら知らせる）
function emit(ev, d, cb) {
  sock.emit(ev, d || {}, (res) => {
    if (res && !res.ok && res.err) toast(res.err, 3200);
    if (cb) cb(res || {});
  });
}

sock.on('connect', () => {
  const code = sock.room;
  sock.emit('rejoin', { pid: PID }, (res) => {
    if (res && res.ok) return joined(code);
    sock.emit('join', { name: myName(), pid: PID }, (r2) => {
      if (r2 && r2.ok) return joined(code);
      toast((r2 && r2.err) || '部屋に入れなかったよ', 3500);
      goTop();
    });
  });
});
sock.on('state', (st) => onState(st));
sock.on('roomGone', () => { toast('部屋がなくなりました', 3500); goTop(); });
sock.on('kicked', () => { $('#kicked').hidden = false; });
sock.on('offline', (m) => toast(m));
let bandT = 0;
sock.on('status', (s) => {
  const b = $('#band');
  clearTimeout(bandT);
  if (s === 'down') { b.textContent = '📡 通信が切れました。つなぎ直し中…'; b.className = 'band'; b.hidden = false; }
  else if (s === 'back') {
    b.textContent = '✅ つながりました！';
    b.className = 'band back';
    b.hidden = false;
    bandT = setTimeout(() => { b.hidden = true; }, 1500);
  } else b.hidden = true;
});
$('#k-resume').onclick = () => { $('#kicked').hidden = true; sock.resume(); };

function joined(code) {
  ss.set('ya-room', code);
  const u = new URL(location.href);
  if (u.searchParams.get('r') !== code) {
    u.searchParams.set('r', code);
    history.replaceState(null, '', u.pathname + u.search);
  }
}

function goTop() {
  sock.close();
  ss.del('ya-room');
  S = null;
  stopReplay();
  const u = new URL(location.href);
  u.searchParams.delete('r');
  history.replaceState(null, '', u.pathname + u.search);
  setPhase('top');
  showInvite(null);
  $('#h-code').hidden = true;
}

let lastPhase = 'top';
function setPhase(ph) {
  document.body.dataset.phase = ph;
  if (ph !== lastPhase) {
    window.scrollTo(0, 0);
    lastPhase = ph;
  }
}

// ---------- トップ ----------
$('#t-name').value = ls.get('ya-name') || '';
function needName() {
  const n = myName();
  if (!n) { toast('名前を入れてね'); $('#t-name').focus(); return ''; }
  ls.set('ya-name', n);
  return n;
}
$('#t-create').onclick = async () => {
  const name = needName();
  if (!name) return;
  const b = $('#t-create');
  b.disabled = true;
  const r = await sock.createRoom({ name, pid: PID });
  b.disabled = false;
  if (!r.ok) { toast(r.err, 3500); return; }
  sock.open(r.code);
};
function joinCode(code) {
  if (!needName()) return;
  if (!/^\d{4}$/.test(code)) { toast('4けたのコードを入れてね'); return; }
  sock.open(code);
}
$('#t-join').onclick = () => joinCode($('#t-code').value.trim());
$('#t-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinCode($('#t-code').value.trim()); });
function showInvite(code) {
  const box = $('#t-invite');
  box.textContent = '';
  box.hidden = !code;
  if (!code) return;
  box.append(el('p', '', `🌙 部屋 ${code} に招待されています`));
  box.append(el('p', 'note', '名前を入れて「この部屋に入る」を押してね'));
  const b = btn('この部屋に入る', 'primary big', () => joinCode(code));
  b.id = 't-join-invite';
  box.append(b);
  $('#t-code').value = code;
}
{
  const r = new URL(location.href).searchParams.get('r');
  if (r && /^\d{4}$/.test(r)) {
    if (ss.get('ya-room') === r) sock.open(r);
    else showInvite(r);
  }
}
$('#h-logo').onclick = () => { if (!S) setPhase('top'); };
$('#h-rules').onclick = () => $('#rules').showModal();

// ---------- 招待リンク ----------
async function copyInvite() {
  const url = `${sock.pageUrl}?r=${S ? S.code : ''}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('招待リンクをコピーしました');
  } catch {
    window.prompt('このリンクを送ってね', url);
  }
}
$('#l-copy').onclick = copyInvite;
$('#l-leave').onclick = () => {
  if (!window.confirm('部屋を出ますか？')) return;
  sock.leave();
  goTop();
};

// ---------- state が届いたら ----------
function onState(st) {
  if (S && S.phase === 'lobby' && st.phase !== 'lobby') window.kazoe?.('play'); // 遊ばれた回数
  S = st;
  UI.skew = st.now - Date.now();
  $('#h-code').hidden = false;
  $('#h-code').textContent = `部屋 ${st.code}`;
  if (st.phase === 'lobby') {
    stopReplay();
    setPhase('lobby');
    renderLobby();
    return;
  }
  setPhase('game');
  renderGame();
}

// 中身が変わった所だけ入れかえる（押しかけのボタンや選びかけを、ほかの人の操作で消さない）
function morph(target, fresh) {
  const olds = [...target.children];
  const news = [...fresh.children];
  news.forEach((n, k) => {
    const o = olds[k];
    if (o && o.outerHTML === n.outerHTML) return;
    if (o) target.replaceChild(n, o);
    else target.appendChild(n);
  });
  for (let k = news.length; k < olds.length; k++) olds[k].remove();
}

const isHost = () => S && S.host === PID;
const nameOf = (pid) => (S.players.find((p) => p.pid === pid) || {}).name || '？';

// ---------- ロビー ----------
function segment(label, items, cur, onPick, enabled) {
  const box = el('div', 'set');
  box.append(el('span', 'lbl', label));
  const seg = el('div', 'seg');
  for (const it of items) {
    const b = btn(it.name, it.key === cur ? 'on' : '', () => onPick(it.key), !enabled);
    b.dataset.k = String(it.key);
    seg.append(b);
  }
  box.append(seg);
  return box;
}

function renderLobby() {
  $('#l-code').textContent = S.code;
  const ul = $('#l-players');
  ul.textContent = '';
  const here = S.players.filter((p) => p.connected || p.bot);
  $('#l-count').textContent = `${here.length}人`;
  for (const p of S.players) {
    const li = el('li', p.connected ? '' : 'off');
    li.append(el('span', '', p.name));
    if (p.pid === S.host) li.append(el('span', 'badge gold', 'ホスト'));
    if (p.pid === PID) li.append(el('span', 'badge', 'あなた'));
    if (!p.connected) li.append(el('span', 'badge', '通信が切れています'));
    ul.append(li);
  }
  const st = S.settings;
  const host = isHost();
  const box = el('div');
  box.append(el('h2', '', 'ルール'));
  const ruinItems = [{ key: 'random', name: 'くじ' }, { key: 'cpu', name: '🤖 CPU' }, ...S.players.filter((p) => p.connected).map((p) => ({ key: p.pid, name: p.name }))];
  box.append(segment('館の主（影を操る人）', ruinItems, st.ruin, (k) => emit('setSettings', { ruin: k }), host));
  if (st.ruin === 'cpu') box.append(segment('CPU の強さ', CPU_LEVELS, st.cpu, (k) => emit('setSettings', { cpu: k }), host));
  box.append(segment('眠り人の数', [{ key: 0, name: 'おまかせ' }, { key: 2, name: '2人' }, { key: 3, name: '3人' }, { key: 4, name: '4人' }], st.S, (k) => emit('setSettings', { S: k }), host));
  box.append(segment('ろうそくの長さ（残り時間）', CANDLE_LENS, st.len, (k) => emit('setSettings', { len: k }), host));
  box.append(segment('持ち時間', TIMERS, st.timer, (k) => emit('setSettings', { timer: k }), host));
  if (!host) box.append(el('p', 'note', 'ルールはホストが決めます'));
  morph($('#l-settings'), box);
  // 顔ぶれの見通し
  const lu = $('#l-lineup');
  lu.textContent = '';
  let ruinTxt;
  let pool = here;
  if (st.ruin === 'cpu') ruinTxt = `🤖 CPU（${(CPU_LEVELS.find((c) => c.key === st.cpu) || {}).name}）`;
  else if (st.ruin === 'random') { ruinTxt = 'はじめるときに、くじで決める'; pool = here.slice(1); }
  else {
    ruinTxt = nameOf(st.ruin);
    pool = here.filter((p) => p.pid !== st.ruin);
  }
  const H = Math.min(MAX_SLEEPERS, pool.length);
  const Sn = Math.min(MAX_SLEEPERS, Math.max(MIN_SLEEPERS, H, st.S || 0));
  lu.append(el('p', '', `館の主: ${ruinTxt}`));
  if (H < 1) lu.append(el('p', 'note', st.ruin === 'cpu' ? '眠り人をする人がいないよ' : '館の主のほかに、眠り人をする人が1人以上いるよ（1人なら館の主を CPU に）'));
  else {
    lu.append(el('p', '', `眠り人: ${Sn}人${Sn > H ? `（${H}人で${Sn}人ぶんを動かす）` : ''}・館は ${sizeFor(Sn)}×${sizeFor(Sn)}`));
    if (st.ruin !== 'random' && pool.length > MAX_SLEEPERS) lu.append(el('p', 'note', `5人め以降の ${pool.slice(MAX_SLEEPERS).map((p) => p.name).join('・')} は見学になります`));
  }
  $('#l-start').hidden = !host;
  $('#l-start').disabled = H < 1;
  $('#l-wait').hidden = host;
}
$('#l-start').onclick = () => emit('startGame');

// ---------- ゲーム ----------
const gs = () => S.g;
const sleeperName = (s) => `${s.cname}${s.char ? `（${charOf(s.char).name}）` : ''}`;
const now = () => Date.now() + UI.skew;

function renderGame() {
  const g = gs();
  if (!g) return;
  if (UI.gid !== g.id) {
    UI.gid = g.id;
    UI.ov = {};
    UI.plan = {};
    UI.draft = null;
    UI.draftBusy = 0;
    UI.sel = null;
    UI.abil = null;
    UI.rf = null;
    UI.logSeen = 0;
    stopReplay();
  }
  if (UI.gphase !== g.phase) {
    if (UI.gphase) window.scrollTo(0, 0);
    UI.gphase = g.phase;
    UI.abil = null;
    if (g.phase === 'plan') UI.plan = {};
  }
  if (UI.tab === null || !g.mine.includes(UI.tab)) UI.tab = g.mine.length ? g.mine[0] : null;
  renderTop(g);
  renderAlert(g);
  const main = el('div');
  if (g.phase === 'end') renderEnd(g, main);
  else if (g.role === 'ruin') renderRuin(g, main);
  else renderSleeper(g, main);
  morph($('#g-main'), main);
  renderLog(g);
}

function phaseText(g) {
  switch (g.phase) {
    case 'build': return g.role === 'ruin' ? '🏚️ 館をつくる' : '🎭 キャラを選ぶ';
    case 'start': return '🪞 最初の手がかり';
    case 'sleep': return `🌙 ${g.round}晩め・眠り人の番`;
    case 'plan': return `🃏 ${g.round}晩め・カードを伏せる`;
    case 'ruin': return `🕸️ ${g.round}晩め・館の主の番`;
    case 'end': return '🌅 夢のおわり';
    default: return '';
  }
}

function renderTop(g) {
  const top = $('#g-top');
  top.textContent = '';
  const line = el('div', 'status');
  line.append(el('span', '', phaseText(g)));
  if (g.phase === 'ruin' && g.tokensLeft !== null) {
    const t = el('span', 'tokens');
    t.title = '影の歩数';
    for (let k = 0; k < g.tokensBase; k++) t.append(el('i', k < g.tokensBase - g.tokensLeft ? 'used' : ''));
    line.append(t);
  }
  const timer = el('span', 'timer');
  timer.id = 'g-timer';
  line.append(timer);
  top.append(line);
  const cs = el('div', 'candles');
  for (let k = 0; k < 4; k++) {
    const c = el('div', `candle${g.candles[k] <= 0 ? ' out' : ''}${k === g.cur ? ' cur' : ''}`);
    const stick = el('div', 'stick');
    const h = g.full[k] ? Math.max(0, g.candles[k] / g.full[k]) : 0;
    const wax = el('div', 'wax');
    wax.style.height = `${Math.max(h * 100, g.candles[k] > 0 ? 8 : 4)}%`;
    stick.append(wax);
    if (k === g.cur && g.phase !== 'end') {
      const wick = el('div', 'wick');
      wick.style.bottom = `${Math.max(h * 100, 8)}%`;
      const fire = el('div', 'fire');
      fire.style.bottom = `calc(${Math.max(h * 100, 8)}% + 3px)`;
      stick.append(wick, fire);
    }
    c.append(stick, el('span', 'num', `${g.candles[k]}`));
    cs.append(c);
  }
  const total = el('div', 'total');
  total.append(el('b', '', String(g.candles.reduce((a, b) => a + b, 0))), document.createTextNode('のこり'));
  cs.append(total);
  top.append(cs);
  tickTimer();
}

function tickTimer() {
  const t = document.getElementById('g-timer');
  const g = S && S.g;
  if (!t || !g) return;
  if (!g.deadline || g.phase === 'end') { t.textContent = ''; return; }
  const ms = Math.max(0, g.deadline - now());
  const sec = Math.ceil(ms / 1000);
  t.textContent = `⏳ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  t.classList.toggle('hurry', sec <= 10);
}
setInterval(tickTimer, 500);

function renderAlert(g) {
  const box = el('div');
  renderAlertTo(g, box);
  morph($('#g-alert'), box);
}
function renderAlertTo(g, box) {
  if (g.phase === 'end') return;
  if (!g.ruin.cpu && !g.ruin.connected) {
    const p = el('div', 'panel red');
    p.append(el('p', '', `📡 館の主（${g.ruin.pname}）の通信が切れています`));
    if (isHost()) {
      const bs = el('div', 'btns');
      bs.append(btn('🤖 CPU に代わってもらう', 'secondary', () => {
        if (window.confirm('館の主を CPU に代わってもらいますか？（もどれません）')) emit('ruinToCpu');
      }));
      p.append(bs);
    } else p.append(el('p', 'note', 'ホストは CPU に代わってもらうこともできます'));
    box.append(p);
  }
}

// ---------- 館の主 ----------
function mazeBoard(g, maze, opts = {}) {
  const N = g.N;
  const { el: b, cells } = makeBoard(N);
  const bad = new Set(opts.bad || []);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const c = cells[y][x];
      const t = maze.cells[idx(x, y, N)];
      c.classList.add(t);
      if (bad.has(idx(x, y, N))) c.classList.add('bad');
      if (t === 'm') { putTokens(c, [mirrorIcon()]); addExits(c, maze.o); }
    }
  }
  return { b, cells };
}

function placePieces(g, cells, f) {
  // f: 答え合わせのコマ（なければいまの場所）
  const N = g.N;
  const at = (p) => (p && inB(p[0], p[1], N) ? cells[p[1]][p[0]] : null);
  if (!f) {
    for (const l of g.lamps || []) { const c = at(l.pos); if (c) { c.classList.add('lamp'); putTokens(c, [lampIcon()]); } }
  }
  g.sleepers.forEach((s, k) => {
    const p = f ? f.s[k] : s.abs;
    const c = at(p);
    if (c) putTokens(c, [sleeperIcon(s.color)]);
  });
  const hs = f ? f.h : (g.shadows || []).map((h) => h.pos);
  for (const p of hs) { const c = at(p); if (c) putTokens(c, [shadowIcon()]); }
  const bp = f ? (f.b === -1 ? null : f.b) : (g.big ? g.big.pos : null);
  if (bp) { const c = at(bp); if (c) putTokens(c, [bigIcon()]); }
}

// 影の一歩（サーバーの shadowStep と同じ）
function stepOf(g, from, d) {
  let base = from;
  if (!from) {
    if (!mirrorExits(g.maze.o).includes(d)) return null;
    base = g.mirror;
  }
  const t = [base[0] + DIRS[d][0], base[1] + DIRS[d][1]];
  if (!inB(t[0], t[1], g.N) || !isRoom(g.maze.cells[idx(t[0], t[1], g.N)])) return null;
  if ((g.lamps || []).some((l) => l.pos[0] === t[0] && l.pos[1] === t[1])) return null;
  return t;
}

function renderRuin(g, main) {
  if (g.phase === 'build') return renderBuild(g, main);
  const card = el('div', 'card');
  // 出くわした（眠り人の番のあいだ）
  for (const e of g.pendingEnc || []) {
    const s = g.sleepers[e.i];
    const p = el('div', 'panel gold');
    p.append(el('h3', '', `🌑 ${sleeperName(s)}が、影のいる部屋に入った`));
    p.append(el('p', 'note', '「出くわした」と言うと、ろうそくが1減る。そのかわり、そこに影がいたと眠り人に分かる'));
    const bs = el('div', 'btns');
    bs.append(btn('出くわしたと言う（🕯️ −1）', 'primary', () => emit('encounter', { id: e.id, yes: true })));
    bs.append(btn('言わない', 'secondary', () => emit('encounter', { id: e.id, yes: false })));
    p.append(bs);
    main.append(p);
  }
  if (g.phase === 'start') {
    const p = el('div', 'panel gold');
    p.append(el('h3', '', '最初の手がかり: だれの距離を言う？'));
    p.append(el('p', 'note', '眠り人を1人選ぶと、大鏡からその人の部屋まで「影の足で何歩か」がみんなに伝わります'));
    const dist = shadowDistances(g.maze.cells, g.N, g.maze.o);
    const bs = el('div', 'btns');
    for (const s of g.sleepers) {
      const d = dist[idx(s.abs[0], s.abs[1], g.N)];
      const b = btn(`${sleeperName(s)}: ${d}歩`, 'secondary', () => emit('announceStart', { i: s.i }));
      b.dataset.i = s.i;
      bs.append(b);
    }
    p.append(bs);
    main.append(p);
  }
  if (g.phase === 'ruin') renderRuinTurn(g, main);
  else if (g.phase === 'sleep' || g.phase === 'plan') {
    const p = el('div', 'panel');
    const waiting = g.sleepers.filter((s) => (g.phase === 'sleep' ? !s.done : !s.planned)).map((s) => s.cname);
    p.append(el('p', '', g.phase === 'sleep' ? `眠り人が館を探っています…（まだ: ${waiting.join('・') || 'なし'}）` : `眠り人がカードを伏せています…（まだ: ${waiting.join('・') || 'なし'}）`));
    main.append(p);
  }
  const { b, cells } = mazeBoard(g, g.maze);
  placePieces(g, cells);
  if (g.phase === 'ruin' && !g.pendingAtk && g.tokensLeft > 0) markMoves(g, cells);
  card.append(b);
  card.append(el('p', 'compass', '↑北　（✦ はじまりの部屋・▲▶ は大鏡の出口）'));
  card.append(legend(g));
  main.append(card);
}

function legend(g) {
  const p = el('div', 'pieces');
  for (const s of g.sleepers) {
    const c = el('span', 'chip');
    const d = el('span', 'dot');
    d.style.background = colorHex(s.color);
    c.append(d, document.createTextNode(`${sleeperName(s)}${s.tired ? '・つかれ' : ''}${s.card ? `・${s.card === 'guard' ? '身構え' : 'うとうと'}` : ''}`));
    p.append(c);
  }
  return p;
}

function renderRuinTurn(g, main) {
  const p = el('div', 'panel gold');
  if (g.pendingAtk) {
    const a = g.pendingAtk;
    const names = a.targets.map((i) => g.sleepers[i].cname).join('・');
    p.append(el('h3', '', a.kind === 'big' ? `👁️ 大影が ${names} の部屋に止まった。のみこむ？` : `🕸️ 影が ${names} の部屋に入った。襲う？`));
    p.append(el('p', 'note', a.kind === 'big' ? 'のみこむと、カードに関係なく必ずろうそく −3' : 'うとうとならろうそく −3。身構えていたら何も起きない（そのかわり、その人は「つかれ」ない）'));
    const bs = el('div', 'btns');
    for (const i of a.targets) {
      const s = g.sleepers[i];
      const b = btn(`${sleeperName(s)}${s.tired ? '（つかれ＝必ずうとうと）' : ''}`, a.kind === 'big' ? 'danger' : 'primary', () => emit('attack', { target: i }));
      b.dataset.target = i;
      bs.append(b);
    }
    bs.append(btn(a.kind === 'big' ? 'のみこまない' : '襲わない', 'secondary', () => emit('attack', { target: null })));
    p.append(bs);
    main.append(p);
    return;
  }
  p.append(el('h3', '', `影を動かそう（影の歩数 のこり ${g.tokensLeft}）`));
  p.append(el('p', 'note', '動かす影を選んで、光っている部屋を押す。大影は1歩ぶんで2マスまで行ける。眠り人のいる部屋に入ると襲える'));
  const chips = el('div', 'pieces');
  const movable = [];
  for (const h of g.shadows) {
    const can = DIR_KEYS.some((d) => stepOf(g, h.pos, d));
    if (can) movable.push(h.id);
    const c = btn(`影${h.id}${h.pos ? '' : '（大鏡の中）'}`, `chip${UI.sel === h.id ? ' on' : ''}`, () => { UI.sel = h.id; renderGame(); }, !can);
    c.dataset.sel = h.id;
    chips.append(c);
  }
  if (g.big) {
    const can = DIR_KEYS.some((d) => stepOf(g, g.big.pos, d));
    if (can) movable.push('big');
    const c = btn(`大影${g.big.pos ? '' : '（大鏡の中）'}`, `chip${UI.sel === 'big' ? ' on' : ''}`, () => { UI.sel = 'big'; renderGame(); }, !can);
    c.dataset.sel = 'big';
    chips.append(c);
  } else chips.append(el('span', 'badge', '大影は3本目のろうそくが燃えつきると出る'));
  if (!movable.includes(UI.sel)) UI.sel = movable[0] ?? null;
  [...chips.querySelectorAll('.chip')].forEach((c) => c.classList.toggle('on', String(UI.sel) === c.dataset.sel));
  p.append(chips);
  const bs = el('div', 'btns');
  const end = btn(g.tokensLeft > 0 ? '影を休ませて、番を終える' : '番を終える', g.tokensLeft > 0 ? 'secondary' : 'primary', () => emit('endRuin'));
  end.id = 'r-end';
  bs.append(end);
  p.append(bs);
  main.append(p);
}

function markMoves(g, cells) {
  if (UI.sel === null) return;
  if (UI.sel === 'big') {
    const seen = new Map();
    for (const d1 of DIR_KEYS) {
      const t1 = stepOf(g, g.big.pos, d1);
      if (!t1) continue;
      if (!seen.has(keyOf(...t1))) seen.set(keyOf(...t1), { to: t1, path: [d1] });
      for (const d2 of DIR_KEYS) {
        const t2 = stepOf(g, t1, d2);
        if (t2 && !seen.has(keyOf(...t2))) seen.set(keyOf(...t2), { to: t2, path: [d1, d2] });
      }
    }
    for (const m of seen.values()) {
      const c = cells[m.to[1]][m.to[0]];
      c.classList.add('can');
      c.onclick = () => emit('moveBig', { path: m.path });
    }
    return;
  }
  const h = g.shadows.find((x) => x.id === UI.sel);
  if (!h) return;
  for (const d of DIR_KEYS) {
    const t = stepOf(g, h.pos, d);
    if (!t) continue;
    const c = cells[t[1]][t[0]];
    c.classList.add('can');
    c.onclick = () => emit('moveShadow', { id: h.id, dir: d });
  }
}

// 館づくり
function renderBuild(g, main) {
  if (!UI.draft || (!UI.draftBusy && g.draft)) UI.draft = { cells: g.draft.cells.slice(), o: g.draft.o };
  const d = UI.draft;
  const v = validateMaze(d.cells, g.N, d.o, g.S);
  const p = el('div', 'panel gold');
  p.append(el('h3', '', g.locked ? '館を決めました' : '夢の館をつくろう'));
  if (!g.locked) {
    p.append(el('p', 'note', `壁は${g.N >= 6 ? 7 : 5}マス以上。はじまりの部屋（✦）を${g.S}つ、大鏡を1つ。はじまりどうし・はじまりと大鏡は縦横に並べない。部屋はぜんぶつなげる。大鏡の出口（▲▶）の先は部屋に。`));
  }
  const pick = el('p', 'note', `キャラ選び: ${g.sleepers.map((s) => `${s.cname} ${s.picked ? '✓' : '…'}`).join('・')}`);
  p.append(pick);
  main.append(p);
  const card = el('div', 'card');
  const { b, cells } = mazeBoard(g, d, { bad: v.bad });
  if (!g.locked) {
    for (let y = 0; y < g.N; y++) {
      for (let x = 0; x < g.N; x++) {
        const c = cells[y][x];
        c.classList.add('edit');
        c.onclick = () => editCell(g, x, y);
      }
    }
  }
  card.append(b);
  card.append(el('p', 'compass', '↑北'));
  if (!g.locked) {
    const tools = el('div', 'tools');
    const tool = (k, label) => {
      const t = btn(label, `tool${UI.tool === k ? ' on' : ''}`, () => { UI.tool = k; renderGame(); });
      t.dataset.tool = k;
      return t;
    };
    tools.append(tool('wall', '🧱 壁⇄部屋'), tool('start', '✦ はじまり'), tool('mirror', '🪞 大鏡を置く'));
    tools.append(btn('↻ 大鏡を回す', 'tool', () => {
      const k = (MIRROR_KINDS.indexOf(d.o) + 1) % MIRROR_KINDS.length;
      d.o = MIRROR_KINDS[k];
      pushDraft();
    }));
    const auto = btn('🎲 おまかせ', 'tool', () => { UI.draftBusy = 0; emit('autoDraft'); });
    auto.id = 'b-auto';
    tools.append(auto);
    card.append(tools);
  }
  if (v.ok) card.append(el('p', 'okline', '✓ 決まりに合っています'));
  else {
    const ul = el('ul', 'errs');
    for (const e of v.errors) ul.append(el('li', '', e));
    card.append(ul);
  }
  const bs = el('div', 'btns');
  if (!g.locked) {
    const lock = btn('この館で決める', 'primary', () => emit('lockMaze', { on: true }), !v.ok);
    lock.id = 'b-lock';
    bs.append(lock);
  } else {
    bs.append(el('p', 'note', '眠り人のキャラ選びを待っています…'));
    bs.append(btn('なおす', 'secondary', () => emit('lockMaze', { on: false })));
  }
  card.append(bs);
  main.append(card);
}

function pushDraft() {
  UI.draftBusy++;
  emit('setDraft', { cells: UI.draft.cells, o: UI.draft.o }, () => { UI.draftBusy = Math.max(0, UI.draftBusy - 1); });
  renderGame();
}

function editCell(g, x, y) {
  const d = UI.draft;
  const i = idx(x, y, g.N);
  const t = d.cells[i];
  if (UI.tool === 'wall') {
    if (t === 'm') { toast('大鏡は「大鏡を置く」で動かしてね'); return; }
    d.cells[i] = t === 'w' ? 'r' : 'w';
  } else if (UI.tool === 'start') {
    if (t === 's') d.cells[i] = 'r';
    else {
      if (t === 'm') { toast('大鏡の上には置けないよ'); return; }
      if (d.cells.filter((c) => c === 's').length >= g.S) { toast(`はじまりは${g.S}つまで。先に1つ外してね`); return; }
      d.cells[i] = 's';
    }
  } else if (UI.tool === 'mirror') {
    if (t === 'm') return;
    const old = d.cells.indexOf('m');
    if (old >= 0) d.cells[old] = 'r';
    d.cells[i] = 'm';
  }
  pushDraft();
}

// ---------- 眠り人（と見学） ----------
const mapOf = (s) => {
  const m = new Map();
  for (const [x, y, t] of s.map) m.set(keyOf(x, y), t);
  return m;
};

// 眠り人の地図（はじまりが真ん中）。opts.ov = { mate, ox, oy }
function sleeperMap(g, s, opts = {}) {
  const N = g.N;
  const n = 2 * N - 1;
  const c0 = N - 1;
  const { el: b, cells } = makeBoard(n, opts.mini ? 'board mini' : 'board');
  const m = mapOf(s);
  for (const [k, t] of m) {
    const [x, y] = k.split(',').map(Number);
    const gx = c0 + x;
    const gy = c0 + y;
    if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
    cells[gy][gx].classList.add(t === 's' ? 's' : t);
  }
  for (const mk of s.marks || []) {
    const gx = c0 + mk.rel[0];
    const gy = c0 + mk.rel[1];
    if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
    const cell = cells[gy][gx];
    if (!cell.querySelector(`.mark.${mk.k}`)) cell.append(el('span', `mark ${mk.k}`, mk.k === 'atk' ? '💥' : '🌑'));
  }
  // 重ねる地図
  if (opts.ov && opts.ov.mate !== null && opts.ov.mate !== undefined) {
    const o = g.sleepers[opts.ov.mate];
    const om = mapOf(o);
    let bad = 0;
    for (const [k, t] of om) {
      const [x, y] = k.split(',').map(Number);
      const gx = c0 + x + opts.ov.ox;
      const gy = c0 + y + opts.ov.oy;
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
      const mine = m.get(keyOf(gx - c0, gy - c0));
      const tt = t === 's' ? 'r' : t;
      const mt = mine === 's' ? 'r' : mine;
      const conflict = mt && mt !== tt;
      if (conflict) bad++;
      const gc = el('span', `ghostcell ${conflict ? 'x' : tt}`);
      gc.style.setProperty('--gc', colorHex(o.color));
      cells[gy][gx].append(gc);
    }
    if (o.pos) {
      const gx = c0 + o.pos[0] + opts.ov.ox;
      const gy = c0 + o.pos[1] + opts.ov.oy;
      if (gx >= 0 && gy >= 0 && gx < n && gy < n) putTokens(cells[gy][gx], [sleeperIcon(o.color, 'tok ghost')]);
    }
    b.dataset.conflicts = bad;
  }
  if (s.pos) {
    const gx = c0 + s.pos[0];
    const gy = c0 + s.pos[1];
    if (gx >= 0 && gy >= 0 && gx < n && gy < n) {
      putTokens(cells[gy][gx], [sleeperIcon(s.color)]);
      cells[gy][gx].classList.add('me-here');
    }
  }
  return { b, cells, c0, m };
}

function whoLine(s, sub) {
  const w = el('div', 'who');
  const av = el('div', 'av');
  av.append(sleeperIcon(s.color, 'tok'));
  w.append(av);
  const t = el('div');
  t.append(el('div', 'nm', `${s.cname}${s.char ? `・${charOf(s.char).icon} ${charOf(s.char).name}` : ''}`));
  t.append(el('div', 'sub', sub || `担当: ${s.pname}${s.connected ? '' : '（通信が切れています）'}`));
  w.append(t);
  return w;
}

function renderSleeper(g, main) {
  if (g.phase === 'build') return renderPick(g, main);
  const mine = g.mine;
  if (!mine.length) {
    const p = el('div', 'panel');
    p.append(el('p', '', '👀 見学中です（眠り人たちの地図が見えます）'));
    main.append(p);
  }
  if (g.startInfo && g.round <= 2) {
    const s = g.sleepers[g.startInfo.i];
    const p = el('div', 'panel');
    p.append(el('p', '', `🪞 最初の手がかり: 大鏡から ${sleeperName(s)} の部屋まで、影の足で ${g.startInfo.d} 歩`));
    main.append(p);
  }
  if (g.phase === 'start') {
    const p = el('div', 'panel gold');
    p.append(el('p', '', '館の主が、だれの距離を言うか選んでいます…'));
    main.append(p);
  }
  if (g.phase === 'plan' && mine.length) renderPlan(g, main);
  if (g.phase === 'ruin') {
    const p = el('div', 'panel');
    p.append(el('p', '', '🕸️ 館の主が影を動かしています…'));
    main.append(p);
  }
  if (g.phase === 'sleep') {
    const p = el('div', 'panel');
    p.append(el('p', 'note', `番を終えた: ${g.sleepers.map((s) => `${s.cname}${s.done ? '✓' : '…'}`).join('・')}`));
    main.append(p);
  }
  if (mine.length) {
    if (mine.length > 1) {
      const tabs = el('div', 'tabs');
      for (const i of mine) {
        const s = g.sleepers[i];
        const t = btn('', `chip${UI.tab === i ? ' on' : ''}`, () => { UI.tab = i; UI.abil = null; renderGame(); });
        const d = el('span', 'dot');
        d.style.background = colorHex(s.color);
        t.append(d, document.createTextNode(`${s.cname}${s.done && g.phase === 'sleep' ? ' ✓' : ''}`));
        t.dataset.tab = i;
        tabs.append(t);
      }
      main.append(tabs);
    }
    renderMine(g, g.sleepers[UI.tab], main);
  }
  renderTeam(g, main);
}

function renderMine(g, s, main) {
  const card = el('div', 'card');
  card.append(whoLine(s, s.tired ? 'つかれ: この晩は身構えられない' : null));
  const ov = UI.ov[s.i] || (UI.ov[s.i] = { mate: null, ox: 0, oy: 0 });
  const { b, cells, c0, m } = sleeperMap(g, s, { ov });
  const active = g.phase === 'sleep' && !s.done && !s.blocked;
  const noCandle = g.cur >= 4;
  // 地図のとなりのマスを押しても動ける
  if (active && s.pos) {
    for (const d of DIR_KEYS) {
      const x = s.pos[0] + DIRS[d][0];
      const y = s.pos[1] + DIRS[d][1];
      const gx = c0 + x;
      const gy = c0 + y;
      if (gx < 0 || gy < 0 || gx >= cells.length || gy >= cells.length) continue;
      const t = m.get(keyOf(x, y));
      if (t === 'w' || (!t && noCandle)) continue;
      cells[gy][gx].classList.add('can');
      cells[gy][gx].onclick = () => emit(t ? 'move' : 'explore', { i: s.i, dir: d });
    }
  }
  card.append(b);
  card.append(el('p', 'compass', '↑北　地図はあなたのはじまり（✦）が真ん中'));
  // 重ねる
  const others = g.sleepers.filter((o) => o.i !== s.i);
  const oc = el('div', 'overlay-ctl');
  const row = el('div', 'pieces');
  row.append(el('span', 'lbl', '仲間の地図を重ねる:'));
  const none = btn('なし', `chip${ov.mate === null ? ' on' : ''}`, () => { ov.mate = null; renderGame(); });
  row.append(none);
  for (const o of others) {
    const c = btn('', `chip${ov.mate === o.i ? ' on' : ''}`, () => { ov.mate = o.i; ov.ox = 0; ov.oy = 0; renderGame(); });
    const d = el('span', 'dot');
    d.style.background = colorHex(o.color);
    c.append(d, document.createTextNode(o.cname));
    c.dataset.ov = o.i;
    row.append(c);
  }
  oc.append(row);
  if (ov.mate !== null) {
    const sh = el('div', 'shift');
    const mv = (dx, dy) => () => { ov.ox += dx; ov.oy += dy; renderGame(); };
    sh.append(btn('←', 'chip', mv(-1, 0)), btn('↑', 'chip', mv(0, -1)), btn('↓', 'chip', mv(0, 1)), btn('→', 'chip', mv(1, 0)), btn('もどす', 'chip', () => { ov.ox = 0; ov.oy = 0; renderGame(); }));
    oc.append(sh);
    const bad = Number(b.dataset.conflicts || 0);
    oc.append(el('p', `note center${bad ? '' : ''}`, bad ? `⚠️ 部屋と壁が合わない所が ${bad} か所（この重ね方はありえない）` : '矛盾なし（この重ね方はありえるかも）'));
  }
  card.append(oc);
  if (g.phase === 'sleep' && g.mine.includes(s.i)) {
    // 方角のボタン
    const pad = el('div', 'dpad');
    for (const d of DIR_KEYS) {
      const x = s.pos[0] + DIRS[d][0];
      const y = s.pos[1] + DIRS[d][1];
      const t = m.get(keyOf(x, y));
      let label;
      let cls = '';
      let dis = s.done || s.blocked;
      if (t === 'w') { label = `${DIR_NAME[d]}は壁`; dis = true; }
      else if (t) { label = `${DIR_NAME[d]}へ移動`; cls = 'mv'; }
      else { label = `${DIR_NAME[d]}を探索\n🕯️ −1`; cls = 'ex'; if (noCandle) dis = true; }
      const bt = btn(label, cls, () => emit(t ? 'move' : 'explore', { i: s.i, dir: d }), dis);
      bt.style.whiteSpace = 'pre-line';
      bt.dataset.d = d;
      pad.append(bt);
    }
    const mid = el('div', 'c', s.blocked ? '壁に\nぶつかった' : s.done ? '番を\n終えた' : 'どっちへ？');
    mid.style.whiteSpace = 'pre-line';
    pad.append(mid);
    card.append(pad);
    // 能力
    const c = charOf(s.char);
    const ab = el('div', 'ability');
    const can = !s.done && !s.fatigue && !noCandle;
    const abtn = btn(`${c.icon} ${c.ability}（🕯️ −1）`, 'abtn', () => {
      if (!c.need) { emit('ability', { i: s.i }); return; }
      UI.abil = UI.abil === s.i ? null : s.i;
      renderGame();
    }, !can);
    abtn.id = 'b-ability';
    ab.append(abtn);
    ab.append(el('p', 'note', s.fatigue ? '能力はつかれ中（2本目のろうそくが燃えつきると、また使える）' : c.desc));
    if (UI.abil === s.i && can) {
      const bs = el('div', 'btns');
      if (c.need === 'mate') for (const o of others) bs.append(btn(`${o.cname}まで`, 'secondary', () => { UI.abil = null; emit('ability', { i: s.i, mate: o.i }); }));
      if (c.need === 'axis') {
        bs.append(btn('南北で見る', 'secondary', () => { UI.abil = null; emit('ability', { i: s.i, axis: 'ns' }); }));
        bs.append(btn('東西で見る', 'secondary', () => { UI.abil = null; emit('ability', { i: s.i, axis: 'ew' }); }));
      }
      if (c.need === 'dir') for (const d of DIR_KEYS) bs.append(btn(DIR_NAME[d], 'secondary', () => { UI.abil = null; emit('ability', { i: s.i, dir: d }); }));
      bs.querySelectorAll('button').forEach((x) => x.classList.add('abil-opt'));
      ab.append(bs);
    }
    if (s.last && s.last.r === g.round) ab.append(el('div', 'res', `${c.icon} ${s.last.text}`));
    card.append(ab);
    const line = el('p', `statusline${s.blocked ? ' warn' : ''}`,
      s.done ? '番を終えました。仲間を待っています' : s.blocked ? '壁にぶつかった。この番はもう動けない（能力は使える）' : noCandle ? 'ろうそくがないので探索はできない（移動はできる）' : '探索（🕯️ −1）か、分かっている部屋へ移動しよう');
    card.append(line);
    const bs = el('div', 'btns');
    const end = btn(s.done ? 'やっぱり続ける' : 'この番を終える', s.done ? 'secondary' : 'primary', () => emit('endSleep', { i: s.i, on: !s.done }));
    end.id = 'b-end';
    bs.append(end);
    card.append(bs);
  } else if (s.last && s.last.r === g.round) {
    const ab = el('div', 'ability');
    ab.append(el('div', 'res', `${charOf(s.char).icon} ${s.last.text}`));
    card.append(ab);
  }
  main.append(card);
}

function renderTeam(g, main) {
  const others = g.sleepers.filter((s) => s.i !== UI.tab);
  if (!others.length) return;
  const card = el('div', 'card');
  card.append(el('h2', '', g.mine.length ? '仲間の地図' : '眠り人の地図'));
  const box = el('div', 'team');
  for (const s of others) {
    const m = el('div', 'mate');
    const sub = g.phase === 'sleep' ? (s.done ? '番を終えた ✓' : s.blocked ? '壁にぶつかった' : '探索中…')
      : g.phase === 'plan' ? (s.planned ? `決めた ✓${s.card ? `・${s.card === 'guard' ? '身構える' : 'うとうと'}` : ''}${s.wake ? '・目覚めに賛成' : ''}` : '選んでいる…')
        : `担当: ${s.pname}`;
    m.append(whoLine(s, sub));
    m.append(sleeperMap(g, s, { mini: true }).b);
    if (s.last && s.last.r >= g.round - 1) m.append(el('div', 'last', `${charOf(s.char).icon} ${s.last.text}`));
    if (!s.connected && g.role !== 'ruin') {
      m.append(el('div', 'last', '📡 担当の人の通信が切れています'));
      m.append(btn('この眠り人を引き受ける', 'ghost small', () => emit('takeOver', { i: s.i })));
    }
    box.append(m);
  }
  card.append(box);
  main.append(card);
}

function renderPick(g, main) {
  const p = el('div', 'panel');
  p.append(el('p', '', g.locked ? '🏚️ 館の主は館を決めました' : '🏚️ 館の主が館を作っています…'));
  p.append(el('p', 'note', '館の主には、館ができあがるまでキャラは見えません'));
  main.append(p);
  if (!g.mine.length) {
    main.append(el('p', 'note center', '👀 見学中です'));
    return;
  }
  for (const i of g.mine) {
    const s = g.sleepers[i];
    const card = el('div', 'card');
    card.append(whoLine(s, s.char ? 'キャラを選んだ ✓（押すと選び直せる）' : 'キャラを選ぼう'));
    const list = el('div', 'chars');
    for (const c of CHARS) {
      const by = g.sleepers.find((o) => o.char === c.key && o.i !== i);
      const b = el('button', `charc${s.char === c.key ? ' on' : ''}`);
      b.type = 'button';
      b.disabled = !!by;
      b.dataset.char = c.key;
      b.dataset.i = i;
      const t = el('div', 't', `${c.icon} ${c.name}`);
      t.append(el('small', '', `「${c.ability}」`));
      if (by) t.append(el('span', 'by', `${by.cname}が選んだ`));
      b.append(t, el('div', 'd', c.desc));
      b.onclick = () => emit('pickChar', { i, key: s.char === c.key ? null : c.key });
      list.append(b);
    }
    card.append(list);
    main.append(card);
  }
}

function renderPlan(g, main) {
  const p = el('div', 'panel gold');
  p.append(el('h3', '', '🃏 カードを伏せる'));
  p.append(el('p', 'note', '館の主の番に影に襲われたとき、「うとうと」ならろうそく −3、「身構える」なら平気。ただし身構えたのに襲われなかったら「つかれ」て、次の晩は身構えられない。'));
  p.append(el('p', 'note', '全員が「目覚めの合図」に賛成すると、その場で答え合わせ。全員が同じ部屋にいれば眠り人の勝ち！'));
  for (const i of g.mine) {
    const s = g.sleepers[i];
    const cur = UI.plan[i] || (UI.plan[i] = { card: s.card || (s.tired ? 'rest' : null), wake: !!s.wake });
    const box = el('div', 'card');
    box.append(whoLine(s, s.tired ? 'つかれ: この晩は身構えられない' : null));
    const cards = el('div', 'cards2');
    const mk = (k, e, t, dis) => {
      const b = el('button', `pcard${cur.card === k ? ' on' : ''}`);
      b.type = 'button';
      b.disabled = dis || s.planned;
      b.dataset.card = k;
      b.dataset.i = i;
      b.append(el('span', 'e', e), document.createTextNode(t));
      b.onclick = () => { cur.card = k; renderGame(); };
      return b;
    };
    cards.append(mk('rest', '😪', 'うとうと', false), mk('guard', '🛡️', s.tired ? '身構える（つかれ）' : '身構える', s.tired));
    box.append(cards);
    const wk = el('label', `wake${cur.wake ? ' on' : ''}`);
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = cur.wake;
    cb.disabled = s.planned;
    cb.dataset.wake = i;
    cb.onchange = () => { cur.wake = cb.checked; renderGame(); };
    wk.append(cb, document.createTextNode('🔔 目覚めの合図に賛成（全員が同じ部屋にいると思う）'));
    box.append(wk);
    const bs = el('div', 'btns');
    if (s.planned) {
      bs.append(el('p', 'note', '決めました。仲間を待っています'));
      bs.append(btn('選び直す', 'secondary', () => emit('unplan', { i })));
    } else {
      const ok = btn('これで決める', 'primary', () => emit('plan', { i, card: cur.card, wake: cur.wake }), !cur.card);
      ok.dataset.plan = i;
      bs.append(ok);
    }
    box.append(bs);
    p.append(box);
  }
  main.append(p);
}

// ---------- おわり・答え合わせ ----------
function stopReplay() {
  clearInterval(UI.rplay);
  UI.rplay = null;
}

function renderEnd(g, main) {
  const r = g.result;
  const win = r.winner === 'sleepers';
  const box = el('div', 'card result');
  box.append(el('span', 'big-e', win ? '☀️' : '🌑'));
  box.append(el('h2', '', win ? '眠り人の勝ち！' : '館の主の勝ち'));
  box.append(el('p', '', {
    wake: '全員が同じ部屋で、一緒に目を覚ました！',
    apart: '目覚めの合図…でも、みんな別の部屋にいた',
    time: 'ろうそくが全部燃えつきて、夢から出られなくなった',
  }[r.reason] || ''));
  box.append(el('p', 'note', `${r.rounds}晩・残りのろうそく ${r.left}${win ? `（スコア ${r.left}）` : ''}`));
  main.append(box);
  // 答え合わせ
  const fr = g.frames || [];
  if (UI.rf === null || UI.rf >= fr.length) UI.rf = Math.max(0, fr.length - 1);
  const card = el('div', 'card');
  card.append(el('h2', '', '🔎 答え合わせ'));
  const { b, cells } = mazeBoard(g, g.maze);
  const f = fr[UI.rf];
  // 通った道（その時までに眠り人がいた部屋に色の点）
  const trail = g.sleepers.map(() => new Set());
  for (let k = 0; k <= UI.rf && k < fr.length; k++) fr[k].s.forEach((p, j) => { if (p) trail[j].add(keyOf(p[0], p[1])); });
  trail.forEach((set, j) => {
    for (const k of set) {
      const [x, y] = k.split(',').map(Number);
      const t = el('span', 'trail');
      t.style.background = colorHex(g.sleepers[j].color);
      t.style.inset = `${18 + j * 7}%`;
      cells[y][x].append(t);
    }
  });
  g.sleepers.forEach((s) => {
    if (!s.start) return;
    cells[s.start[1]][s.start[0]].style.boxShadow = `inset 0 0 0 2px ${colorHex(s.color)}`;
  });
  if (f) placePieces(g, cells, f);
  card.append(b);
  card.append(el('div', 'replay-label', f ? `${f.r}晩め: ${f.a}（ろうそく ${f.c}）` : ''));
  const ctl = el('div', 'replay-ctl');
  const play = btn(UI.rplay ? '⏸ 止める' : '▶ 再生', 'chip', () => {
    if (UI.rplay) { stopReplay(); renderGame(); return; }
    if (UI.rf >= fr.length - 1) UI.rf = 0;
    UI.rplay = setInterval(() => {
      if (!S || !S.g || S.g.phase !== 'end') { stopReplay(); return; }
      if (UI.rf >= fr.length - 1) { stopReplay(); renderGame(); return; }
      UI.rf++;
      renderGame();
    }, 450);
    renderGame();
  });
  play.id = 'b-replay';
  const range = el('input');
  range.type = 'range';
  range.min = 0;
  range.max = Math.max(0, fr.length - 1);
  range.value = UI.rf;
  range.oninput = () => { stopReplay(); UI.rf = Number(range.value); renderGame(); };
  ctl.append(play, btn('‹', 'chip', () => { stopReplay(); UI.rf = Math.max(0, UI.rf - 1); renderGame(); }), range, btn('›', 'chip', () => { stopReplay(); UI.rf = Math.min(fr.length - 1, UI.rf + 1); renderGame(); }));
  card.append(ctl);
  card.append(legend(g));
  main.append(card);
  // 眠り人たちの地図
  const team = el('div', 'card');
  team.append(el('h2', '', '眠り人が作った地図'));
  const tb = el('div', 'team');
  for (const s of g.sleepers) {
    const m = el('div', 'mate');
    m.append(whoLine(s, `担当: ${s.pname}`));
    m.append(sleeperMap(g, s, { mini: true }).b);
    tb.append(m);
  }
  team.append(tb);
  main.append(team);
  const bs = el('div', 'btns');
  if (isHost()) {
    const again = btn('🌙 もう一度あそぶ（待合室へ）', 'primary big', () => emit('again'));
    again.id = 'b-again';
    bs.append(again);
  } else bs.append(el('p', 'note center', 'ホストが次を決めるのを待っています'));
  main.append(bs);
}

// ---------- できごと ----------
function renderLog(g) {
  const ol = $('#g-log');
  ol.textContent = '';
  const list = g.log.slice().reverse();
  for (const l of list.slice(0, 60)) {
    const li = el('li', `${l.kind || ''}${l.to === 'ruin' ? ' ruin' : ''}`, l.text);
    ol.append(li);
  }
  const box = $('#g-logbox');
  const last = g.log.length ? g.log[g.log.length - 1].n : 0;
  if (box.open) UI.logSeen = last;
  const unseen = g.log.filter((l) => l.n > UI.logSeen).length;
  $('#g-lognew').textContent = unseen && !box.open ? `（新しい ${unseen}）` : '';
}
$('#g-logbox').addEventListener('toggle', () => { if (S && S.g) renderLog(S.g); });
