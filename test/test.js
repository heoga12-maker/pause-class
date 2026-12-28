// 서버를 띄워 교사 1명과 학생 28명의 수업 한 번을 확인합니다.  실행: npm test
'use strict';
const assert = require('assert'), http = require('http'), { spawn } = require('child_process'), path = require('path');
const PORT = 3987, base = `http://127.0.0.1:${PORT}`, KEY = 'test-key';
const wait = ms => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, HOST_KEY: KEY, ANTHROPIC_API_KEY: '' }, stdio: 'inherit' });
const post = async (u, b) => { const r = await fetch(base + u, { method: 'POST', body: JSON.stringify(b) }); return { code: r.status, ...(await r.json()) }; };
const host = (type, data) => post('/api/host', { key: KEY, type, data });
const good = async p => { const r = await p; assert.strictEqual(r.code, 200, r.error); return r; };
function listen(q) { const c = { v: null }; http.get(base + '/events?' + q, r => { let b = ''; r.on('data', d => { b += d; const p = b.split('\n\n'); b = p.pop(); for (const x of p) if (x.startsWith('data: ')) c.v = JSON.parse(x.slice(6)); }); r.on('error', () => {}); }).on('error', () => {}); return c; }

(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/healthz'); break; } catch { await wait(100); } }
  assert.strictEqual((await post('/api/host', { key: 'x', type: 'start' })).code, 403);
  assert.strictEqual((await fetch(base + '/server.js')).status, 404);
  const H = listen('key=' + KEY);
  assert.strictEqual((await host('lesson', { lesson: { stops: [{ t: 1, type: 'quiz', q: 'x', options: ['a'], answer: 0 }] } })).code, 400);
  const OLD = { title: '평화', videoId: 'M7lc1UVf-VE', stops: [{ t: 40, type: 'think', q: '어떤 생각이 드나요?' }, { t: 10, type: 'quiz', q: '몇 년?', options: ['1945', '1950', ''], answer: 1 }] };
  const T4 = require('../public/lesson.js'); assert.strictEqual(T4.terms.length, 4); assert.ok(T4.stops.length >= 5 && T4.stops.length <= 6);
  await good(host('lesson', { lesson: T4 })); await wait(200); assert.ok(H.v.lesson.stops.every((s, i) => s.q === T4.stops[i].q && s.term === T4.stops[i].term));
  await good(host('start')); await good(host('ask', { id: H.v.lesson.stops[0].id, t: 75.4 })); await wait(200); assert.strictEqual(H.v.lesson.stops[0].t, T4.stops[0].t === null ? 75 : T4.stops[0].t);
  const u = (await good(post('/api/join', { name: '가' }))).sid, w = (await good(post('/api/join', { name: '나' }))).sid, U = listen('sid=' + u); await good(post('/api/answer', { sid: w, id: H.v.cur, answer: { text: '먼저 쓴 글' } })); await wait(200);
  assert.ok(!U.v.wall, '아직 쓰지 않은 학생에게는 친구 글을 보내지 않는다');
  await good(post('/api/answer', { sid: u, id: H.v.cur, answer: { text: '내 글' } })); await wait(200); assert.deepStrictEqual(U.v.wall, [{ text: '먼저 쓴 글' }]);
  await good(host('reveal')); await good(host('card', { i: 0 })); await wait(200); assert.strictEqual(U.v.card.name, T4.terms[0].name); assert.strictEqual((await host('card', { i: 9 })).code, 400);
  await good(host('reset')); await good(host('lesson', { lesson: OLD })); await wait(200);
  const S = [];
  for (let i = 0; i < 28; i++) { const { sid } = await good(post('/api/join', { name: '별명' })); S.push({ sid, c: listen('sid=' + sid) }); }
  await wait(300);
  assert.strictEqual(H.v.students.filter(s => s.on).length, 28);
  assert.strictEqual(new Set(H.v.students.map(s => s.name)).size, 28);
  const [quiz, think] = H.v.lesson.stops; assert.strictEqual(quiz.type, 'quiz');
  await good(host('start')); await good(host('ask', { id: quiz.id })); await wait(200);
  assert.ok(!('answer' in S[0].c.v), '공개 전에는 정답을 보내지 않는다');
  assert.ok(!JSON.stringify(S[0].c.v).includes(S[1].sid));
  await Promise.all(S.map((s, i) => good(post('/api/answer', { sid: s.sid, id: quiz.id, answer: { choice: i % 2 } }))));
  await good(host('reveal')); await wait(200);
  assert.deepStrictEqual(S[0].c.v.counts, [14, 14]); assert.strictEqual(S[0].c.v.answer, 1);
  assert.strictEqual((await post('/api/answer', { sid: S[0].sid, id: quiz.id, answer: { choice: 1 } })).code, 400);
  await good(host('resume')); await good(host('ask', { id: think.id }));
  const T = ['전쟁은 무서워요', '전쟁이 없으면 좋겠어요', '평화가 소중해요', '평화로운 세상을 바라요', '가족이 걱정됐을 것 같아요'];
  await Promise.all(T.map((text, i) => good(post('/api/answer', { sid: S[i].sid, id: think.id, answer: { text } })))); await wait(200);
  assert.ok(!('wall' in S[0].c.v), '공개 전에는 다른 학생 글을 보내지 않는다');
  await good(host('hide', { id: think.id, sid: S[4].sid }));
  await good(host('reveal')); await good(host('words')); await wait(200);
  assert.strictEqual(S[0].c.v.wall.length, 3); assert.ok(!('concepts' in S[0].c.v), '공유 전에는 개념을 보내지 않는다');
  assert.deepStrictEqual(Object.keys(S[0].c.v.wall[0]), ['text'], '학생 휴대폰에는 기본으로 이름을 보내지 않는다');
  const list = H.v.concepts[think.id].list; assert.deepStrictEqual(list.map(c => [c.name, c.sids.length]), [['전쟁', 2], ['평화', 2]]);
  assert.strictEqual((await host('ai')).code, 400);
  list[1].name = '평화의 소중함'; await good(host('concepts', { list })); await good(host('share')); await wait(200);
  assert.deepStrictEqual(S[2].c.v.concepts.map(c => c.mine), [false, true]);
  assert.strictEqual((await host('paste', { list: [] })).code, 400);
  await good(host('paste', { list: [{ name: '평화', note: 'n', sids: [S[2].sid, S[4].sid, 'x'] }] })); await wait(200);
  assert.deepStrictEqual(H.v.concepts[think.id].list[0].sids, [S[2].sid]); assert.ok(!('concepts' in S[0].c.v)); await good(host('share'));
  await good(host('end')); await wait(200); assert.strictEqual(S[0].c.v.summary.length, 1);
  await good(host('reset')); await wait(200); assert.ok(S[0].c.v.gone);
  await good(host('lesson', { lesson: { showNames: true, stops: [{ t: 1, type: 'think', q: 'q' }] } }));
  const a = (await post('/api/join', { name: '김하늘' })).sid, b = (await post('/api/join', { name: '이바다' })).sid, B = listen('sid=' + b);
  await good(host('start')); await wait(200); const id = H.v.lesson.stops[0].id; await good(host('ask', { id })); await good(post('/api/answer', { sid: a, id, answer: { text: '글' } })); await good(host('reveal')); await wait(200);
  assert.deepStrictEqual(B.v.wall, [{ text: '글', name: '김하늘' }]);
  console.log('통과: 학생 28명 수업 흐름');
})().then(() => { srv.kill(); process.exit(0); }, e => { console.error(e); srv.kill(); process.exit(1); });
