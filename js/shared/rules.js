// ユメアワセ: ルールの数字と館の決まり（サーバーと画面で同じもの）
//   ルールの決めごとはソースの README.md（2026-11-23 決定）
//   座標は (x, y)。x は西→東、y は北→南（y=0 が北の端）

export const MIN_SLEEPERS = 2;
export const MAX_SLEEPERS = 4;
export const MAX_PLAYERS = 12; // 館の主1＋眠り人4＋見学

export const DIRS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
export const DIR_KEYS = ['n', 'e', 's', 'w'];
export const DIR_NAME = { n: '北', e: '東', s: '南', w: '西' };
export const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };

// 大鏡の出口（I字: ns・ew、L字: ne・es・sw・wn）。影は出口の向きからだけ出られる
export const MIRROR_KINDS = ['ns', 'ew', 'ne', 'es', 'sw', 'wn'];
export const mirrorExits = (o) => (MIRROR_KINDS.includes(o) ? o.split('') : []);

// 館の大きさと壁の最低の数（眠り人4人は 6×6）
export const sizeFor = (S) => (S >= 4 ? 6 : 5);
export const minWallsFor = (N) => (N >= 6 ? 7 : 5);

// ろうそく（制限時間）。元の枚数 × 長さ。「ふつう」は元より少し短め（眠り人が勝ちやすいので）
//   4人の数はまだ仮（遊んでみて決める・メモ 8-4）
const BASE_CANDLES = { 2: [7, 9, 11, 13], 3: [11, 11, 14, 14], 4: [13, 13, 16, 16] };
export const CANDLE_LENS = [
  { key: 'long', name: '長い', mul: 1.0 },
  { key: 'normal', name: 'ふつう', mul: 0.9 },
  { key: 'short', name: '短い', mul: 0.8 },
];
export function candlesFor(S, len = 'normal') {
  const base = BASE_CANDLES[S] || BASE_CANDLES[2];
  const m = (CANDLE_LENS.find((c) => c.key === len) || CANDLE_LENS[1]).mul;
  return base.map((n) => Math.max(3, Math.round(n * m)));
}

// 持ち時間（秒・0 はなし）。build=館づくり、start=最初の距離を選ぶ、sleep=眠り人の番、plan=カード選び、ruin=館の主の番
export const TIMERS = [
  { key: 'none', name: 'なし', build: 0, start: 0, sleep: 0, plan: 0, ruin: 0 },
  { key: 'slow', name: 'ゆっくり', build: 300, start: 60, sleep: 180, plan: 60, ruin: 120 },
  { key: 'normal', name: 'ふつう', build: 300, start: 45, sleep: 120, plan: 45, ruin: 90 },
  { key: 'fast', name: 'はやい', build: 180, start: 30, sleep: 60, plan: 30, ruin: 60 },
];
export const timerOf = (key) => TIMERS.find((t) => t.key === key) || TIMERS[0];

export const CPU_LEVELS = [
  { key: 'easy', name: 'やさしい' },
  { key: 'normal', name: 'ふつう' },
  { key: 'hard', name: 'つよい' },
];

export const ATTACK_COST = 3;    // 襲う・のみこむが当たったとき
export const ENCOUNTER_COST = 1; // 出くわす
export const ABILITY_COST = 1;   // 能力を使うたび
export const START_TOKENS = 2;   // 影の歩数（フェイズ1〜3が終わるたびに +1）

export const COLORS = [
  { key: 'momo', name: 'もも', hex: '#ff8fb1' },
  { key: 'sora', name: 'そら', hex: '#7cc6ff' },
  { key: 'wakaba', name: 'わかば', hex: '#9be38b' },
  { key: 'yuzu', name: 'ゆず', hex: '#ffd36b' },
];

