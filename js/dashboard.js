Store.ready(() => {
  const $ = s => document.querySelector(s);
  let selectedType = 'undangan';
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const tglPendek = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? `${+m[3]} ${BLN[+m[2] - 1]} ${m[1]}` : '-'; };

  function filtered(docs) {
    const q = ($('#q').value || '').toLowerCase().trim();
    const type = $('#fType').value, status = $('#fStatus').value;
    return docs.filter(d => {
      if (type && d.type !== type) return false;
      if (status === 'final' && !Store.isFinal(d)) return false;
      if (status === 'draft' && Store.isFinal(d)) return false;
      if (!q) return true;
      return [d.title, d.perihal, d.nomor, d.kepada, d.typeLabel, d.judul].join(' ').toLowerCase().includes(q);
    });
  }

  function render() {
    const docs = Store.all();
    const h = new Date().getHours();
    const hello = h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam';
    const u = Store.mode === 'server' && Store.user;
    $('#greet').textContent = u ? `${hello}, ${(u.name || u.username).split(' ')[0]}` : hello;

    const ym = Store.todayIso().slice(0, 7);
    $('#sDocs').textContent = docs.length;
    $('#sMonth').textContent = docs.filter(d => (d.tanggal || '').startsWith(ym)).length;
    $('#sMonthLabel').textContent = `bertanggal ${Formatter.BULAN[new Date().getMonth()]} ${new Date().getFullYear()}`;
    $('#sFinal').textContent = docs.filter(Store.isFinal).length;
    $('#sDraft').textContent = docs.filter(d => !Store.isFinal(d)).length;

    // saringan jenis: dari templat admin + jenis yang ada di surat
    const types = new Map(Store.templates().map(t => [t.key, t.label]));
    docs.forEach(d => { if (!types.has(d.type)) types.set(d.type, d.typeLabel); });
    const curType = $('#fType').value;
    $('#fType').innerHTML = '<option value="">Semua jenis</option>' + [...types].map(([k, l]) => `<option value="${escapeHtml(k)}">${escapeHtml(l)}</option>`).join('');
    $('#fType').value = types.has(curType) ? curType : '';

    const list = $('#docList');
    const shown = filtered(docs);
    if (!docs.length) {
      list.innerHTML = `<div class="empty"><b>Belum ada surat</b>Klik "Surat Baru" untuk mulai menulis.</div>`;
    } else if (!shown.length) {
      list.innerHTML = `<div class="empty"><b>Tidak ada yang cocok</b>Ubah kata kunci atau saringan.</div>`;
    } else {
      list.innerHTML = shown.map(d => {
        const fin = Store.isFinal(d);
        return `<div class="doc-item">
          <div class="doc-icon" title="${escapeHtml(d.typeLabel)}">${escapeHtml((d.kode || 'UM').slice(0, 4))}</div>
          <a href="workspace.html?id=${d.id}"><div class="doc-title">${escapeHtml(d.title || d.perihal || 'Tanpa judul')}</div>
            <div class="doc-meta">${escapeHtml(d.typeLabel)} · ${fin ? 'No. ' + escapeHtml(d.nomor) : 'belum bernomor'} · ${tglPendek(d.tanggal)} · diubah ${timeAgo(d.updatedAt)}</div></a>
          <div class="doc-prog"><span class="doc-status ${fin ? 'final' : 'draft'}">${fin ? 'Bernomor' : 'Draf'}</span></div>
          <div style="display:flex;gap:4px">
            <a class="btn btn-sm" href="workspace.html?id=${d.id}">Buka</a>
            <button class="btn btn-sm btn-ghost" data-dup="${d.id}" title="Buat surat baru dari surat ini">Salin</button>
            <button class="btn btn-sm btn-ghost btn-danger" data-del="${d.id}" title="Hapus">✕</button>
          </div>
        </div>`;
      }).join('');
    }

    $('#navDocs').innerHTML = docs.slice(0, 5).map(d =>
      `<a class="nav-item" href="workspace.html?id=${d.id}" style="font-size:13px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(d.title || d.perihal || 'Surat')}</span></a>`).join('');
    $('#navWorkspace').href = docs[0] ? `workspace.html?id=${docs[0].id}` : '#';

    // grafik: jumlah surat per bulan (berdasarkan tanggal surat)
    const now = new Date();
    const months = [...Array(6)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1); return [d.getFullYear(), d.getMonth()]; });
    const vals = months.map(([y, m]) => docs.filter(d => (d.tanggal || '').startsWith(`${y}-${String(m + 1).padStart(2, '0')}`)).length);
    const max = Math.max(1, ...vals);
    $('#bars').innerHTML = months.map(([y, m], i) =>
      `<div class="bar" title="${vals[i]} surat"><i style="height:${(vals[i] / max) * 100}%"></i><span>${BLN[m]}</span></div>`).join('');
  }
  ['input', 'change'].forEach(ev => { $('#q').addEventListener(ev, render); });
  $('#fType').onchange = render; $('#fStatus').onchange = render;

  // ---------- Surat baru ----------
  function openModal() {
    const tpls = Store.templates();
    if (!tpls.some(t => t.key === selectedType)) selectedType = tpls[0].key;
    $('#tplGrid').innerHTML = tpls.map(t =>
      `<button type="button" class="tpl ${t.key === selectedType ? 'selected' : ''}" data-tpl="${escapeHtml(t.key)}"><b>${escapeHtml(t.label)}</b><span>${escapeHtml(t.desc || '')}</span></button>`).join('');
    const S = Store.getSettings();
    const opts = S.signers.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.nama || s.jabatan)}${s.nama && s.jabatan ? ' · ' + escapeHtml(s.jabatan.replace(/\n/g, ' ')) : ''}</option>`).join('')
      || '<option value="">(isi nanti)</option>';
    $('#nSigner').innerHTML = opts; $('#nSigner2').innerHTML = opts;
    const f = $('#newForm');
    f.reset();
    if (S.signers[1]) $('#nSigner2').value = S.signers[1].id;
    f.tanggal.value = Store.todayIso();
    syncTpl();
    $('#newModal').classList.add('open');
    setTimeout(() => f.perihal.focus(), 50);
  }
  function syncTpl() {
    const t = Store.template(selectedType);
    $('#nKepadaField').hidden = t.layout === 'naskah';
    $('#nSigner2Field').hidden = t.signers !== 2;
    $('#lblSigner').textContent = t.signers === 2 ? 'Penanda tangan pertama (kiri)' : 'Penanda tangan';
    $('#nPerihal').placeholder = t.perihal ? 'Contoh: ' + t.perihal.replace(/\.\.\./, '…') : 'Perihal surat';
  }
  $('#btnNew').onclick = openModal;
  $('#navWorkspace').addEventListener('click', e => { if ($('#navWorkspace').getAttribute('href') === '#') { e.preventDefault(); openModal(); } });
  $('#tplGrid').onclick = e => {
    const b = e.target.closest('[data-tpl]'); if (!b) return;
    selectedType = b.dataset.tpl;
    document.querySelectorAll('.tpl').forEach(x => x.classList.toggle('selected', x === b));
    syncTpl();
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
    if (id && await askConfirm('Hapus surat ini? Tindakan ini tidak bisa dibatalkan.')) { Store.remove(id); render(); }
    const dup = e.target.closest('[data-dup]')?.dataset.dup;
    if (dup) {
      const copy = Store.duplicate(dup);
      if (copy) { localStorage.setItem('ruangtulis.open', copy.id); location.href = `workspace.html?id=${copy.id}`; }
    }
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href*="workspace.html?id="]');
    if (a) localStorage.setItem('ruangtulis.open', a.getAttribute('href').split('id=')[1]);
  });

  // ---------- Agenda surat keluar (CSV untuk Excel) ----------
  $('#btnAgenda').onclick = () => {
    const docs = Store.all().filter(Store.isFinal).sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || '') || (a.nomor || '').localeCompare(b.nomor || ''));
    if (!docs.length) return alertBox('Belum ada surat bernomor');
    const cell = v => `"${String(v ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
    const rows = [['No', 'Tanggal', 'Nomor Surat', 'Jenis', 'Perihal', 'Tujuan', 'Penanda Tangan']]
      .concat(docs.map((d, i) => [i + 1, Formatter.tanggal(d.tanggal), d.nomor, d.typeLabel, d.perihal || d.title,
        d.layout === 'naskah' ? '-' : (d.kepada || '').split('\n').filter(l => l.trim() && !/^(di|tempat)$/i.test(l.trim())).join(', '), (d.ttd || {}).nama || '']));
    const csv = '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `agenda-surat-keluar-${Store.todayIso()}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    alertBox(`${docs.length} surat masuk agenda`);
  };

  // ---------- Akun (mode server) ----------
  if (Store.mode !== 'server') $('#navAdmin').hidden = false;
  if (Store.mode === 'server') {
    const u = Store.user;
    $('#userBox').hidden = false;
    $('#userBox').innerHTML = `<div class="user-name">${escapeHtml(u.name || u.username)}</div>
      <div class="user-role">${u.role === 'admin' ? 'Admin' : 'Staf'} · @${escapeHtml(u.username)}</div>
      <button class="btn btn-sm user-logout" id="btnLogout">Keluar</button>`;
    $('#btnLogout').onclick = () => Store.logout();
    $('#sideFoot').innerHTML = 'Tersimpan di server.<br>Versi 2.0 (server)';
    $('#navAdmin').hidden = u.role !== 'admin';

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
