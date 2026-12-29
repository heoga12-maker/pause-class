// 화면 공통 도우미. 학생이 쓴 글은 항상 텍스트로만 넣습니다.
'use strict';
function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false));
  return e;
}
const mmss = t => t == null ? '미정' : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* 저장 불가 */ } }
};
async function post(url, data) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }); }
  catch { throw new Error('연결이 끊겼습니다. 인터넷을 확인해 주세요.'); }
  const o = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(o.error || '처리하지 못했습니다.'), { status: r.status });
  return o;
}
function toast(root, msg) {
  root.querySelector('.toast')?.remove();
  const t = h('div.toast', { role: 'alert' }, msg); root.append(t); setTimeout(() => t.remove(), 4000);
}
function conceptList(list, showMine) {
  const max = Math.max(1, ...list.map(c => c.count));
  return h('ul.concepts', null, list.map(c => h('li' + (showMine && c.mine ? '.mine' : ''), null,
    h('strong', null, c.name), h('span.n', null, `${c.count}명`),
    h('i', { style: `width:${c.count / max * 100}%` }),
    c.note && h('p', null, c.note), showMine && c.mine && h('em', null, '내 생각도 여기에 담겼어요'))));
}
function quizBars(options, counts, answer) {
  const sum = Math.max(1, counts.reduce((a, b) => a + b, 0));
  return h('ol.bars', null, options.map((o, i) => h('li' + (i === answer ? '.right' : ''), null,
    h('i', { style: `width:${counts[i] / sum * 100}%` }), h('span', null, o), h('b', null, (i === answer ? '정답 · ' : '') + counts[i] + '명'))));
}
// 공감을 많이 받은 생각을 1등부터 보여 줍니다.
const topList = list => list.length ? h('ol.top', null, list.map(r => h('li.r' + r.rank, null, h('b.rank', null, r.rank + '등'),
  h('div', null, h('p', null, r.text), r.name && h('b', null, r.name), r.mine && h('em', null, '내 생각'), r.voted && h('em', null, '내가 공감한 생각')), h('span.heart', null, `♥ ${r.n}`)))) : h('p', null, '공감을 받은 생각이 없습니다.');
const termCard = t => h('article.term', null, h('h2', null, t.name), h('p.def', null, t.def), t.desc && h('p', null, t.desc));
