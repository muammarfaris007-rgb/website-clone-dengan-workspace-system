Store.ready(() => {
  const $ = s => document.querySelector(s);
  let selectedType = 'skripsi';


  function render() {
    const docs = Store.all();
    const h = new Date().getHours();
    const hello = h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam';
    const u = Store.mode === 'server' && Store.user;
    $('#greet').textContent = u ? `${hello}, ${(u.name || u.username).split(' ')[0]}` : hello;

    const totalWords = docs.reduce((n, d) => n + Store.countWords(d), 0);
    const day = new Date().toISOString().slice(0, 10);
    const startToday = new Date().setHours(0, 0, 0, 0);
    let today = 0;
    docs.forEach(d => {
      const t = (d.history || []).find(x => x.day === day);
      if (!t) return;
      const prev = [...(d.history || [])].filter(x => x.day < day).pop();
      today += Math.max(0, t.words - (prev ? prev.words : (d.createdAt >= startToday ? 0 : t.words)));
    });
    $('#sDocs').textContent = docs.length;
    $('#sWords').textContent = totalWords.toLocaleString('id-ID');
    $('#sToday').textContent = today.toLocaleString('id-ID');
    $('#sProg').textContent = (docs.length ? Math.round(docs.reduce((n, d) => n + Store.docProgress(d), 0) / docs.length) : 0) + '%';

    // daftar dokumen
    const list = $('#docList');
    if (!docs.length) {
      list.innerHTML = `<div class="empty"><b>Belum ada dokumen</b>Klik "Dokumen Baru" untuk mulai menulis.</div>`;
    } else {
      list.innerHTML = docs.map(d => {
        const p = Store.docProgress(d);
        const abbr = { skripsi: 'SKR', proposal: 'PRO', kp: 'KP' }[d.type] || 'DOC';
        return `<div class="doc-item">
          <div class="doc-icon">${abbr}</div>
          <a href="workspace.html?id=${d.id}"><div class="doc-title">${escapeHtml(d.title)}</div>
            <div class="doc-meta">${escapeHtml(d.typeLabel)} · ${d.chapters.length} bab · ${Store.countWords(d).toLocaleString('id-ID')} kata · diubah ${timeAgo(d.updatedAt)}</div></a>
          <div class="doc-prog"><div class="progress"><i style="width:${p}%"></i></div><div class="progress-label">${p}% lengkap</div></div>
          <div style="display:flex;gap:4px">
            <a class="btn btn-sm" href="workspace.html?id=${d.id}">Buka</a>
            <button class="btn btn-sm btn-ghost btn-danger" data-del="${d.id}" title="Hapus">✕</button>
          </div>
        </div>`;
      }).join('');
    }

    $('#navDocs').innerHTML = docs.slice(0, 5).map(d =>
      `<a class="nav-item" href="workspace.html?id=${d.id}" style="font-size:13px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(d.title)}</span></a>`).join('');
    $('#navWorkspace').href = docs[0] ? `workspace.html?id=${docs[0].id}` : '#';

    // grafik 7 hari: total kata seluruh dokumen per hari
    const days = [...Array(7)].map((_, i) => new Date(Date.now() - (6 - i) * 864e5).toISOString().slice(0, 10));
    const vals = days.map(dy => docs.reduce((n, d) => {
      const hist = (d.history || []).filter(x => x.day <= dy);
      return n + (hist.length ? hist[hist.length - 1].words : 0);
    }, 0));
    const max = Math.max(1, ...vals);
    const dn = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    $('#bars').innerHTML = days.map((dy, i) =>
      `<div class="bar" title="${vals[i]} kata"><i style="height:${(vals[i] / max) * 100}%"></i><span>${dn[new Date(dy).getDay()]}</span></div>`).join('');
  }

  // modal dokumen baru
  function openModal() {
    const tpls = Store.templates();
    if (!tpls.some(t => t.key === selectedType)) selectedType = tpls[0].key;
    $('#tplGrid').innerHTML = tpls.map(t =>
      `<button type="button" class="tpl ${t.key === selectedType ? 'selected' : ''}" data-tpl="${escapeHtml(t.key)}"><b>${escapeHtml(t.label)}</b><span>${escapeHtml(t.desc || t.chapters.length + ' bab')}</span></button>`).join('');
    $('#newForm').year.value = new Date().getFullYear();
    $('#newModal').classList.add('open');
    setTimeout(() => $('#newForm').title.focus(), 50);
  }
  $('#btnNew').onclick = openModal;
  $('#navWorkspace').addEventListener('click', e => { if ($('#navWorkspace').getAttribute('href') === '#') { e.preventDefault(); openModal(); } });
  $('#tplGrid').onclick = e => {
    const b = e.target.closest('[data-tpl]'); if (!b) return;
    selectedType = b.dataset.tpl;
    document.querySelectorAll('.tpl').forEach(x => x.classList.toggle('selected', x === b));
  };
  $('#newModal').addEventListener('click', e => { if (e.target.id === 'newModal' || e.target.hasAttribute('data-close')) $('#newModal').classList.remove('open'); });
  $('#newForm').onsubmit = e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const doc = Store.create({ ...f, type: selectedType });
    localStorage.setItem('ruangtulis.open', doc.id);
    location.href = `workspace.html?id=${doc.id}`;
  };
  $('#docList').onclick = async e => {
    const id = e.target.closest('[data-del]')?.dataset.del;
    if (id && await askConfirm('Hapus dokumen ini? Tindakan ini tidak bisa dibatalkan.')) { Store.remove(id); render(); }
  };
  // ingat dokumen yang dibuka (cadangan bila query string tidak terbawa)
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href*="workspace.html?id="]');
    if (a) localStorage.setItem('ruangtulis.open', a.getAttribute('href').split('id=')[1]);
  });
  // ---------- Akun (mode server) ----------
  if (Store.mode !== 'server') $('#navAdmin').hidden = false;
  if (Store.mode === 'server') {
    const u = Store.user;
    $('#userBox').hidden = false;
    $('#userBox').innerHTML = `<div class="user-name">${escapeHtml(u.name || u.username)}</div>
      <div class="user-role">${u.role === 'admin' ? 'Admin' : 'Mahasiswa'} · @${escapeHtml(u.username)}</div>
      <button class="btn btn-sm user-logout" id="btnLogout">Keluar</button>`;
    $('#btnLogout').onclick = () => Store.logout();
    $('#sideFoot').innerHTML = 'Tersimpan di server.<br>Versi 1.5 (server)';
    $('#navAdmin').hidden = u.role !== 'admin';
    // isi otomatis data sampul dari akun
    const f = $('#newForm');
    f.author.value = u.name || ''; f.nim.value = u.nim || ''; f.prodi.value = u.prodi || '';

    const n = Store.localDocsToImport();
    if (n) {
      $('#importBanner').hidden = false;
      $('#importBanner').innerHTML = `<div><b>Ada ${n} dokumen di browser ini</b> dari sebelum memakai server. Pindahkan ke akun Anda agar bisa dibuka dari perangkat lain.</div>
        <button class="btn btn-sm btn-primary" id="btnImport">Pindahkan ke akun saya</button>`;
      $('#btnImport').onclick = async e => {
        e.target.disabled = true; e.target.textContent = 'Memindahkan…';
        try { const k = await Store.importLocalDocs(); $('#importBanner').hidden = true; render(); alertBox(`${k} dokumen dipindahkan ke akun Anda`); }
        catch (err) { e.target.disabled = false; e.target.textContent = 'Coba lagi'; alertBox('Gagal: ' + err.message); }
      };
    }
  }
  function alertBox(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2500);
  }

  if (location.hash === '#baru') openModal();
  render();
});
