// Muat ulang otomatis saat berkas berubah. Hanya aktif di server lokal (localhost),
// tidak berpengaruh saat aplikasi dipasang di server lain atau dibuka sebagai file.
(() => {
  const local = location.protocol.startsWith('http') && ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!local) return;
  const FILES = ['index.html', 'workspace.html', 'admin.html', 'login.html', 'js/login.js', 'css/style.css', 'css/admin.css', 'js/admin.js', 'js/store.js', 'js/formatter.js', 'js/dashboard.js', 'js/workspace.js', 'js/livereload.js'];
  let last = null;
  async function stamp() {
    const parts = await Promise.all(FILES.map(f =>
      fetch(f, { method: 'HEAD', cache: 'no-store' }).then(r => r.headers.get('Last-Modified') || '').catch(() => '')));
    return parts.join('|');
  }
  async function check() {
    try {
      const s = await stamp();
      if (last !== null && s !== last) {
        // tunggu sebentar agar penyimpanan otomatis selesai, lalu muat ulang
        setTimeout(() => location.reload(), 800);
        return;
      }
      last = s;
    } catch {}
    setTimeout(check, 2000);
  }
  check();
})();
