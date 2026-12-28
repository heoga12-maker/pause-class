'use strict';
// 교사용 암호는 주소창에서 지우고 이 탭에만 보관합니다(화면 공유 때 노출 방지).
function withKey(start) {
  const root = document.getElementById('app'), q = new URLSearchParams(location.search).get('key');
  if (q) history.replaceState(null, '', location.pathname);
  const saved = q || sessionStorage.getItem('pause-key');
  const go = async (key, quiet) => {
    try { await post('/api/host', { key, type: 'ping' }); sessionStorage.setItem('pause-key', key); root.replaceChildren(); start(root, key); }
    catch (e) { form(); if (!quiet) toast(root, e.message); }
  };
  function form() {
    const i = h('input', { id: 'key', type: 'password', autocomplete: 'current-password' });
    root.replaceChildren(h('main', { style: 'max-width:420px;margin:0 auto;padding:15vh 20px' }, h('h1', null, '교사용 화면'), h('form', { onsubmit: e => { e.preventDefault(); go(i.value); } }, h('label', { htmlFor: 'key' }, '교사용 암호'), i, h('div.actions', null, h('button.go', null, '열기')))));
  }
  saved ? go(saved, false) : form();
}
