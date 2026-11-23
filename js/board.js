// ユメアワセ: 盤とコマの絵（館の主の盤・眠り人の地図・答え合わせ）
import { COLORS, mirrorExits } from './shared/rules.js?v=0.1.0';

export const colorHex = (key) => (COLORS.find((c) => c.key === key) || COLORS[0]).hex;

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

const NS = 'http://www.w3.org/2000/svg';
function svg(html, cls = 'tok') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 40 40');
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = html;
  return s;
}

// 眠り人: ナイトキャップの色で見分ける
export function sleeperIcon(color, cls = 'tok') {
  const c = colorHex(color);
  return svg(`<path d="M8 21 Q11 5 30 7 Q25 12 29 20 Z" fill="${c}"/><circle cx="31" cy="7.5" r="3.4" fill="#fff"/>`
    + '<circle cx="19" cy="25" r="11" fill="#ffe8d4"/>'
    + '<path d="M13 25 q2.2 2.2 4.4 0 M21 25 q2.2 2.2 4.4 0" stroke="#5b4a6e" stroke-width="1.8" fill="none" stroke-linecap="round"/>'
    + '<ellipse cx="13" cy="29" rx="2" ry="1.2" fill="#ffb3c4" opacity=".8"/><ellipse cx="25.5" cy="29" rx="2" ry="1.2" fill="#ffb3c4" opacity=".8"/>', cls);
}

export function shadowIcon(cls = 'tok') {
  return svg('<path d="M7 35 Q5 11 20 7 Q35 11 33 35 Q30 31 27 35 Q23.5 31 20 35 Q16.5 31 13 35 Q10 31 7 35Z" fill="#191030" stroke="#6b4fb8" stroke-width="1.2"/>'
    + '<ellipse cx="15" cy="20" rx="3" ry="4" fill="#ff5d7a"/><ellipse cx="25" cy="20" rx="3" ry="4" fill="#ff5d7a"/>', cls);
}

export function bigIcon(cls = 'tok') {
  return svg('<path d="M3 37 Q1 6 20 3 Q39 6 37 37 Q33 32 29 37 Q24.5 32 20 37 Q15.5 32 11 37 Q7 32 3 37Z" fill="#2a0f3a" stroke="#d14fff" stroke-width="1.5"/>'
    + '<ellipse cx="12" cy="17" rx="3" ry="4" fill="#ffde59"/><ellipse cx="28" cy="17" rx="3" ry="4" fill="#ffde59"/><ellipse cx="20" cy="25" rx="3.4" ry="4.4" fill="#ffde59"/>', cls);
}

export function mirrorIcon(cls = 'tok') {
  return svg('<ellipse cx="20" cy="19" rx="11" ry="14" fill="#9fb4ff" opacity=".35" stroke="#f5c76a" stroke-width="3"/>'
    + '<path d="M14 12 Q17 9 21 10" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/><rect x="17" y="33" width="6" height="4" rx="1" fill="#f5c76a"/>', cls);
}

export function lampIcon(cls = 'tok') {
  return svg('<path d="M20 6 Q26 15 20 21 Q14 15 20 6Z" fill="#ffcc55"/><path d="M8 24 h24 q-2 8 -12 8 q-10 0 -12 -8Z" fill="#d79a3b"/>', cls);
}

// 盤をつくる。n×n のマスを返す（cells[y][x]）
export function makeBoard(n, cls = 'board') {
  const b = el('div', cls);
  b.style.setProperty('--n', n);
  const cells = [];
  for (let y = 0; y < n; y++) {
    const row = [];
    for (let x = 0; x < n; x++) {
      const c = el('div', 'cell');
      c.dataset.x = x;
      c.dataset.y = y;
      b.appendChild(c);
      row.push(c);
    }
    cells.push(row);
  }
  return { el: b, cells };
}

export function putTokens(cell, toks) {
  for (const t of toks) cell.appendChild(t);
  if (cell.querySelectorAll('.tok').length > 1) cell.classList.add('many');
}

export function addExits(cell, o) {
  for (const d of mirrorExits(o)) {
    const a = el('span', `exit ${d}`, { n: '▲', s: '▼', e: '▶', w: '◀' }[d]);
    cell.appendChild(a);
  }
}
