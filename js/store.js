// Penyimpanan data: server (bila dijalankan dengan server.py) atau localStorage browser
const Store = (() => {
  const KEY = 'ruangtulis.docs.v1';

  // ---------- Mode server ----------
  let mode = 'local';          // 'local' | 'server'
  let user = null;             // pengguna yang masuk (mode server)
  let status = null;           // jawaban /api/status
  let docsCache = [];          // dokumen milik pengguna (mode server)
  let settingsCache = null;    // pengaturan admin dari server
  const pending = new Map();   // id dokumen -> timer simpan
  let inflight = 0;

  function emitSync(state, message) {
    window.dispatchEvent(new CustomEvent('store:sync', { detail: { state, message } }));
  }
  async function api(method, path, body, opts = {}) {
    const res = await fetch('/api/' + path, {
      method, credentials: 'same-origin', keepalive: !!opts.keepalive,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'RuangTulis' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (res.status === 401 && !opts.allow401) { goLogin(); }
    if (!res.ok) { const e = new Error(data.error || 'Gagal menghubungi server'); e.status = res.status; throw e; }
    return data;
  }
  function onLoginPage() { return /login\.html$/.test(location.pathname); }
  function goLogin() {
    if (onLoginPage()) return;
    const next = location.pathname.split('/').pop() + location.search + location.hash;
    location.replace('login.html?next=' + encodeURIComponent(next || 'index.html'));
  }

  // Dipanggil sekali sebelum halaman berjalan
  async function init() {
    if (location.protocol.startsWith('http')) {
      try {
        const r = await fetch('/api/status', { credentials: 'same-origin', cache: 'no-store' });
        const st = r.ok ? await r.json() : null;
        if (st && st.server) { mode = 'server'; status = st; user = st.user; }
      } catch {}
    }
    if (mode !== 'server') return;
    if (!user) { goLogin(); return new Promise(() => {}); } // berhenti: sedang pindah ke login
    const [s, d] = await Promise.all([api('GET', 'settings'), api('GET', 'documents')]);
    settingsCache = s.settings || null;
    docsCache = d.documents || [];
  }
  function ready(fn) {
    init().then(fn).catch(err => {
      console.error(err);
      document.body.insertAdjacentHTML('afterbegin', `<div style="background:#c23b3b;color:#fff;padding:10px 16px">Gagal memuat data dari server: ${escapeHtml(err.message)}. Muat ulang halaman.</div>`);
    });
  }

  function putDoc(doc, keepalive) {
    inflight++; emitSync('saving');
    return api('PUT', 'documents/' + doc.id, { document: doc }, { keepalive })
      .then(() => { inflight--; if (!inflight && !pending.size) emitSync('saved'); })
      .catch(e => { inflight--; emitSync('error', e.message); throw e; });
  }
  function queuePut(doc) {
    clearTimeout(pending.get(doc.id));
    emitSync('saving');
    pending.set(doc.id, setTimeout(() => { pending.delete(doc.id); putDoc(doc).catch(() => {}); }, 800));
  }
  function flush(keepalive) {
    for (const [id, t] of pending) {
      clearTimeout(t); pending.delete(id);
      const doc = docsCache.find(d => d.id === id);
      if (doc) putDoc(doc, keepalive).catch(() => {});
    }
  }
  window.addEventListener('pagehide', () => { if (mode === 'server') flush(true); });
  window.addEventListener('beforeunload', e => {
    if (mode === 'server' && (pending.size || inflight)) { flush(true); e.preventDefault(); e.returnValue = ''; }
  });
  function hasUnsaved() { return pending.size > 0 || inflight > 0; }

  // Jenis surat bawaan. layout 'surat' = surat dinas (nomor, perihal, kepada); 'naskah' = berjudul (keterangan, tugas, berita acara)
  const TEMPLATES = {
    undangan: {
      label: 'Surat Undangan', desc: 'Rapat, acara, kegiatan', kode: 'UND', layout: 'surat',
      perihal: 'Undangan Rapat', kepada: 'Bapak/Ibu ...\ndi\nTempat',
      body: 'Dengan hormat,\n\nSehubungan dengan ..., kami mengundang Bapak/Ibu untuk hadir pada:\n\nHari/Tanggal : Senin, 4 Januari 2027\nWaktu : 09.00 WIB s.d. selesai\nTempat : Ruang Rapat\nAcara : ...\n\nMengingat pentingnya acara tersebut, kami mengharapkan kehadiran Bapak/Ibu tepat pada waktunya. Atas perhatian dan kehadirannya, kami ucapkan terima kasih.',
    },
    permohonan: {
      label: 'Surat Permohonan', desc: 'Izin, bantuan, peminjaman', kode: 'PMH', layout: 'surat',
      perihal: 'Permohonan ...', kepada: 'Bapak/Ibu ...\ndi\nTempat',
      body: 'Dengan hormat,\n\nSehubungan dengan akan dilaksanakannya ..., dengan ini kami mengajukan permohonan ... kepada Bapak/Ibu.\n\nSebagai bahan pertimbangan, bersama ini kami lampirkan ...\n\nDemikian permohonan ini kami sampaikan. Atas perhatian dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.',
    },
    pemberitahuan: {
      label: 'Surat Pemberitahuan', desc: 'Informasi resmi ke pihak lain', kode: 'PBR', layout: 'surat',
      perihal: 'Pemberitahuan ...', kepada: 'Bapak/Ibu ...\ndi\nTempat',
      body: 'Dengan hormat,\n\nBersama surat ini kami beritahukan bahwa ...\n\nDemikian pemberitahuan ini kami sampaikan. Atas perhatiannya, kami ucapkan terima kasih.',
    },
    keterangan: {
      label: 'Surat Keterangan', desc: 'Aktif kuliah, bekerja, dll.', kode: 'KET', layout: 'naskah', judul: 'SURAT KETERANGAN',
      perihal: 'Keterangan ...',
      body: 'Yang bertanda tangan di bawah ini:\n\nNama : ...\nNIP : ...\nJabatan : ...\n\nmenerangkan dengan sebenarnya bahwa:\n\nNama : ...\nNIM : ...\nProgram Studi : ...\n\nadalah benar ...\n\nDemikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.',
    },
    tugas: {
      label: 'Surat Tugas', desc: 'Penugasan pegawai/dosen', kode: 'ST', layout: 'naskah', judul: 'SURAT TUGAS',
      perihal: 'Penugasan ...',
      body: 'Yang bertanda tangan di bawah ini menugaskan kepada:\n\nNama : ...\nNIP : ...\nJabatan : ...\n\nUntuk ... yang dilaksanakan pada:\n\nHari/Tanggal : ...\nTempat : ...\n\nDemikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.',
    },
    pengumuman: {
      label: 'Pengumuman', desc: 'Informasi untuk umum', kode: 'PENG', layout: 'naskah', judul: 'PENGUMUMAN',
      perihal: 'Pengumuman ...',
      body: 'Diberitahukan kepada seluruh ... bahwa ...\n\n1. ...\n2. ...\n\nDemikian pengumuman ini disampaikan untuk diketahui dan dilaksanakan sebagaimana mestinya.',
    },
    beritaacara: {
      label: 'Berita Acara', desc: 'Catatan resmi kegiatan', kode: 'BA', layout: 'naskah', judul: 'BERITA ACARA',
      perihal: 'Berita Acara ...',
      body: 'Pada hari ini ..., tanggal ..., bertempat di ..., telah dilaksanakan ... dengan rincian sebagai berikut:\n\n## Peserta\n\n1. ...\n2. ...\n\n## Hasil\n\n1. ...\n2. ...\n\nDemikian berita acara ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.',
    },
    kosong: { label: 'Surat Kosong', desc: 'Mulai dari nol', kode: 'UM', layout: 'surat', perihal: '', kepada: '', body: 'Dengan hormat,\n\n' },
  };
  const TPL_FIELDS = ['label', 'desc', 'kode', 'layout', 'judul', 'perihal', 'kepada', 'body'];
  const cleanTemplate = t => ({
    key: t.key, label: String(t.label || 'Surat'), desc: String(t.desc || ''), kode: String(t.kode || 'UM').trim() || 'UM',
    layout: t.layout === 'naskah' ? 'naskah' : 'surat', judul: String(t.judul || ''), perihal: String(t.perihal || ''),
    kepada: String(t.kepada || ''), body: String(t.body || ''),
  });

  // Format halaman bawaan surat dinas (A4, margin 2-2-2-3)
  const DEFAULT_FORMAT = {
    font: 'Times New Roman', size: 12, line: 1.15, chapterSize: 14,
    top: 2, right: 2, bottom: 2, left: 3, indent: 0, gap: 6, align: 'justify',
  };
  const FORMAT_FIELDS = Object.keys(DEFAULT_FORMAT);
  const pickFormat = f => Object.fromEntries(FORMAT_FIELDS.map(k => [k, f && f[k] != null ? f[k] : DEFAULT_FORMAT[k]]));

  // ---------- Pengaturan admin ----------
  const SETTINGS_KEY = 'ruangtulis.settings.v1';
  const SETTINGS_VERSION = 2; // 2 = surat menyurat (versi 1 = skripsi)

  function builtinTemplates() {
    return Object.entries(TEMPLATES).map(([key, t]) => cleanTemplate({ key, ...t }));
  }
  function defaultKop(inst) {
    inst = inst || {};
    return {
      lines: [inst.university || 'NAMA INSTANSI', inst.faculty || 'NAMA UNIT KERJA'].join('\n'),
      alamat: 'Jl. Alamat Lengkap No. 1, Kota, Kode Pos',
      kontak: 'Telp. (021) 000000 · Email: info@instansi.ac.id · www.instansi.ac.id',
      logo: inst.logo || '', instansi: 'INST', kota: 'Kota',
    };
  }
  function defaultSettings(inst) {
    return {
      version: SETTINGS_VERSION,
      formats: [
        { id: 'dinas', name: 'Surat Dinas', ...DEFAULT_FORMAT },
        { id: 'spasi1', name: 'Spasi 1', ...DEFAULT_FORMAT, line: 1 },
        { id: 'menjorok', name: 'Paragraf Menjorok', ...DEFAULT_FORMAT, indent: 1.25 },
        { id: 'arial11', name: 'Arial 11', ...DEFAULT_FORMAT, font: 'Arial', size: 11, chapterSize: 13 },
      ],
      defaultFormatId: 'dinas', lockFormat: false,
      kop: defaultKop(inst),
      signers: [{ id: 'ttd1', jabatan: 'Kepala ...', nama: 'Nama Pejabat, S.T., M.T.', nip: '' }],
      numbering: { pattern: '{urut}/{kode}/{instansi}/{bulan}/{tahun}', digits: 3 },
      templates: builtinTemplates(),
      pinHash: hashPin('admin'),
    };
  }
  function hashPin(pin) {
    // bukan pengamanan sungguhan: hanya penghalang agar pengguna tidak asal mengubah
    let h = 5381; for (const c of 'ruangtulis:' + pin) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
    return h.toString(36);
  }
  function getSettings() {
    let saved = null;
    if (mode === 'server') saved = settingsCache;
    else { try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch {} }
    if (!saved) return defaultSettings();
    // pengaturan lama (skripsi): pertahankan PIN, logo, nama instansi, dan izin pendaftaran saja
    if ((saved.version || 1) < SETTINGS_VERSION) {
      const base = defaultSettings(saved.institution);
      return { ...base, pinHash: saved.pinHash || base.pinHash, allowRegistration: saved.allowRegistration };
    }
    const base = defaultSettings();
    const s = { ...base, ...saved, kop: { ...base.kop, ...(saved.kop || {}) }, numbering: { ...base.numbering, ...(saved.numbering || {}) } };
    if (!Array.isArray(s.formats) || !s.formats.length) s.formats = base.formats;
    s.formats = s.formats.map(f => ({ id: f.id || uid(), name: f.name || 'Format', ...pickFormat(f) }));
    if (!s.formats.some(f => f.id === s.defaultFormatId)) s.defaultFormatId = s.formats[0].id;
    if (!Array.isArray(s.templates) || !s.templates.length) s.templates = base.templates;
    s.templates = s.templates.filter(t => t && t.key).map(cleanTemplate);
    if (!s.templates.length) s.templates = base.templates;
    if (!Array.isArray(s.signers)) s.signers = [];
    s.signers = s.signers.map(x => ({ id: x.id || uid(), jabatan: String(x.jabatan || ''), nama: String(x.nama || ''), nip: String(x.nip || '') }));
    return s;
  }
  // Mode server: mengembalikan Promise. Mode lokal: true/false.
  function saveSettings(s) {
    s = { ...s, version: SETTINGS_VERSION };
    if (mode === 'server') {
      const { pinHash, ...clean } = s;
      settingsCache = JSON.parse(JSON.stringify(clean));
      emitSync('saving');
      return api('PUT', 'settings', { settings: clean }).then(() => { emitSync('saved'); return true; })
        .catch(e => { emitSync('error', e.message); throw e; });
    }
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); return true; }
    catch (e) { console.warn('Gagal menyimpan pengaturan', e); return false; }
  }
  function checkPin(pin) { return hashPin(pin) === getSettings().pinHash; }

  function templates() { return getSettings().templates; }
  function template(key) { const t = templates(); return t.find(x => x.key === key) || t[0]; }

  function defaultFormat() {
    const s = getSettings();
    return pickFormat(s.formats.find(f => f.id === s.defaultFormatId));
  }
  function isFormatLocked() { return !!getSettings().lockFormat; }
  function formatOf(doc) {
    if (isFormatLocked()) return defaultFormat();
    return pickFormat({ ...defaultFormat(), ...(doc.format || {}) });
  }

  // ---------- Nomor surat otomatis ----------
  // Penghitung per kode per tahun. Mode server: diambil dari server agar tidak ada nomor ganda.
  const COUNTER_KEY = 'ruangtulis.counters.v1';
  function localCounters() { try { return JSON.parse(localStorage.getItem(COUNTER_KEY)) || {}; } catch { return {}; } }
  async function nextNumber(kode, year) {
    if (mode === 'server') return (await api('POST', 'nomor', { kode, tahun: Number(year) })).urut;
    const c = localCounters(), k = `${kode}|${year}`;
    c[k] = (Number(c[k]) || 0) + 1;
    localStorage.setItem(COUNTER_KEY, JSON.stringify(c));
    return c[k];
  }
  async function getCounters() {
    if (mode === 'server') return (await api('GET', 'admin/counters')).counters || {};
    return localCounters();
  }
  async function setCounters(c) {
    if (mode === 'server') return api('PUT', 'admin/counters', { counters: c });
    localStorage.setItem(COUNTER_KEY, JSON.stringify(c));
  }
  function formatNomor(doc, urut) {
    const S = getSettings();
    return Formatter.nomor(S.numbering.pattern, { urut, kode: doc.kode, instansi: S.kop.instansi, iso: doc.tanggal, digits: Number(S.numbering.digits) || 3 });
  }

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // Dokumen skripsi lama diubah jadi naskah agar tetap bisa dibuka
  function normalize(d) {
    if (!d || d.kind === 'surat') return d;
    const body = (d.chapters || []).map(c => `## ${c.title}\n\n${c.body || ''}`).join('\n\n');
    return {
      id: d.id, kind: 'surat', type: 'lama', typeLabel: 'Dokumen lama', layout: 'naskah', kode: 'UM',
      title: d.title || 'Dokumen lama', judul: d.title || '', perihal: d.title || '', nomor: '', sifat: '-', lampiran: '-',
      tanggal: todayIso(), tempat: '', kepada: '', body, ttd: { jabatan: '', nama: d.author || '', nip: '' }, tembusan: '',
      showKop: true, images: d.images || {}, format: d.format, createdAt: d.createdAt || Date.now(), updatedAt: d.updatedAt || Date.now(), history: d.history || [],
    };
  }

  function load() {
    const raw = mode === 'server' ? docsCache.slice() : localDocs();
    return raw.map(normalize);
  }
  function localDocs() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
  function save(docs) {
    try { localStorage.setItem(KEY, JSON.stringify(docs)); return true; }
    catch (e) { console.warn('Gagal menyimpan', e); return false; }
  }

  function all() { return load().sort((a, b) => b.updatedAt - a.updatedAt); }
  function get(id) { return load().find(d => d.id === id); }

  function store(doc) {
    if (mode === 'server') { docsCache.push(doc); putDoc(doc).catch(() => {}); return doc; }
    const docs = localDocs(); docs.push(doc); save(docs);
    return doc;
  }

  function create({ type, perihal = '', kepada = null, tanggal = '', signerId = '' }) {
    const tpl = template(type);
    const S = getSettings();
    const signer = S.signers.find(x => x.id === signerId) || S.signers[0] || {};
    const now = Date.now();
    const p = perihal || tpl.perihal || tpl.label;
    return store({
      id: uid(), kind: 'surat', type: tpl.key, typeLabel: tpl.label, layout: tpl.layout, kode: tpl.kode,
      title: p, perihal: p, judul: tpl.judul || tpl.label.toUpperCase(),
      nomor: '', sifat: 'Biasa', lampiran: '-', tanggal: tanggal || todayIso(), tempat: S.kop.kota || '',
      kepada: kepada != null && kepada !== '' ? kepada : tpl.kepada, body: tpl.body,
      ttd: { jabatan: signer.jabatan || '', nama: signer.nama || '', nip: signer.nip || '' },
      tembusan: '', showKop: true, images: {}, format: defaultFormat(), createdAt: now, updatedAt: now, history: [],
    });
  }
  // Salin surat: isi sama, nomor dikosongkan, tanggal hari ini
  function duplicate(id) {
    const src = get(id); if (!src) return null;
    const now = Date.now();
    const copy = JSON.parse(JSON.stringify(src));
    return store({ ...copy, id: uid(), nomor: '', tanggal: todayIso(), title: (src.title || 'Surat') + ' (salinan)', createdAt: now, updatedAt: now, history: [] });
  }

  function update(doc) {
    doc.updatedAt = Date.now();
    const day = new Date().toISOString().slice(0, 10);
    const words = countWords(doc);
    doc.history = (doc.history || []).filter(h => h.day !== day).concat({ day, words }).slice(-30);
    if (mode === 'server') {
      docsCache = docsCache.map(d => (d.id === doc.id ? doc : d));
      if (!docsCache.some(d => d.id === doc.id)) docsCache.push(doc);
      queuePut(doc); return;
    }
    const docs = localDocs().map(d => (d.id === doc.id ? doc : d));
    return save(docs);
  }

  function remove(id) {
    if (mode === 'server') {
      clearTimeout(pending.get(id)); pending.delete(id);
      docsCache = docsCache.filter(d => d.id !== id);
      return api('DELETE', 'documents/' + id).catch(e => emitSync('error', e.message));
    }
    save(localDocs().filter(d => d.id !== id));
  }

  function stripMarkup(s) {
    return s.replace(/^#{1,3}\s*/gm, '').replace(/^>\s?/gm, '').replace(/\[(gambar|tabel)[^\]]*\]/gi, '')
      .replace(/\[(kiri|tengah|rata|kanan)\]/gi, '').replace(/[*|_^~:]/g, ' ');
  }
  function wordsIn(text) { const m = stripMarkup(text || '').match(/[\p{L}\p{N}'-]+/gu); return m ? m.length : 0; }
  function countWords(doc) { return wordsIn(doc.body); }

  // Kelengkapan surat: bagian wajib yang sudah diisi
  function checklist(doc) {
    const items = [
      ['Nomor surat', !!doc.nomor],
      ['Tanggal', !!doc.tanggal],
      doc.layout === 'naskah' ? ['Judul naskah', !!(doc.judul || '').trim()] : ['Perihal', !!(doc.perihal || '').trim()],
      ...(doc.layout === 'naskah' ? [] : [['Tujuan (Kepada)', !!(doc.kepada || '').trim() && !/\.\.\./.test(doc.kepada)]]),
      ['Isi tanpa titik-titik', wordsIn(doc.body) > 5 && !/\.\.\./.test(doc.body)],
      ['Penanda tangan', !!(doc.ttd && doc.ttd.nama && doc.ttd.jabatan)],
    ];
    return items.map(([label, ok]) => ({ label, ok }));
  }
  function isFinal(doc) { return !!doc.nomor; }

  function applyFormatToAll(f) {
    if (mode === 'server') {
      docsCache.forEach(d => { d.format = pickFormat(f); });
      return api('POST', 'admin/apply-format', { format: pickFormat(f) }).then(r => r.updated);
    }
    const docs = localDocs(); docs.forEach(d => { d.format = pickFormat(f); }); save(docs); return docs.length;
  }

  // Pindahkan dokumen lama dari browser ini ke akun di server
  async function importLocalDocs() {
    const docs = localDocs();
    let n = 0;
    for (const d of docs) {
      if (docsCache.some(x => x.id === d.id)) continue;
      let doc = { ...d };
      try { await api('PUT', 'documents/' + doc.id, { document: doc }); }
      catch (e) {
        if (e.status !== 404) throw e;            // id sudah dipakai akun lain: buat id baru
        doc = { ...d, id: uid() };
        await api('PUT', 'documents/' + doc.id, { document: doc });
      }
      docsCache.push(doc); n++;
    }
    try { localStorage.setItem('ruangtulis.migrated.' + user.username, '1'); } catch {}
    return n;
  }
  function localDocsToImport() {
    if (mode !== 'server' || !user) return 0;
    try { if (localStorage.getItem('ruangtulis.migrated.' + user.username)) return 0; } catch {}
    return localDocs().filter(d => !docsCache.some(x => x.id === d.id)).length;
  }
  function localSettings() { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch { return null; } }

  return {
    init, ready, api, hasUnsaved, flush: () => flush(true), importLocalDocs, localDocsToImport, localSettings,
    get mode() { return mode; }, get user() { return user; }, get status() { return status; },
    get hasServerSettings() { return !!settingsCache; },
    logout: () => api('POST', 'logout', undefined, { allow401: true }).finally(() => location.replace('login.html')),
    TEMPLATES, TPL_FIELDS, DEFAULT_FORMAT, FORMAT_FIELDS, pickFormat, builtinTemplates, defaultSettings, getSettings, saveSettings,
    hashPin, checkPin, templates, template, defaultFormat, isFormatLocked, formatOf, applyFormatToAll,
    nextNumber, getCounters, setCounters, formatNomor, todayIso,
    all, get, create, duplicate, update, remove, uid, wordsIn, countWords, checklist, isFinal };
})();

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'baru saja';
  if (s < 3600) return Math.floor(s / 60) + ' menit lalu';
  if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
  if (s < 86400 * 30) return Math.floor(s / 86400) + ' hari lalu';
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Dialog konfirmasi di dalam halaman (pengganti confirm())
function askConfirm(message, okLabel = 'Hapus') {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'modal-back open';
    back.innerHTML = `<div class="modal" style="max-width:400px"><h2>Konfirmasi</h2><p class="sub">${escapeHtml(message)}</p>
      <div class="modal-actions"><button class="btn" data-v="0">Batal</button><button class="btn btn-primary" style="background:var(--danger);border-color:var(--danger)" data-v="1">${escapeHtml(okLabel)}</button></div></div>`;
    back.addEventListener('click', e => {
      const v = e.target.dataset.v;
      if (e.target === back || v != null) { back.remove(); resolve(v === '1'); }
    });
    document.body.appendChild(back);
    back.querySelector('[data-v="1"]').focus();
  });
}
