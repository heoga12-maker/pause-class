// 수업 진행 규칙. 서버(Node)와 체험판(브라우저)이 같은 파일을 씁니다.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(this, function () {
  'use strict';
  const MAX_STUDENTS = 60, MAX_TEXT = 300, MAX_NAME = 12, MAX_STOPS = 30;
  const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);
  const fail = m => { const e = new Error(m); e.user = true; throw e; };

  // ── 비슷한 낱말 묶기 (AI 없이) ──
  const STOP = new Set(('그리고 그래서 하지만 그런데 그러나 때문 때문에 정말 너무 매우 아주 조금 많이 많은 모든 우리 나는 저는 제가 내가 나도 저도 이런 그런 저런 이것 그것 저것 ' +
    '이거 그거 있다 있는 있을 있어 있었 없다 없는 없이 같다 같아 같은 같습니다 것 것이 것을 것은 거 수 때 더 좀 잘 못 안 왜 어떻게 무엇 만약 만약에 위해 위해서 대한 대해 대해서 통해 ' +
    '하는 하고 해서 했다 한다 하면 해야 합니다 했습니다 했을 된다 되는 되어 됐다 됩니다 생각 생각이 생각했다 생각한다 생각합니다 생각해요 느꼈다 느낌 느낌이 장면 영상 영상을 사람 사람들 사람들이 사람이 그냥 바로 다시 계속 서로 함께 모두 지금 정도 그때 아니라 있습니다 있었다 들었다 들었습니다 보고 보면 보니').split(' '));
  const JOSA = ['으로부터', '에서는', '에게는', '이라는', '이라고', '으로는', '까지도', '에서', '에게', '한테', '으로', '라는', '라고', '이나', '부터', '까지', '처럼', '보다', '마저', '조차', '들이', '들은', '들을', '들의', '들도', '이다', '입니다', '이에요', '예요', '은', '는', '이', '가', '을', '를', '의', '에', '와', '과', '도', '로', '만', '들'];
  function norm(w) {
    for (const j of JOSA) if (w.length - j.length >= 2 && w.endsWith(j)) return w.slice(0, -j.length);
    return w;
  }
  function common(a, b) { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return a.slice(0, i); }
  function groupWords(items) {
    const groups = new Map(); // 앞 두 글자가 같은 낱말을 한 묶음으로
    const SKIP = new Set(['느꼈', '느껴', '느낄', '생각', '있었', '있을', '없었', '없을', '했을', '됐을', '같았', '싶었', '들었']);
    for (const { sid, text } of items) {
      for (const raw of text.toLowerCase().split(/[^0-9a-z가-힣]+/)) {
        const w = norm(raw);
        if (w.length < 2 || STOP.has(raw) || STOP.has(w) || /^\d+$/.test(w)) continue;
        const key = /^[a-z]/.test(w) ? w : w.slice(0, 2);
        if (SKIP.has(key)) continue;
        const g = groups.get(key) || { forms: new Map(), sids: new Set() };
        g.forms.set(w, (g.forms.get(w) || 0) + 1); g.sids.add(sid); groups.set(key, g);
      }
    }
    const list = [...groups.values()].filter(g => g.sids.size >= 2).map(g => {
      const forms = [...g.forms.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length);
      const stem = forms.map(f => f[0]).reduce(common);
      const name = g.forms.has(stem) ? stem : forms[0][0];
      const past = (name.charCodeAt(name.length - 1) - 0xac00) % 28 === 20; // 받침 ㅆ: '기뻤' → '기뻤다'
      return { name: past ? name + '다' : name, note: '', sids: [...g.sids] };
    });
    return list.sort((a, b) => b.sids.length - a.sids.length || a.name.localeCompare(b.name)).slice(0, 6);
  }

  function cleanStop(s, id) {
    const type = s.type === 'quiz' ? 'quiz' : 'think';
    const q = str(s.q, 200) || (type === 'think' ? '이 장면을 보고 어떤 생각이 들었나요?' : '');
    // 멈출 시점이 아직 정해지지 않았으면 t는 null입니다.
    const out = { id, t: s.t === null || s.t === undefined || s.t === '' ? null : Math.max(0, Math.min(86400, Math.floor(Number(s.t) || 0))), type, q };
    if (type === 'quiz') {
      const src = (Array.isArray(s.options) ? s.options : []).slice(0, 5).map(o => str(o, 80));
      const right = src[Number(s.answer)];
      out.options = src.filter(Boolean);
      if (!q) fail('퀴즈 질문을 적어 주세요.');
      if (out.options.length < 2) fail('퀴즈 보기를 두 개 이상 적어 주세요.');
      if (!right) fail('퀴즈 정답을 골라 주세요.');
      out.answer = out.options.indexOf(right);
    }
    return out;
  }

  function createRoom(opts) {
    const rid = opts.rid;
    const fresh = () => ({ lesson: { title: '', videoId: '', stops: [], terms: [], showNames: false, live: false }, phase: 'lobby', cur: null, card: null, students: {}, answers: {}, votes: {}, ballots: {}, round: 0, hidden: {}, concepts: {}, done: {} });
    let S = fresh(), seq = 0;
    const stop = id => S.lesson.stops.find(s => s.id === id);
    const curStop = () => stop(S.cur) || fail('진행 중인 질문이 없습니다.');
    const answersOf = id => Object.entries(S.answers[id] || {}).filter(([sid]) => S.students[sid]).map(([sid, a]) => ({ sid, ...a }));
    const visible = id => answersOf(id).filter(a => !(S.hidden[id] || {})[a.sid]);
    // ── 공감 투표: 답마다 이번 투표에서만 쓰는 번호를 붙여, 누구 글인지 드러내지 않고 고릅니다 ──
    const ballot = id => { const ok = new Set(visible(id).filter(a => a.text).map(a => a.sid)); return Object.entries(S.ballots[id] || {}).filter(([, sid]) => ok.has(sid)); };
    // 자기 글이나 숨긴 글에 준 하트는 세지 않습니다.
    const hearts = id => {
      const keys = new Map(ballot(id)), by = {}; let n = 0;
      for (const [sid, k] of Object.entries(S.votes[id] || {})) if (S.students[sid] && keys.has(k) && keys.get(k) !== sid) { by[k] = (by[k] || 0) + 1; n++; }
      return { by, n };
    };
    // 하트를 받은 글만 3등까지. 하트 수가 같으면 같은 등수입니다.
    const ranks = id => {
      const { by } = hearts(id), all = Object.entries(by).sort((a, b) => b[1] - a[1]);
      return all.map(([k, n]) => ({ k, n, rank: 1 + all.filter(x => x[1] > n).length })).filter(x => x.rank <= 3);
    };
    const clearVotes = id => { delete S.votes[id]; delete S.ballots[id]; };
    const need = (...p) => { if (!p.includes(S.phase)) fail('지금 단계에서는 할 수 없습니다.'); };

    const host = {
      lesson({ lesson }) {
        need('lobby');
        const l = lesson || {};
        const videoId = str(l.videoId, 20);
        if (videoId && !/^[\w-]{11}$/.test(videoId)) fail('유튜브 주소를 확인해 주세요.');
        const terms = (Array.isArray(l.terms) ? l.terms : []).slice(0, 8).map(t => ({ name: str(t.name, 30), def: str(t.def, 150), desc: str(t.desc, 500) }));
        if (terms.some(t => !t.name || !t.def)) fail('개념 카드에는 이름과 정의를 모두 적어 주세요.');
        const stops = (Array.isArray(l.stops) ? l.stops : []).slice(0, MAX_STOPS).map(s => { const o = cleanStop(s, 's' + (++seq)); if (Number.isInteger(s.term) && terms[s.term]) o.term = s.term; return o; });
        if (stops.every(s => s.t !== null)) stops.sort((a, b) => a.t - b.t);
        S.lesson = { title: str(l.title, 60), videoId, stops, terms, showNames: l.showNames === true, live: l.live === true };
      },
      // 개념 카드를 큰 화면과 학생 휴대폰에 함께 띄웁니다. i가 null이면 닫습니다.
      card({ i }) { need('watch', 'reveal', 'result', 'concepts', 'end'); if (i !== null && !S.lesson.terms[i]) fail('개념 카드를 찾을 수 없습니다.'); S.card = i; },
      live({ on }) { S.lesson.live = on === true; },
      start() { need('lobby'); S.phase = 'watch'; },
      ask({ id, t }) { need('watch'); if (!stop(id)) fail('질문을 찾을 수 없습니다.'); if (stop(id).t === null && Number(t) > 0) stop(id).t = Math.floor(Number(t)); // 처음 연 순간을 멈출 시점으로 기억
        S.card = null; S.cur = id; S.phase = 'ask'; },
      askNow({ t, q }) {
        need('watch');
        if (S.lesson.stops.length >= MAX_STOPS) fail('질문은 30개까지 만들 수 있습니다.');
        const s = cleanStop({ t, q, type: 'think' }, 's' + (++seq));
        S.lesson.stops.push(s); if (S.lesson.stops.every(x => x.t !== null)) S.lesson.stops.sort((a, b) => a.t - b.t);
        S.card = null; S.cur = s.id; S.phase = 'ask';
      },
      reveal() { need('ask'); S.phase = 'reveal'; S.done[S.cur] = true; },
      vote() {
        need('reveal', 'result', 'concepts'); if (curStop().type !== 'think') fail('생각 쓰기 질문에서만 투표할 수 있습니다.');
        const list = visible(S.cur); if (list.length < 2) fail('공개된 답이 두 개 이상이어야 투표할 수 있습니다.');
        clearVotes(S.cur); S.round = (S.round || 0) + 1; S.card = null;
        S.ballots[S.cur] = Object.fromEntries(list.map((a, i) => [`r${S.round}a${i + 1}`, a.sid]));
        S.phase = 'vote';
      },
      result() { need('vote'); S.phase = 'result'; },
      reopen() { need('reveal', 'result', 'concepts'); clearVotes(S.cur); S.card = null; S.phase = 'ask'; if (S.concepts[S.cur]) S.concepts[S.cur].shared = false; },
      hide({ sid, id }) {
        const h = S.hidden[id] = S.hidden[id] || {};
        if (h[sid]) delete h[sid]; else if (S.students[sid]) h[sid] = true;
        const c = S.concepts[id];
        if (c && h[sid]) c.list.forEach(x => { x.sids = x.sids.filter(y => y !== sid); });
      },
      words() { need('reveal', 'result', 'concepts'); this.setDraft(S.cur, groupWords(visible(curStop().id)), 'word'); },
      concepts({ list }) {
        need('concepts');
        const c = S.concepts[S.cur], ok = new Set(visible(S.cur).map(a => a.sid));
        c.list = (Array.isArray(list) ? list : []).slice(0, 8).map(x => ({ name: str(x.name, 30), note: str(x.note, 120), sids: [...new Set(Array.isArray(x.sids) ? x.sids : [])].filter(s => ok.has(s)) })).filter(x => x.name);
      },
      // 다른 곳에서 정리한 결과를 붙여넣어 초안으로 씁니다.
      paste({ list }) {
        need('reveal', 'result', 'concepts'); if (curStop().type !== 'think') fail('생각 쓰기 질문에서만 쓸 수 있습니다.');
        if (!Array.isArray(list) || !list.length) fail('정리 결과를 읽지 못했습니다.');
        this.setDraft(S.cur, [], 'paste'); this.concepts({ list });
      },
      share() { need('concepts'); if (!S.concepts[S.cur].list.length) fail('공유할 개념을 하나 이상 적어 주세요.'); S.concepts[S.cur].shared = true; },
      resume() { need('reveal', 'vote', 'result', 'concepts', 'ask'); S.done[S.cur] = true; S.card = null; S.cur = null; S.phase = 'watch'; },
      end() { need('watch', 'reveal', 'result', 'concepts'); S.card = null; S.cur = null; S.phase = 'end'; },
      back() { need('end'); S.card = null; S.phase = 'watch'; },
      kick({ sid }) { delete S.students[sid]; for (const c of Object.values(S.concepts)) c.list.forEach(x => { x.sids = x.sids.filter(y => y !== sid); }); },
      reset() { const l = S.lesson; S = fresh(); S.lesson = l; },
      setDraft(id, list, by) { S.concepts[id] = { list, by, shared: false }; if (S.cur === id) S.phase = 'concepts'; }
    };
    const HOST = ['lesson', 'card', 'live', 'start', 'ask', 'askNow', 'reveal', 'vote', 'result', 'reopen', 'hide', 'words', 'paste', 'concepts', 'share', 'resume', 'end', 'back', 'kick', 'reset'];

    const api = {
      join(name) {
        name = str(name, MAX_NAME);
        if (!name) fail('이름을 적어 주세요.');
        if (Object.keys(S.students).length >= MAX_STUDENTS) fail('자리가 가득 찼습니다.');
        const used = new Set(Object.values(S.students).map(s => s.name));
        let n = name, i = 2; while (used.has(n)) n = name.slice(0, MAX_NAME - 2) + i++;
        const sid = rid(); S.students[sid] = { name: n, on: 0 };
        return sid;
      },
      has: sid => Object.prototype.hasOwnProperty.call(S.students, sid),
      online(sid, d) { if (api.has(sid)) S.students[sid].on = Math.max(0, S.students[sid].on + d); },
      host(type, data) { if (!HOST.includes(type)) fail('알 수 없는 요청입니다.'); host[type](data || {}); },
      answer(sid, id, a) {
        if (!api.has(sid)) fail('다시 접속해 주세요.');
        if (S.phase !== 'ask' || S.cur !== id) fail('답을 받는 시간이 끝났습니다.');
        const s = curStop();
        let v;
        if (s.type === 'quiz') { const c = Number(a && a.choice); if (!Number.isInteger(c) || !s.options[c]) fail('보기를 골라 주세요.'); v = { choice: c }; }
        else { const text = str(a && a.text, MAX_TEXT); if (!text) fail('생각을 적어 주세요.'); v = { text }; }
        (S.answers[id] = S.answers[id] || {})[sid] = v;
      },
      vote(sid, id, k) {
        if (!api.has(sid)) fail('다시 접속해 주세요.');
        if (S.phase !== 'vote' || S.cur !== id) fail('투표가 끝났습니다.');
        const to = new Map(ballot(id)).get(k); if (!to) fail('고를 수 없는 글입니다.');
        if (to === sid) fail('내 생각에는 공감할 수 없습니다.');
        (S.votes[id] = S.votes[id] || {})[sid] = k;
      },
      hostView() {
        const students = Object.entries(S.students).map(([sid, s]) => ({ sid, name: s.name, on: s.on > 0 }));
        const answers = {};
        for (const s of S.lesson.stops) {
          const { by } = hearts(s.id), got = Object.fromEntries(ballot(s.id).map(([k, sid]) => [sid, by[k] || 0]));
          answers[s.id] = answersOf(s.id).map(a => ({ ...a, name: S.students[a.sid].name, hidden: !!(S.hidden[s.id] || {})[a.sid], hearts: got[a.sid] }));
        }
        let vote = null;
        if (S.phase === 'vote' || S.phase === 'result') {
          const list = ballot(S.cur), keys = new Map(list), v = S.votes[S.cur] || {}, voted = sid => keys.has(v[sid]) && keys.get(v[sid]) !== sid;
          const left = students.filter(x => x.on && !voted(x.sid) && list.some(([, to]) => to !== x.sid)).length;
          vote = { n: hearts(S.cur).n, left, top: ranks(S.cur).map(r => ({ ...r, name: S.students[keys.get(r.k)].name, text: S.answers[S.cur][keys.get(r.k)].text })) };
        }
        return { lesson: S.lesson, phase: S.phase, cur: S.cur, card: S.card, done: S.done, students, answers, vote, concepts: S.concepts };
      },
      // 모든 학생이 함께 보는 내용. 정답과 개념은 공개한 뒤에만 들어갑니다.
      publicView() {
        const v = { title: S.lesson.title, phase: S.phase, showNames: S.lesson.showNames };
        const open = c => c.list.map(x => ({ name: x.name, note: x.note, count: x.sids.length }));
        if (S.card !== null) v.card = S.lesson.terms[S.card];
        if (S.phase === 'end') {
          v.summary = S.lesson.stops.filter(s => S.concepts[s.id] && S.concepts[s.id].shared).map(s => ({ id: s.id, q: s.q, concepts: open(S.concepts[s.id]) }));
          v.terms = S.lesson.terms;
          return v;
        }
        const s = stop(S.cur); if (!s) return v;
        v.stop = { id: s.id, type: s.type, q: s.q, options: s.options };
        if (s.type === 'think') v.live = S.lesson.live;
        if (S.phase !== 'ask') {
          if (s.type === 'quiz') { const vis = visible(s.id); v.answer = s.answer; v.counts = s.options.map((_, i) => vis.filter(a => a.choice === i).length); }
          const c = S.concepts[s.id]; if (c && c.shared && S.phase !== 'vote') v.concepts = open(c);
          if (S.phase === 'result') v.top = ranks(s.id);
        }
        return v;
      },
      wallOf(id) {
        const key = Object.fromEntries(ballot(id).map(([k, sid]) => [sid, k]));
        return visible(id).filter(a => a.text).map(a => { const o = { text: a.text }; if (key[a.sid]) o.k = key[a.sid]; if (S.lesson.showNames) o.name = S.students[a.sid].name; return o; });
      },
      // 학생마다 자기 생각이 담긴 개념의 번호와, 투표에서 자기 글의 번호: { 학생: { 질문: [번호], own_질문: 글 번호 } }
      marks() {
        const m = {};
        for (const [id, c] of Object.entries(S.concepts)) if (c.shared) c.list.forEach((x, i) => x.sids.forEach(sid => { ((m[sid] = m[sid] || {})[id] = m[sid][id] || []).push(i); }));
        for (const [id, b] of Object.entries(S.ballots)) for (const [k, sid] of Object.entries(b)) if (S.students[sid]) (m[sid] = m[sid] || {})['own_' + id] = k;
        return m;
      },
      studentView(sid) {
        if (!api.has(sid)) return { gone: true };
        const pub = api.publicView(), id = S.cur;
        return assemble(pub, { name: S.students[sid].name, mine: (S.answers[id] || {})[sid], vote: (S.votes[id] || {})[sid], wall: id ? api.wallOf(id) : [], marks: api.marks()[sid] });
      },
      // ── 저장소와 주고받기 (학생과 답은 따로 저장합니다) ──
      save() { const { students, answers, votes, ...rest } = S; return rest; },
      load(saved, students, answers, votes) {
        S = { ...fresh(), ...(saved || S), students: {}, answers: {}, votes: votes || {} };
        seq = Math.max(seq, 0, ...S.lesson.stops.map(s => Number(s.id.slice(1)) || 0));
        const used = new Set();
        for (const [sid, s] of Object.entries(students || {}).sort((a, b) => (a[1].at || 0) - (b[1].at || 0) || (a[0] < b[0] ? -1 : 1))) {
          const name = str(s && s.name, MAX_NAME); if (!name) continue;
          let n = name, i = 2; while (used.has(n)) n = name.slice(0, MAX_NAME - 2) + i++;
          used.add(n); S.students[sid] = { name: n, on: s.on ? 1 : 0 };
        }
        for (const s of S.lesson.stops) for (const [sid, a] of Object.entries((answers || {})[s.id] || {}).sort((x, y) => (x[1].at || 0) - (y[1].at || 0))) {
          const v = s.type === 'quiz' ? (s.options[a.choice] ? { choice: a.choice } : null) : (str(a.text, MAX_TEXT) ? { text: str(a.text, MAX_TEXT) } : null);
          if (v) (S.answers[s.id] = S.answers[s.id] || {})[sid] = v;
        }
      }
    };
    return api;
  }
  // 함께 보는 내용에 자기 것(이름, 답, 친구 글, 내 개념 표시)을 더해 학생 화면을 만듭니다.
  function assemble(pub, me) {
    const v = { ...pub, name: me.name }, marks = me.marks || {}, s = pub.stop;
    const mark = (list, id) => list.map((c, i) => ({ ...c, mine: Object.values(marks[id] || []).includes(i) }));
    if (v.summary) v.summary = v.summary.map(x => ({ q: x.q, concepts: mark(x.concepts, x.id) }));
    if (!s) return v;
    if (me.mine) v.mine = me.mine;
    if (v.concepts) v.concepts = mark(v.concepts, s.id);
    if (pub.phase === 'vote' || pub.phase === 'result') {
      const own = marks['own_' + s.id], list = (me.wall || []).filter(w => w.k);
      if (pub.phase === 'vote') {
        v.ballot = list.filter(w => w.k !== own);
        if (v.ballot.some(w => w.k === me.vote)) v.vote = me.vote;
        return v;
      }
      v.top = (pub.top || []).map(r => ({ ...r, ...list.find(w => w.k === r.k), mine: r.k === own, voted: r.k === me.vote })).filter(r => r.text);
    }
    if (s.type === 'think' && (pub.phase !== 'ask' || (pub.live && me.mine))) {
      v.wall = [...(me.wall || [])];
      const own = me.mine ? v.wall.findIndex(w => w.text === me.mine.text) : -1; if (own >= 0) v.wall.splice(own, 1);
    }
    return v;
  }
  return { createRoom, groupWords, assemble };
});