// 眠り人7人（元のゲームと1対1で対応しないように作り直したもの・メモ 7-2）
//   need: 使うときに選ぶもの（mate=仲間・axis=南北か東西・dir=方角）
export const CHARS = [
  { key: 'pianist', name: 'ピアニスト', icon: '🎹', ability: '呼び合う音色', need: 'mate',
    desc: '仲間を1人選ぶ。その仲間まで縦と横に何マス離れているか（縦の差＋横の差）が分かる。同じ部屋か隣なら「すぐ近く」とだけ分かる' },
  { key: 'astro', name: '天文学者', icon: '🔭', ability: '星読み', need: 'axis',
    desc: '「南北」か「東西」を選ぶ。自分が館の北寄り・真ん中・南寄り（西寄り・真ん中・東寄り）のどこにいるか分かる' },
  { key: 'photo', name: '写真家', icon: '📷', ability: 'フラッシュ', need: 'dir',
    desc: '方角を1つ選ぶ。その方向にまっすぐ、壁に当たるまで部屋がいくつ続くか分かり、地図に描かれる。自分は動かない' },
  { key: 'cat', name: '猫を抱いた少女', icon: '🐈‍⬛', ability: '毛を逆立てる猫', need: null,
    desc: '自分から縦横の差の合計が2マス以内に、影と大影が合わせて何体いるか分かる（方向は分からない）' },
  { key: 'maid', name: 'ランプ係のメイド', icon: '🪔', ability: '灯りをともす', need: null,
    desc: '自分のいる部屋に灯りを置く。次の館の主の番が終わるまで、影と大影はその部屋に入れず、通り抜けもできない' },
  { key: 'sleepwalker', name: '夢遊病の令嬢', icon: '🌙', ability: 'ねぼけ歩き', need: null,
    desc: 'この番のあいだは、壁にぶつかっても止まらずに探索を続けられる（ぶつかったあとに使ってもよい）' },
  { key: 'seer', name: '占い師', icon: '🔮', ability: '水晶の鏡', need: null,
    desc: '大鏡（影が出てくる所）が、自分から見て8方角のどちらにあるか分かる' },
];
export const charOf = (key) => CHARS.find((c) => c.key === key) || null;

// ---------- 館（cells は N*N の文字の並び: r=部屋 w=壁 s=眠り人のはじまりの部屋 m=大鏡） ----------
export const idx = (x, y, N) => y * N + x;
export const inB = (x, y, N) => x >= 0 && y >= 0 && x < N && y < N;
export const isRoom = (c) => c === 'r' || c === 's';
export const xyOf = (i, N) => [i % N, Math.floor(i / N)];

export function mirrorPos(cells, N) {
  const i = cells.indexOf('m');
  return i < 0 ? null : xyOf(i, N);
}

// 館の決まりを確かめる。{ ok, errors: [文], bad: [マスの番号] }
export function validateMaze(cells, N, o, S) {
  const errors = [];
  const bad = new Set();
  if (!Array.isArray(cells) || cells.length !== N * N || cells.some((c) => !['r', 'w', 's', 'm'].includes(c))) {
    return { ok: false, errors: ['館の形がこわれているよ'], bad: [] };
  }
  const minW = minWallsFor(N);
  const walls = cells.filter((c) => c === 'w').length;
  if (walls < minW) errors.push(`壁は${minW}マス以上にしてね（いま${walls}マス）`);
  const ms = cells.map((c, i) => (c === 'm' ? i : -1)).filter((i) => i >= 0);
  if (ms.length !== 1) {
    errors.push('大鏡はちょうど1つ置いてね');
    ms.forEach((i) => bad.add(i));
  }
  const starts = cells.map((c, i) => (c === 's' ? i : -1)).filter((i) => i >= 0);
  if (starts.length !== S) errors.push(`眠り人のはじまりの部屋は${S}つ置いてね（いま${starts.length}つ）`);
  const near = (i, j) => {
    const [x1, y1] = xyOf(i, N);
    const [x2, y2] = xyOf(j, N);
    return Math.abs(x1 - x2) + Math.abs(y1 - y2) === 1;
  };
  let adjStart = false;
  for (let a = 0; a < starts.length; a++) {
    for (let b = a + 1; b < starts.length; b++) {
      if (near(starts[a], starts[b])) { adjStart = true; bad.add(starts[a]); bad.add(starts[b]); }
    }
  }
  if (adjStart) errors.push('はじまりの部屋どうしを縦横に並べないでね（ななめはOK）');
  if (ms.length === 1) {
    const m = ms[0];
    if (starts.some((s) => near(s, m))) {
      errors.push('はじまりの部屋を大鏡のとなりに置かないでね');
      starts.filter((s) => near(s, m)).forEach((s) => bad.add(s));
      bad.add(m);
    }
    const ex = mirrorExits(o);
    if (ex.length !== 2) errors.push('大鏡の向きがおかしいよ');
    const [mx, my] = xyOf(m, N);
    for (const d of ex) {
      const x = mx + DIRS[d][0];
      const y = my + DIRS[d][1];
      if (!inB(x, y, N)) { errors.push(`大鏡の${DIR_NAME[d]}の出口が館の外を向いているよ`); bad.add(m); continue; }
      const c = cells[idx(x, y, N)];
      if (c !== 'r') { errors.push(`大鏡の${DIR_NAME[d]}の出口の先は、ふつうの部屋にしてね`); bad.add(idx(x, y, N)); }
    }
  }
  // 部屋（r と s）はぜんぶ1つにつながっていること
  const rooms = cells.map((c, i) => (isRoom(c) ? i : -1)).filter((i) => i >= 0);
  if (rooms.length) {
    const seen = new Set([rooms[0]]);
    const q = [rooms[0]];
    while (q.length) {
      const [x, y] = xyOf(q.shift(), N);
      for (const d of DIR_KEYS) {
        const nx = x + DIRS[d][0];
        const ny = y + DIRS[d][1];
        if (!inB(nx, ny, N)) continue;
        const j = idx(nx, ny, N);
        if (!seen.has(j) && isRoom(cells[j])) { seen.add(j); q.push(j); }
      }
    }
    const lost = rooms.filter((i) => !seen.has(i));
    if (lost.length) {
      errors.push('部屋がぜんぶつながるようにしてね（とじこめられた部屋があるよ）');
      lost.forEach((i) => bad.add(i));
    }
  }
  return { ok: errors.length === 0, errors, bad: [...bad] };
}

