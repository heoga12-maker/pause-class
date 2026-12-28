// 멈춤 수업 서버. 필수 설치 패키지 없음, Node.js 18 이상.  실행: node server.js
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { createRoom } = require('./public/engine.js');
const ai = require('./ai.js');

const PORT = Number(process.env.PORT) || 3000;
const HOST_KEY = process.env.HOST_KEY || crypto.randomBytes(4).toString('hex');
const PUB = path.join(__dirname, 'public');
const room = createRoom({ rid: () => crypto.randomBytes(16).toString('hex') });
const LESSON = require('./public/lesson.js');
room.host('lesson', { lesson: LESSON });
const clients = new Set(); // {res, sid|null}
let aiBusy = false;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const PAGES = { '/': 'index.html', '/host': 'host.html', '/monitor': 'monitor.html' };

const keyOK = k => { const a = crypto.createHash('sha256').update(String(k || '')).digest(), b = crypto.createHash('sha256').update(HOST_KEY).digest(); return crypto.timingSafeEqual(a, b); };
function lanIP() { for (const l of Object.values(os.networkInterfaces())) for (const i of l || []) if (i.family === 'IPv4' && !i.internal) return i.address; return 'localhost'; }
function joinUrl(req) {
  if (process.env.RENDER_EXTERNAL_URL) return process.env.RENDER_EXTERNAL_URL;
  const h = req.headers.host || 'localhost';
  if (/^(localhost|127\.)/.test(h)) return `http://${lanIP()}:${PORT}`;
  return `${String(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${h}`;
}
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const viewOf = c => c.sid === null ? { ...room.hostView(), joinUrl: c.joinUrl, ai: ai.ready(), aiBusy } : room.studentView(c.sid);
const push = c => c.res.write(`data: ${JSON.stringify(viewOf(c))}\n\n`);
let timer = null;
const changed = () => { if (!timer) timer = setTimeout(() => { timer = null; clients.forEach(push); }, 80); };
setInterval(() => clients.forEach(c => c.res.write(': ping\n\n')), 20000).unref();

function body(req) {
  return new Promise((ok, no) => {
    let n = 0; const b = [];
    req.on('data', d => { n += d.length; if (n > 65536) { no(Object.assign(new Error('내용이 너무 깁니다.'), { user: true })); req.destroy(); } else b.push(d); });
    req.on('end', () => { try { const o = JSON.parse(Buffer.concat(b).toString() || '{}'); ok(o && typeof o === 'object' ? o : {}); } catch { no(Object.assign(new Error('잘못된 요청입니다.'), { user: true })); } });
    req.on('error', no);
  });
}

async function hostAct(b) {
  if (b.type !== 'ai') { room.host(b.type, b.data); return changed(); }
  if (aiBusy) throw Object.assign(new Error('AI가 정리하는 중입니다.'), { user: true });
  const src = room.forAI();
  if (src.items.length < 2) throw Object.assign(new Error('생각이 두 개 이상 모이면 정리할 수 있습니다.'), { user: true });
  aiBusy = true; changed();
  try { room.draft(src.id, await ai.extract(src), 'ai'); }
  finally { aiBusy = false; changed(); }
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/healthz') return res.end('ok');
    if (u.pathname === '/events') {
      const isHost = u.searchParams.has('key'), sid = u.searchParams.get('sid') || '';
      if (isHost && !keyOK(u.searchParams.get('key'))) return json(res, 403, { error: '교사용 암호가 맞지 않습니다.' });
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
      const c = { res, sid: isHost ? null : sid, joinUrl: joinUrl(req) };
      clients.add(c); if (!isHost) room.online(sid, 1);
      push(c); if (!isHost) changed();
      req.on('close', () => { clients.delete(c); if (!isHost) { room.online(sid, -1); changed(); } });
      return;
    }
    if (req.method === 'POST') {
      const b = await body(req);
      if (u.pathname === '/api/join') { const sid = room.join(b.name); changed(); return json(res, 200, { sid }); }
      if (u.pathname === '/api/answer') { room.answer(b.sid, b.id, b.answer); changed(); return json(res, 200, { ok: true }); }
      if (u.pathname === '/api/host') {
        if (!keyOK(b.key)) return json(res, 403, { error: '교사용 암호가 맞지 않습니다.' });
        if (b.type !== 'ping') await hostAct(b);
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { error: '없는 주소입니다.' });
    }
    const f = path.join(PUB, PAGES[u.pathname] || path.basename(u.pathname));
    if (!TYPES[path.extname(f)] || !fs.existsSync(f)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('없는 주소입니다.'); }
    // 유튜브는 재생할 사이트를 referrer로 확인하므로 origin을 보내야 합니다(오류 153 방지).
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)], 'cache-control': 'no-cache', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff' });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    if (!e.user) console.error(e);
    if (!res.headersSent) json(res, 400, { error: e.user ? e.message : '처리하지 못했습니다. 다시 눌러 주세요.' });
  }
});
server.listen(PORT, () => {
  console.log(`교사용 화면: http://localhost:${PORT}/host?key=${process.env.HOST_KEY ? '(HOST_KEY에 정한 암호)' : HOST_KEY}`);
  console.log(`학생 접속 주소(같은 와이파이): http://${lanIP()}:${PORT}`);
});
