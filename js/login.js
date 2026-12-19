(async () => {
  const $ = s => document.querySelector(s);
  const next = (() => {
    const n = new URLSearchParams(location.search).get('next') || 'index.html';
    // hanya halaman aplikasi sendiri, bukan alamat luar
    return /^(index|workspace|admin)\.html([?#].*)?$/.test(n) ? n : 'index.html';
  })();

  function showErr(msg) { $('#err').textContent = msg; $('#err').hidden = !msg; }
  function show(id) {
    ['setupForm', 'loginForm', 'registerForm'].forEach(f => { $('#' + f).hidden = f !== id; });
    showErr('');
    const first = $('#' + id + ' input'); if (first) first.focus();
  }

  let st = null;
  try {
    const r = await fetch('/api/status', { credentials: 'same-origin', cache: 'no-store' });
    st = r.ok ? await r.json() : null;
  } catch {}
  if (!st || !st.server) { $('#localNote').hidden = false; return; }
  if (st.user) { location.replace(next); return; }

  $('#toRegister').hidden = !st.allowRegistration;
  $('#noRegister').hidden = st.allowRegistration;
  function route() {
    if (st.needsSetup) return show('setupForm');
    if (location.hash === '#daftar' && st.allowRegistration) return show('registerForm');
    show('loginForm');
  }
  window.addEventListener('hashchange', route);
  route();

  async function submit(form, path) {
    const btn = form.querySelector('button');
    const data = Object.fromEntries(new FormData(form));
    if (data.username) data.username = data.username.trim().toLowerCase();
    btn.disabled = true; showErr('');
    try {
      await Store.api('POST', path, data, { allow401: true });
      location.replace(next);
    } catch (e) {
      showErr(e.message);
      btn.disabled = false;
    }
  }
  $('#setupForm').onsubmit = e => { e.preventDefault(); submit(e.target, 'setup'); };
  $('#loginForm').onsubmit = e => { e.preventDefault(); submit(e.target, 'login'); };
  $('#registerForm').onsubmit = e => { e.preventDefault(); submit(e.target, 'register'); };
})();
