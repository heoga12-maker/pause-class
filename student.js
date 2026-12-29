'use strict';
// net: { join(name), answer(id, a), vote(id, k), leave() }
function mountStudent(root, net) {
  root.classList.add('student');
  let last = '', view = null, editing = false;
  const drafts = {};
  const err = e => toast(root, e.message);
  const paint = (...k) => root.replaceChildren(...k);
  const friendWall = v => [h('h2', null, `친구들 생각 ${v.wall.length}개`), h('ul.wall', null, v.wall.map(a => h('li', null, a.name && h('b', null, a.name), a.text)))];
  function joinForm(msg) {
    last = ''; view = null;
    const input = h('input', { id: 'nick', maxLength: 12, placeholder: '예: 김하늘', autocomplete: 'off' });
    paint(h('main.mid', null, h('div.pause', { 'aria-hidden': 'true' }), h('h1', null, '수업에 들어가기'), h('p', null, msg || '이름을 적어 주세요. 내 생각과 함께 선생님 화면에 보여요.'),
      h('form', { onsubmit: async ev => { ev.preventDefault(); try { await net.join(input.value); } catch (e) { err(e); } } },
        h('label', { htmlFor: 'nick' }, '이름'), input, h('button.go', null, '들어가기')), net.teacher && h('a.tmode', { href: net.teacher }, '교사 모드로 들어가기')));
  }
  function wait(title, text) { return h('main.mid', null, h('div.pause', { 'aria-hidden': 'true' }), h('h1', null, title), h('p', null, text)); }
  function form(v) {
    const s = v.stop;
    const send = async a => { try { editing = false; await net.answer(s.id, a); last = ''; } catch (e) { editing = true; err(e); } };
    if (s.type === 'quiz') return h('main', null, h('h1', null, s.q),
      h('div.opts', null, s.options.map((o, i) => h('button' + (v.mine && v.mine.choice === i ? '.on' : ''), { onclick: () => send({ choice: i }) }, o))),
      h('p.hint', null, v.mine ? '골랐어요. 마감 전까지 바꿀 수 있어요.' : '보기를 하나 골라 주세요.'));
    if (v.mine && !editing) return h('main', null, h('h1', null, s.q), h('blockquote', null, v.mine.text),
      h('p.hint', null, (v.live ? '보냈어요. 친구들 생각이 바로 나타나요.' : '보냈어요. 선생님이 공개할 때까지 기다려 주세요.')),
      h('button.sub', { onclick: () => { editing = true; last = ''; update(view); } }, '고쳐 쓰기'), v.wall && friendWall(v));
    const n = h('span', null), ta = h('textarea', { id: 'think', rows: 6, maxLength: 300, value: drafts[s.id] ?? (v.mine ? v.mine.text : ''), placeholder: '떠오른 생각을 자유롭게 적어 보세요.', oninput: () => { drafts[s.id] = ta.value; count(); } });
    const count = () => { n.textContent = `${ta.value.length}/300`; }; count();
    return h('main', null, h('h1', null, s.q), h('form', { onsubmit: ev => { ev.preventDefault(); send({ text: ta.value }); } },
      h('label', { htmlFor: 'think' }, '내 생각 ', n), ta, h('p.hint', null, (v.live ? '보내면 바로 ' : '공개되면 ') + (v.showNames ? '내 이름과 함께 모두에게 보여요.' : '내 이름과 함께 선생님 화면에 보여요.')), h('button.go', null, '보내기')));
  }
  function ballot(v) {
    const pick = async k => { try { await net.vote(v.stop.id, k); } catch (e) { err(e); } };
    return h('main', null, h('h1', null, v.stop.q), h('h2', null, '공감하는 생각에 하트를 주세요'),
      h('p.hint', null, v.vote ? '하트를 줬어요. 투표가 끝나기 전까지 바꿀 수 있어요.' : '하트는 1개예요. 내 생각은 목록에 나오지 않아요.'),
      h('div.ballot', null, v.ballot.map(w => h('button' + (w.k === v.vote ? '.on' : ''), { type: 'button', 'aria-pressed': String(w.k === v.vote), onclick: () => pick(w.k) }, h('span', null, w.name && h('b', null, w.name), w.text), h('i', { 'aria-hidden': 'true' }, w.k === v.vote ? '♥' : '♡')))));
  }
  function result(v) {
    const s = v.stop, k = [v.card && termCard(v.card), h('h1', null, s.q)];
    if (v.top) k.push(h('h2', null, '공감을 많이 받은 생각'), topList(v.top));
    if (v.concepts) k.push(h('h2', null, '우리가 함께 찾은 개념'), conceptList(v.concepts, true));
    if (s.type === 'quiz') {
      k.push(h('p.verdict', null, !v.mine ? '이번 문제는 답을 내지 않았어요.' : v.mine.choice === v.answer ? '맞혔어요!' : '아쉬워요. 정답을 확인해 보세요.'), quizBars(s.options, v.counts, v.answer));
    } else {
      if (v.mine) k.push(h('h2', null, '내 생각'), h('blockquote', null, v.mine.text));
      k.push(friendWall(v));
    }
    return h('main', null, k);
  }
  function update(v) {
    if (v.gone) { net.leave(); return joinForm('이름을 다시 적어 주세요.'); }
    const prev = view; view = v;
    if (!prev || !prev.stop || !v.stop || prev.stop.id !== v.stop.id) editing = false;
    // 쓰는 중에 친구들 답이 들어와도 입력칸을 다시 그리지 않습니다.
    if (prev && prev.stop && v.phase === 'ask' && prev.phase === 'ask' && prev.stop.id === v.stop.id && last && root.querySelector('#think') && (editing || !v.mine)) return;
    const sig = JSON.stringify(v); if (sig === last) return; last = sig;
    const body = v.card && v.phase === 'watch' ? h('main', null, termCard(v.card)) : v.phase === 'lobby' ? wait('들어왔어요', '곧 수업을 시작해요.')
      : v.phase === 'watch' ? wait('앞 화면을 보세요', '영상이 멈추면 여기에 질문이 나타나요.')
      : v.phase === 'end' ? h('main', null, h('h1', null, '오늘 함께 찾은 개념'), v.summary.length ? v.summary.map(x => [h('h2', null, x.q), conceptList(x.concepts, true)]) : h('p', null, '수업이 끝났어요. 수고했어요.'), v.terms.length > 0 && [h('h2', null, '오늘의 역사 개념'), v.terms.map(termCard)])
      : v.phase === 'ask' ? form(v) : v.phase === 'vote' ? ballot(v) : result(v);
    paint(h('header', null, h('b', null, v.title || '멈춤 수업'), h('span', null, v.name)), body);
  }
  return { update, joinForm };
}