// 影の通り道の距離（大鏡から出口を通って何歩か）。blocked は通れないマスの番号の集合（灯り）
export function shadowDistances(cells, N, o, blocked = new Set()) {
  const dist = new Array(N * N).fill(Infinity);
  const m = mirrorPos(cells, N);
  if (!m) return dist;
  const q = [];
  for (const d of mirrorExits(o)) {
    const x = m[0] + DIRS[d][0];
    const y = m[1] + DIRS[d][1];
    if (!inB(x, y, N)) continue;
    const j = idx(x, y, N);
    if (!isRoom(cells[j]) || blocked.has(j)) continue;
    dist[j] = 1;
    q.push(j);
  }
  while (q.length) {
    const i = q.shift();
    const [x, y] = xyOf(i, N);
    for (const d of DIR_KEYS) {
      const nx = x + DIRS[d][0];
      const ny = y + DIRS[d][1];
      if (!inB(nx, ny, N)) continue;
      const j = idx(nx, ny, N);
      if (dist[j] !== Infinity || !isRoom(cells[j]) || blocked.has(j)) continue;
      dist[j] = dist[i] + 1;
      q.push(j);
    }
  }
  return dist;
}

// 部屋から部屋への距離（影が館の中を歩くとき）。from はマスの番号の並び
export function roomDistances(cells, N, from, blocked = new Set()) {
  const dist = new Array(N * N).fill(Infinity);
  const q = [];
  for (const i of from) {
    if (dist[i] === 0) continue;
    dist[i] = 0;
    q.push(i);
  }
  while (q.length) {
    const i = q.shift();
    const [x, y] = xyOf(i, N);
    for (const d of DIR_KEYS) {
      const nx = x + DIRS[d][0];
      const ny = y + DIRS[d][1];
      if (!inB(nx, ny, N)) continue;
      const j = idx(nx, ny, N);
      if (dist[j] !== Infinity || !isRoom(cells[j]) || blocked.has(j)) continue;
      dist[j] = dist[i] + 1;
      q.push(j);
    }
  }
  return dist;
}

// 8方角の名前（dx, dy はこちらから見た相手の向き）
export function dir8(dx, dy) {
  const ns = dy < 0 ? '北' : dy > 0 ? '南' : '';
  const ew = dx > 0 ? '東' : dx < 0 ? '西' : '';
  return ns + ew || 'ここ';
}

// 星読みの答え（axis: 'ns' か 'ew'）
export function starRegion(pos, N, axis) {
  const v = axis === 'ew' ? pos[0] : pos[1];
  const [lo, mid, hi] = axis === 'ew' ? ['西寄り', '真ん中', '東寄り'] : ['北寄り', '真ん中', '南寄り'];
  if (N % 2 === 1) {
    const c = (N - 1) / 2;
    return v < c ? lo : v > c ? hi : mid;
  }
  return v < N / 2 ? lo : hi;
}

export const keyOf = (dx, dy) => `${dx},${dy}`;
