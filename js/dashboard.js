Store.ready(() => {
  const $ = s => document.querySelector(s);
  let selectedType = 'undangan';

  const ym = () => Store.todayIso().slice(0, 7);
  const hijriYear = iso => { const N = Store.getSettings().numbering; const h = Formatter.hijri(iso, N.hijriOffset); return h ? h.year : null; };
  let sort = { key: 'tanggal', dir: -1 };

  // ---------- saringan ----------
  function periodOk(d, p) {
    if (!p) return true;
    const t = d.tanggal || '';
    if (p === 'bulan') return t.startsWith(ym());
    if (p === 'tahun') return t.startsWith(Store.todayIso().slice(0, 4));
    if (p === 'tahunH') return hijriYear(t) === hijriYear(Store.todayIso());
    if (/^\d{4}-\d{2}$/.test(p)) return t.startsWith(p);
    return true;
  }
  function filtered(docs) {
    const q = ($('#q').value || '').toLowerCase().trim();
    const type = $('#fType').value, status = $('#fStatus').value, period = $('#fPeriod').value;
    return docs.filter(d => {
      if (type && d.type !== type) return false;
      if (status === 'final' && !Store.isFinal(d)) return false;
      if (status === 'draft' && Store.isFinal(d)) return false;
      if (!periodOk(d, period)) return false;
      if (!q) return true;
      return [d.title, d.perihal, d.nomor, d.kepada, d.typeLabel, d.judul, (d.ttd || {}).nama, (d.ttd2 || {}).nama].join(' ').toLowerCase().includes(q);
    });
  }
  const sorters = {
    nomor: (a, b) => (a.nomor || '\uffff').localeCompare(b.nomor || '\uffff', 'id', { numeric: true }),
    tanggal: (a, b) => (a.tanggal || '').localeCompare(b.tanggal || '') || (a.updatedAt || 0) - (b.updatedAt || 0),
    perihal: (a, b) => (a.perihal || a.title || '').localeCompare(b.perihal || b.title || '', 'id'),
    status: (a, b) => Number(Store.isFinal(a)) - Number(Store.isFinal(b)),
  };
  const tujuanOf = d => d.layout === 'naskah' ? '' : (d.kepada || '').split('\n').map(l => l.trim().replace(/^(kepada\s*)?yth\.?\s*/i, ''))
    .filter(l => l && !/^(di|tempat\.?)$/i.test(l)).join(', ');
  const signersOf = d => [d.ttd, Number(d.signCount) === 2 ? d.ttd2 : null].filter(t => t && t.nama).map(t => t.nama).join(' · ');
  const signersList = d => [d.ttd, Number(d.signCount) === 2 ? d.ttd2 : null].filter(t => t && t.nama).map(t => `<span>${escapeHtml(t.nama)}</span>`).join('');
  const hasBlank = d => /\.\.\.|…/.test(d.body || '');

  function fillPeriods(docs) {
    const sel = $('#fPeriod'), cur = sel.value;
    const now = new Date(), hy = hijriYear(Store.todayIso());
    const months = [...new Set(docs.map(d => (d.tanggal || '').slice(0, 7)).filter(Boolean))].sort().reverse();
    sel.innerHTML = `<option value="">Semua periode</option>
      <option value="bulan">Bulan ini (${Formatter.BULAN[now.getMonth()]})</option>
      ${hy ? `<option value="tahunH">Tahun ${hy} H</option>` : ''}
      <option value="tahun">Tahun ${now.getFullYear()} M</option>
      ${months.length ? `<optgroup label="Per bulan">${months.map(m => `<option value="${m}">${Formatter.BULAN[+m.slice(5) - 1]} ${m.slice(0, 4)}</option>`).join('')}</optgroup>` : ''}`;
    sel.value = [...sel.options].some(o => o.value === cur) ? cur : '';
  }

  // unit aktif (BPL / Bidang PA / Komisariat): surat, buku agenda, dan nomor terakhir milik unit itu saja
  const unitDocs = () => Store.all().filter(d => Store.unitOf(d) === Store.activeUnit());
  function renderUnits() {
    const cur = Store.activeUnit();
    $('#unitSeg').innerHTML = '<span class="unit-lbl">Unit</span>' + Store.UNITS.map(x =>
      `<button type="button" data-unit="${x.id}" aria-pressed="${x.id === cur}" class="${x.id === cur ? 'on' : ''}" title="${escapeHtml(x.full)}">${escapeHtml(x.name)}</button>`).join('');
  }
  $('#unitSeg').onclick = e => {
    const b = e.target.closest('[data-unit]'); if (!b || b.dataset.unit === Store.activeUnit()) return;
    Store.setActiveUnit(b.dataset.unit); $('#fType').value = ''; render();
    alertBox(`Unit ${Store.unitName(b.dataset.unit)}: surat baru memakai kop, penanda tangan, dan penomoran unit ini`);
  };
  function render() {
    renderUnits();
    const docs = unitDocs();
    const u = Store.mode === 'server' && Store.user;
    const un = Store.unitName(Store.activeUnit());
    $('#greet').textContent = u ? `Surat keluar ${un} · ${(u.name || u.username).split(' ')[0]}` : `Surat keluar ${un}`;
    const N = Store.getSettings().numbering;
    $('#today').textContent = `${Formatter.hariTanggal(Store.todayIso())} · ${Formatter.tanggalH(Store.todayIso(), N.hijriOffset)}`;

    // jenis: dari templat admin + jenis yang ada di surat
    const types = new Map(Store.templates().map(t => [t.key, t.label]));
    docs.forEach(d => { if (!types.has(d.type)) types.set(d.type, d.typeLabel); });
    const curType = $('#fType').value;
    $('#fType').innerHTML = '<option value="">Semua jenis</option>' + [...types].map(([k, l]) => `<option value="${escapeHtml(k)}">${escapeHtml(l)}</option>`).join('');
    $('#fType').value = types.has(curType) ? curType : '';
    fillPeriods(docs);

    // buat cepat: jenis yang paling sering dipakai (atau tiga jenis pertama)
    const use = {}; docs.forEach(d => { use[d.type] = (use[d.type] || 0) + 1; });
    const quick = Store.templates().slice().sort((a, b) => (use[b.key] || 0) - (use[a.key] || 0)).slice(0, 3);
    $('#quickTypes').innerHTML = quick.map(t => `<button type="button" class="btn btn-sm" data-quick="${escapeHtml(t.key)}" title="Buat ${escapeHtml(t.label)}">${escapeHtml(t.label.replace(/^Surat\s+/i, ''))}</button>`).join('');

    // perlu diselesaikan: draf, terbaru diubah dulu
    const drafts = docs.filter(d => !Store.isFinal(d)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    $('#todo').hidden = !drafts.length;
    $('#todoTitle').textContent = `Perlu diselesaikan: ${drafts.length} draf belum bernomor`;
    $('#todoList').innerHTML = drafts.slice(0, 4).map(d => `<li>
        <a href="workspace.html?id=${d.id}"><b>${escapeHtml(d.perihal || d.title || 'Tanpa perihal')}</b>
        <span>${escapeHtml(d.typeLabel)} · diubah ${timeAgo(d.updatedAt)}${hasBlank(d) ? ' · masih ada titik-titik' : ''}</span></a>
        <a class="btn btn-sm" href="workspace.html?id=${d.id}">Lanjutkan</a></li>`).join('')
      + (drafts.length > 4 ? `<li class="todo-more"><button type="button" class="link-btn" id="showDrafts">Lihat semua ${drafts.length} draf di buku agenda</button></li>` : '');

    // buku agenda
    const shown = filtered(docs).sort((a, b) => sorters[sort.key](a, b) * sort.dir);
    document.querySelectorAll('[data-sort]').forEach(b => {
      const th = b.closest('th'), on = b.dataset.sort === sort.key;
      th.setAttribute('aria-sort', on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none');
      b.dataset.dir = on ? (sort.dir > 0 ? '↑' : '↓') : '';
    });
    const list = $('#docList');
    if (!docs.length) {
      list.innerHTML = `<tr><td colspan="6" class="empty"><b>Belum ada surat</b>Pilih jenis surat di kanan atas untuk mulai.</td></tr>`;
    } else if (!shown.length) {
      list.innerHTML = `<tr><td colspan="6" class="empty"><b>Tidak ada surat yang cocok</b><button type="button" class="link-btn" id="clearFilter">Hapus saringan</button></td></tr>`;
    } else {
      list.innerHTML = shown.map(d => {
        const fin = Store.isFinal(d);
        const h = Formatter.tanggalH(d.tanggal, N.hijriOffset);
        return `<tr class="${fin ? '' : 'is-draft'}">
          <th scope="row" class="c-no">${fin ? `<span class="no">${escapeHtml(d.nomor)}</span>` : '<span class="no-none">belum bernomor</span>'}</th>
          <td class="c-tgl">${escapeHtml(Formatter.tanggal(d.tanggal) || '-')}${h ? `<small>${escapeHtml(h)}</small>` : ''}</td>
          <td class="c-hal"><a href="workspace.html?id=${d.id}">${escapeHtml(d.perihal || d.title || 'Tanpa perihal')}</a><small>${escapeHtml(d.typeLabel)}${tujuanOf(d) ? ' · kepada ' + escapeHtml(tujuanOf(d)) : ''}</small></td>
          <td class="c-ttd">${signersList(d) || '<span class="muted">–</span>'}</td>
          <td class="c-st"><span class="st ${fin ? 'st-final' : 'st-draft'}">${fin ? 'Bernomor' : 'Draf'}</span></td>
          <td class="c-act">
            <button type="button" class="icon-act" data-dup="${d.id}" title="Salin jadi surat baru" aria-label="Salin ${escapeHtml(d.perihal || 'surat')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>
            <button type="button" class="icon-act danger" data-del="${d.id}" title="Hapus" aria-label="Hapus ${escapeHtml(d.perihal || 'surat')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
          </td></tr>`;
      }).join('');
    }
    const fin = shown.filter(Store.isFinal).length;
    const filteredOn = shown.length !== docs.length;
    $('#scope').innerHTML = docs.length ? `${filteredOn ? `Menampilkan <b>${shown.length}</b> dari ${docs.length} surat` : `<b>${docs.length}</b> surat`} · ${fin} bernomor · ${shown.length - fin} draf` : '';
    $('#btnAgenda').disabled = !fin;
    $('#btnAgenda').textContent = fin ? `Unduh agenda (${fin} surat bernomor, .csv)` : 'Unduh agenda (.csv)';

    // per bulan: 6 bulan terakhir, menurut tanggal surat
    const now = new Date();
    const months = [...Array(6)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
    const counts = months.map(m => docs.filter(d => (d.tanggal || '').startsWith(m)));
    const max = Math.max(1, ...counts.map(c => c.length));
    $('#monthTable').innerHTML = `<thead><tr><th scope="col">Bulan</th><th scope="col" class="num">Surat</th><th scope="col" class="num">Draf</th></tr></thead><tbody>` + months.map((m, i) => {
      const c = counts[i], dr = c.filter(d => !Store.isFinal(d)).length;
      return `<tr data-month="${m}" class="${$('#fPeriod').value === m ? 'on' : ''}" tabindex="0">
        <th scope="row">${Formatter.BULAN[+m.slice(5) - 1].slice(0, 3)} ${m.slice(0, 4)}</th>
        <td class="num"><span class="mbar" style="--w:${(c.length / max) * 100}%"></span>${c.length || '<span class="muted">0</span>'}</td>
        <td class="num">${dr || '<span class="muted">0</span>'}</td></tr>`;
    }).join('') + '</tbody>';

    renderNumbers(docs);

    $('#navDocs').innerHTML = docs.slice(0, 5).map(d =>
      `<a class="nav-item" href="workspace.html?id=${d.id}" style="font-size:13px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(d.title || d.perihal || 'Surat')}</span></a>`).join('');
    $('#navWorkspace').href = docs[0] ? `workspace.html?id=${docs[0].id}` : 'index.html#baru';
  }

  // nomor terakhir per kode jenis surat untuk tahun penomoran berjalan
  let numToken = 0;
  async function renderNumbers(docs) {
    const t = ++numToken;
    const N = Store.getSettings(Store.activeUnit()).numbering;
    const year = Store.counterYear({ tanggal: Store.todayIso() });
    $('#numYear').textContent = `· ${year}${N.resetYear === 'hijriah' ? ' H' : ''}`;
    let counters = {};
    try { counters = await Store.getCounters(); } catch {}
    if (t !== numToken) return;
    const byKode = new Map();
    Store.templates().forEach(tp => { if (!byKode.has(tp.kode)) byKode.set(tp.kode, { kode: tp.kode, label: tp.label, key: tp.key }); });
    const rows = [...byKode.values()].map(r => ({ ...r, last: Number(counters[`${Store.counterKode(r.kode, Store.activeUnit())}|${year}`]) || 0 }));
    rows.sort((a, b) => b.last - a.last || a.kode.localeCompare(b.kode));
    $('#numTable').innerHTML = `<thead><tr><th scope="col">Kode</th><th scope="col">Jenis</th><th scope="col" class="num">Terakhir</th></tr></thead><tbody>` +
      rows.map(r => `<tr data-type="${escapeHtml(r.key)}" class="${$('#fType').value === r.key ? 'on' : ''}" tabindex="0">
        <th scope="row"><span class="code">${escapeHtml(r.kode)}</span></th><td>${escapeHtml(r.label)}</td>
        <td class="num">${r.last ? String(r.last).padStart(Number(N.digits) || 3, '0') : '<span class="muted" title="Belum ada nomor tahun ini">–</span>'}</td></tr>`).join('') + '</tbody>';
  }

  ['input', 'change'].forEach(ev => { $('#q').addEventListener(ev, render); });
  $('#fType').onchange = render; $('#fStatus').onchange = render; $('#fPeriod').onchange = render;
  document.querySelector('#ledgerTable thead').addEventListener('click', e => {
    const b = e.target.closest('[data-sort]'); if (!b) return;
    const k = b.dataset.sort;
    sort = sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: k === 'tanggal' ? -1 : 1 };
    render();
  });
  // baris ringkasan menyaring buku agenda (klik atau Enter)
  const pick = e => {
    const tr = e.target.closest('tr[data-type], tr[data-month]'); if (!tr) return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (tr.dataset.type) $('#fType').value = $('#fType').value === tr.dataset.type ? '' : tr.dataset.type;
    if (tr.dataset.month) $('#fPeriod').value = $('#fPeriod').value === tr.dataset.month ? '' : tr.dataset.month;
    render();
    $('#ledgerWork').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  ['click', 'keydown'].forEach(ev => { $('#numTable').addEventListener(ev, pick); $('#monthTable').addEventListener(ev, pick); });
  document.addEventListener('click', e => {
    if (e.target.id === 'clearFilter') { $('#q').value = ''; $('#fType').value = ''; $('#fStatus').value = ''; $('#fPeriod').value = ''; render(); }
    if (e.target.id === 'showDrafts') { $('#fStatus').value = 'draft'; render(); $('#ledgerWork').scrollIntoView({ block: 'nearest' }); }
    const q = e.target.closest('[data-quick]');
    if (q) { selectedType = q.dataset.quick; openModal(); }
  });
  // pintasan: / cari, N surat baru
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /input|textarea|select/i.test(e.target.tagName) || $('#newModal').classList.contains('open')) return;
    if (e.key === '/') { e.preventDefault(); $('#q').focus(); }
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openModal(); }
  });

  // ---------- Surat baru ----------
  function openModal() {
    const tpls = Store.templates();
    if (!tpls.some(t => t.key === selectedType)) selectedType = tpls[0].key;
    $('#tplGrid').innerHTML = tpls.map(t =>
      `<button type="button" class="tpl ${t.key === selectedType ? 'selected' : ''}" data-tpl="${escapeHtml(t.key)}"><b>${escapeHtml(t.label)}</b><span>${escapeHtml(t.desc || '')}</span></button>`).join('');
    const f = $('#newForm');
    f.reset();
    f.tanggal.value = Store.todayIso();
    syncTpl();
    $('#newModal').classList.add('open');
    setTimeout(() => f.perihal.focus(), 50);
  }
  function syncTpl() {
    const t = Store.template(selectedType);
    $('#nKepadaField').hidden = t.layout === 'naskah';
    const S = Store.getSettings(Store.activeUnit());
    const pick = (id, i) => S.signers.find(x => x.id === id) || S.signers[i] || S.signers[0];
    const names = [pick(t.signerId, 0), t.signers === 2 ? pick(t.signer2Id, 1) : null].filter(Boolean).map(x => x.nama || x.jabatan);
    $('#nSignerInfo').textContent = names.length ? names.join(' dan ') : 'belum diatur admin';
    $('#nPerihal').placeholder = t.perihal ? 'Contoh: ' + t.perihal.replace(/\.\.\./, '…') : 'Perihal surat';
  }
  $('#btnNew').onclick = openModal;
  $('#navWorkspace').addEventListener('click', e => { if ($('#navWorkspace').getAttribute('href').endsWith('#baru')) { e.preventDefault(); openModal(); } });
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
    // mengikuti saringan yang sedang aktif di buku agenda
    const docs = filtered(unitDocs()).filter(Store.isFinal).sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || '') || (a.nomor || '').localeCompare(b.nomor || '', 'id', { numeric: true }));
    if (!docs.length) return alertBox('Belum ada surat bernomor pada saringan ini');
    const cell = v => `"${String(v ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
    const off = Store.getSettings().numbering.hijriOffset;
    const rows = [['No', 'Tanggal', 'Tanggal Hijriah', 'Nomor Surat', 'Jenis', 'Perihal', 'Tujuan', 'Penanda Tangan']]
      .concat(docs.map((d, i) => [i + 1, Formatter.tanggal(d.tanggal), Formatter.tanggalH(d.tanggal, off), d.nomor, d.typeLabel, d.perihal || d.title,
        tujuanOf(d) || '-', signersOf(d)]));
    const csv = '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `agenda-surat-keluar-${Store.activeUnit()}-${Store.todayIso()}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    alertBox(`${docs.length} surat masuk agenda`);
  };

  // ---------- Akun (mode server) ----------
  if (Store.mode !== 'server') { $('#navAdmin').hidden = false; $('#adminLinks').hidden = false; }
  if (Store.mode === 'server') {
    const u = Store.user;
    $('#userBox').hidden = false;
    $('#userBox').innerHTML = `<div class="user-name">${escapeHtml(u.name || u.username)}</div>
      <div class="user-role">${u.role === 'admin' ? 'Admin' : 'Staf'} · @${escapeHtml(u.username)}</div>
      <button class="btn btn-sm user-logout" id="btnLogout">Keluar</button>`;
    $('#btnLogout').onclick = () => Store.logout();
    $('#sideFoot').innerHTML = 'Tersimpan di server.<br>Versi 2.17';
    $('#navAdmin').hidden = u.role !== 'admin';
    $('#adminLinks').hidden = u.role !== 'admin';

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
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(alertBox._t); alertBox._t = setTimeout(() => t.classList.remove('show'), 3500);
  }

  if (location.hash === '#baru') openModal();
  render();
});
