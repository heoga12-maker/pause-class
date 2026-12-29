// Firebase와 주고받는 부분. 학생은 자기 이름과 답만 쓰고, 나머지는 모두 교사 화면이 씁니다.
'use strict';
const NET = (() => {
  const F = window.FB, cfg = window.FIREBASE_CONFIG || {};
  const ready = !!(cfg.apiKey && cfg.databaseURL);
  let db, auth;
  const at = p => F.ref(db, p);
  function init(name) {
    const app = F.initializeApp(cfg, name); // 교사와 학생의 로그인을 따로 둡니다(같은 브라우저에서도 섞이지 않게).
    auth = F.getAuth(app); db = F.getDatabase(app);
    if (window.FIREBASE_EMULATOR) { F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectDatabaseEmulator(db, '127.0.0.1', 9000); }
  }
  const user = () => new Promise(ok => { const off = F.onAuthStateChanged(auth, u => { off(); ok(u); }); });
  const parse = s => { try { return JSON.parse(s); } catch { return null; } };
  const setup = root => root.replaceChildren(h('main', { style: 'max-width:560px;margin:0 auto;padding:12vh 20px' }, h('h1', null, 'Firebase 연결이 필요합니다'), h('p', null, 'config.js에 Firebase 설정 값을 넣은 뒤 다시 열어 주세요. 순서는 README에 있습니다.')));
  const say = e => {
    const c = String(e && e.code || '');
    if (/permission/i.test(c + e.message)) return new Error('지금은 보낼 수 없습니다. 선생님 화면을 확인해 주세요.');
    if (/network|unavailable/.test(c)) return new Error('연결이 끊겼습니다. 인터넷을 확인해 주세요.');
    if (/operation-not-allowed|admin-restricted/.test(c)) return new Error('Firebase에서 로그인 방법(익명, 이메일)을 켜야 합니다.');
    if (/invalid-credential|wrong-password|user-not-found|invalid-email|missing-password/.test(c)) return new Error('이메일이나 암호가 맞지 않습니다.');
    if (/too-many/.test(c)) return new Error('여러 번 틀렸습니다. 잠시 뒤 다시 해 주세요.');
    console.error(e); return new Error('처리하지 못했습니다. 다시 눌러 주세요.');
  };

  // ── 학생 ──
  async function student(root) {
    if (!ready) return setup(root);
    init('student');
    let uid = null, pub = null, me = undefined, mine = null, marks = null, wall = null, offs = [], offMine = null, mineId = null, vote = null, offVote = null, voteId = null, offWall = null, wallId = null, app;
    const draw = () => {
      if (me === undefined) return;
      if (!me) return app.update({ gone: true });
      if (!pub) return app.update({ phase: 'lobby', title: '', name: me.name });
      app.update(Engine.assemble(pub, { name: me.name, mine: strip(mine), vote, marks, wall }));
    };
    const strip = a => a ? (a.text !== undefined ? { text: a.text } : { choice: a.choice }) : undefined;
    function follow() {
      const s = me && pub && pub.stop;
      if ((s ? s.id : null) !== mineId) {
        if (offMine) offMine(); offMine = null; mine = null; mineId = s ? s.id : null;
        if (s) offMine = F.onValue(at(`answers/${s.id}/${uid}`), x => { mine = x.val(); follow(); draw(); });
      }
      const poll = s && /^(vote|result)$/.test(pub.phase) ? s.id : null;
      if (poll !== voteId) {
        if (offVote) offVote(); offVote = null; vote = null; voteId = poll;
        if (poll) offVote = F.onValue(at(`votes/${poll}/${uid}`), x => { vote = x.val(); draw(); }, () => {});
      }
      // 친구 글은 답을 낸 뒤(바로 보이기)나 공개된 뒤에만 읽을 수 있습니다.
      const want = s && s.type === 'think' && (pub.phase !== 'ask' || (pub.live && mine)) ? s.id : null;
      if (want !== wallId) {
        if (offWall) offWall(); offWall = null; wall = null; wallId = want;
        if (want) offWall = F.onValue(at('wall/' + want), x => { wall = parse(x.val()) || []; draw(); }, () => { offWall = null; wallId = null; setTimeout(follow, 700); });
      }
    }
    function listen() {
      offs.forEach(f => f());
      offs = [
        F.onValue(at('pub/v'), x => { pub = parse(x.val()); follow(); draw(); }),
        F.onValue(at('students/' + uid), x => { me = x.val(); follow(); draw(); if (me && !me.on) online(); }),
        F.onValue(at('marks/' + uid), x => { marks = x.val(); draw(); }),
        F.onValue(at('.info/connected'), x => { if (x.val() && me) online(); })
      ];
    }
    // 새로고침하면 옛 연결이 늦게 끊기며 '나감'으로 바뀔 수 있어, 그때는 다시 '접속'으로 돌립니다.
    const online = async () => { try { await F.onDisconnect(at(`students/${uid}/on`)).set(false); await F.set(at(`students/${uid}/on`), true); } catch { /* 내보내진 학생 */ } };
    app = mountStudent(root, {
      teacher: 'host.html',
      async join(name) {
        name = name.trim(); if (!name) throw new Error('이름을 적어 주세요.');
        try {
          if (!uid) uid = (await F.signInAnonymously(auth)).user.uid;
          await F.set(at('students/' + uid), { name: name.slice(0, 12), at: F.serverTimestamp(), on: true });
        } catch (e) { throw /permission/i.test(String(e.code) + e.message) ? new Error('아직 수업이 열리지 않았습니다. 선생님이 교사 화면을 연 뒤 다시 눌러 주세요.') : say(e); }
        listen(); online();
      },
      async answer(id, a) {
        const v = a.text !== undefined ? { text: a.text.trim() } : { choice: a.choice };
        if (v.text === '') throw new Error('생각을 적어 주세요.');
        try { await F.set(at(`answers/${id}/${uid}`), { ...v, at: F.serverTimestamp() }); } catch (e) { throw say(e); }
      },
      async vote(id, k) { try { await F.set(at(`votes/${id}/${uid}`), k); } catch (e) { throw say(e); } },
      leave() {}
    });
    const u = await user();
    if (u) { uid = u.uid; listen(); } else app.joinForm();
  }

  // ── 교사 ──
  function teacher(root, start) {
    if (!ready) return setup(root);
    init('teacher');
    const form = msg => {
      const m = h('input', { id: 'mail', type: 'email', autocomplete: 'username' }), p = h('input', { id: 'pw', type: 'password', autocomplete: 'current-password' });
      root.replaceChildren(h('main', { style: 'max-width:420px;margin:0 auto;padding:12vh 20px' }, h('h1', null, '교사 모드'), h('form', { onsubmit: async e => { e.preventDefault(); try { await F.signInWithEmailAndPassword(auth, m.value.trim(), p.value); enter(); } catch (x) { toast(root, say(x).message); } } },
        h('label', { htmlFor: 'mail' }, '이메일'), m, h('label', { htmlFor: 'pw' }, '암호'), p, h('div.actions', null, h('button.go', null, '들어가기')))));
      if (msg) toast(root, msg);
    };
    async function enter() {
      const uid = auth.currentUser.uid;
      try {
        // 처음 로그인한 교사 계정이 이 수업의 주인이 됩니다. 그 뒤에는 바꿀 수 없습니다.
        let own = (await F.get(at('teacher'))).val();
        if (!own) { await F.set(at('teacher'), uid); own = uid; }
        if (own !== uid) { await F.signOut(auth); return form('이 수업의 교사로 등록된 계정이 아닙니다.'); }
      } catch (e) { return form(say(e).message); }
      root.replaceChildren(); start(store_(), root);
    }
    user().then(u => u ? enter() : form());
  }

  // 교사 화면이 쓰는 수업 자료. publish가 true인 화면이 학생에게 보일 내용을 만들어 올립니다.
  function store_() {
    const room = Engine.createRoom({ rid: () => '' });
    let saved, students, answers, votes, onView = () => {}, publish = false, sent = {}, timer = null;
    const got = () => saved !== undefined && students !== undefined && answers !== undefined && votes !== undefined;
    function outgoing() {
      const st = room.save(), out = { 'pub/phase': st.phase, 'pub/cur': st.cur, 'pub/live': !!st.lesson.live, 'pub/v': JSON.stringify(room.publicView()) };
      if (st.cur && st.lesson.stops.find(s => s.id === st.cur).type === 'think') out['wall/' + st.cur] = JSON.stringify(room.wallOf(st.cur));
      const m = room.marks(); out.marks = Object.keys(m).length ? m : null;
      return out;
    }
    function changes() { // 바뀐 것만 보냅니다.
      const o = {}; for (const [k, v] of Object.entries(outgoing())) { const j = JSON.stringify(v); if (sent[k] !== j) { o[k] = v; sent[k] = j; } } return o;
    }
    const push = extra => { const o = { ...changes(), ...extra }; return Object.keys(o).length ? F.update(at('/'), o).catch(e => { sent = {}; throw e; }) : Promise.resolve(); };
    function refresh() {
      if (!got()) return;
      room.load(saved, students, answers, votes); onView(room.hostView());
      if (publish && !timer) timer = setTimeout(() => { timer = null; push().catch(e => console.error(e)); }, 150);
    }
    F.onValue(at('private/state'), x => { saved = parse(x.val()); if (!saved) { const r = Engine.createRoom({ rid: () => '' }); r.host('lesson', { lesson: LESSON }); saved = r.save(); } refresh(); });
    F.onValue(at('students'), x => { students = x.val() || {}; refresh(); });
    F.onValue(at('answers'), x => { answers = x.val() || {}; refresh(); });
    F.onValue(at('votes'), x => { votes = x.val() || {}; refresh(); });
    return {
      publish() { // 교사 화면이 열려 있을 때만 새 학생이 들어올 수 있습니다.
        publish = true;
        F.onValue(at('.info/connected'), async x => { if (!x.val()) return; await F.onDisconnect(at('pub/open')).set(false); await F.set(at('pub/open'), true); });
        F.onValue(at('pub/open'), x => { if (x.val() === false) F.set(at('pub/open'), true).catch(() => {}); }); // 새로고침 뒤 옛 연결이 늦게 끊겨도 열어 둡니다.
        refresh();
      },
      watch(fn) { onView = fn; if (got()) fn(room.hostView()); },
      async act(type, data) {
        try { room.host(type, data); } catch (e) { if (e.user) throw e; throw say(e); }
        const extra = { 'private/state': JSON.stringify(room.save()) };
        if (type === 'kick') { extra['students/' + data.sid] = null; for (const id of Object.keys(answers)) if (answers[id][data.sid]) extra[`answers/${id}/${data.sid}`] = null; for (const id of Object.keys(votes)) if (votes[id][data.sid]) extra[`votes/${id}/${data.sid}`] = null; }
        if (type === 'vote' || type === 'reopen') extra['votes/' + room.save().cur] = null; // 새로 투표하면 앞의 하트는 지웁니다.
        if (type === 'reset') { extra.students = null; extra.answers = null; extra.votes = null; extra.wall = null; extra.marks = null; sent = {}; }
        try { const o = type === 'reset' ? { ...changes(), ...extra } : null; await (o ? F.update(at('/'), o) : push(extra)); }
        catch (e) { sent = {}; refresh(); throw say(e); }
      }
    };
  }
  return { student, teacher };
})();
