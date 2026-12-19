// Penyimpanan data di localStorage
const Store = (() => {
  const KEY = 'ruangtulis.docs.v1';

  const TEMPLATES = {
    skripsi: {
      label: 'Skripsi',
      chapters: [
        ['PENDAHULUAN', '## Latar Belakang\n\n\n## Rumusan Masalah\n\n\n## Tujuan Penelitian\n\n\n## Manfaat Penelitian\n\n\n## Batasan Masalah\n\n'],
        ['TINJAUAN PUSTAKA', '## Penelitian Terdahulu\n\n\n## Landasan Teori\n\n'],
        ['METODOLOGI PENELITIAN', '## Tahapan Penelitian\n\n\n## Metode Pengumpulan Data\n\n\n## Metode Analisis\n\n'],
        ['HASIL DAN PEMBAHASAN', '## Hasil\n\n\n## Pembahasan\n\n'],
        ['KESIMPULAN DAN SARAN', '## Kesimpulan\n\n\n## Saran\n\n'],
      ],
    },
    proposal: {
      label: 'Proposal',
      chapters: [
        ['PENDAHULUAN', '## Latar Belakang\n\n\n## Rumusan Masalah\n\n\n## Tujuan\n\n'],
        ['TINJAUAN PUSTAKA', '## Landasan Teori\n\n'],
        ['METODOLOGI PENELITIAN', '## Tahapan Penelitian\n\n\n## Jadwal Penelitian\n\n'],
      ],
    },
    kp: {
      label: 'Laporan Kerja Praktik',
      chapters: [
        ['PENDAHULUAN', '## Latar Belakang\n\n\n## Tujuan Kerja Praktik\n\n'],
        ['GAMBARAN UMUM PERUSAHAAN', '## Sejarah Perusahaan\n\n\n## Struktur Organisasi\n\n'],
        ['PELAKSANAAN KERJA PRAKTIK', '## Kegiatan\n\n\n## Hasil Pekerjaan\n\n'],
        ['PENUTUP', '## Kesimpulan\n\n\n## Saran\n\n'],
      ],
    },
    kosong: { label: 'Dokumen Kosong', chapters: [['BAB BARU', '']] },
  };

  // Format halaman bawaan (pedoman umum skripsi)
  const DEFAULT_FORMAT = {
    font: 'Times New Roman', size: 12, line: 1.5, chapterSize: 14,
    top: 4, right: 3, bottom: 3, left: 4, indent: 1.25, gap: 6, align: 'justify',
  };
  const FORMAT_FIELDS = Object.keys(DEFAULT_FORMAT);
  const pickFormat = f => Object.fromEntries(FORMAT_FIELDS.map(k => [k, f && f[k] != null ? f[k] : DEFAULT_FORMAT[k]]));

  // ---------- Pengaturan admin ----------
  const SETTINGS_KEY = 'ruangtulis.settings.v1';
  const TEMPLATE_DESC = { skripsi: 'BAB I–V lengkap', proposal: 'BAB I–III', kp: 'Laporan magang/KP', kosong: 'Mulai dari nol' };

  function builtinTemplates() {
    return Object.entries(TEMPLATES).map(([key, t]) => ({
      key, label: t.label, desc: TEMPLATE_DESC[key] || '',
      chapters: t.chapters.map(([title, body]) => ({ title, body })),
    }));
  }
  function defaultSettings() {
    const formats = [
      { id: 'standar', name: 'Standar Skripsi', ...DEFAULT_FORMAT },
      { id: 'm4433', name: 'Margin 4-4-3-3', ...DEFAULT_FORMAT, top: 4, left: 4, bottom: 3, right: 3 },
      { id: 'spasi2', name: 'Spasi 2', ...DEFAULT_FORMAT, line: 2 },
      { id: 'arial11', name: 'Arial 11', ...DEFAULT_FORMAT, font: 'Arial', size: 11, chapterSize: 13 },
    ];
    let defaultFormatId = 'standar';
    // pindahkan format bawaan lama (versi sebelum ada admin)
    try {
      const old = JSON.parse(localStorage.getItem('ruangtulis.defaultFormat'));
      if (old) { formats.unshift({ id: 'lama', name: 'Format bawaan sebelumnya', ...pickFormat(old) }); defaultFormatId = 'lama'; }
    } catch {}
    return {
      formats, defaultFormatId, lockFormat: false,
      institution: { university: 'NAMA UNIVERSITAS', faculty: 'FAKULTAS TEKNIK', logo: '' },
      templates: builtinTemplates(),
      pinHash: hashPin('admin'),
    };
  }
  function hashPin(pin) {
    // bukan pengamanan sungguhan: hanya penghalang agar mahasiswa tidak asal mengubah
    let h = 5381; for (const c of 'ruangtulis:' + pin) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
    return h.toString(36);
  }
  function getSettings() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch {}
    const base = defaultSettings();
    if (!saved) return base;
    const s = { ...base, ...saved, institution: { ...base.institution, ...(saved.institution || {}) } };
    if (!Array.isArray(s.formats) || !s.formats.length) s.formats = base.formats;
    s.formats = s.formats.map(f => ({ id: f.id || uid(), name: f.name || 'Format', ...pickFormat(f) }));
    if (!s.formats.some(f => f.id === s.defaultFormatId)) s.defaultFormatId = s.formats[0].id;
    if (!Array.isArray(s.templates) || !s.templates.length) s.templates = base.templates;
    return s;
  }
  function saveSettings(s) {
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
  // format yang berlaku untuk dokumen: dikunci admin -> format pedoman, selain itu milik dokumen
  function formatOf(doc) {
    if (isFormatLocked()) return defaultFormat();
    return pickFormat({ ...defaultFormat(), ...(doc.format || {}) });
  }

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
  }
  function save(docs) { try { localStorage.setItem(KEY, JSON.stringify(docs)); } catch (e) { console.warn("Gagal menyimpan", e); } }

  function all() { return load().sort((a, b) => b.updatedAt - a.updatedAt); }
  function get(id) { return load().find(d => d.id === id); }

  function create({ title, type, author = '', nim = '', prodi = '', advisor = '', year = new Date().getFullYear() }) {
    const tpl = template(type);
    const now = Date.now();
    const doc = {
      id: uid(), title: title || 'Dokumen Tanpa Judul', type: tpl.key, typeLabel: tpl.label,
      author, nim, prodi, advisor, year: String(year),
      chapters: (tpl.chapters.length ? tpl.chapters : [{ title: 'BAB BARU', body: '' }]).map(c => ({ id: uid(), title: c.title, body: c.body })),
      references: [], format: defaultFormat(), createdAt: now, updatedAt: now, history: [],
    };
    const docs = load(); docs.push(doc); save(docs);
    return doc;
  }

  function update(doc) {
    doc.updatedAt = Date.now();
    // catat jumlah kata harian untuk statistik
    const day = new Date().toISOString().slice(0, 10);
    const words = countWords(doc);
    doc.history = (doc.history || []).filter(h => h.day !== day).concat({ day, words }).slice(-30);
    const docs = load().map(d => (d.id === doc.id ? doc : d));
    save(docs);
  }

  function remove(id) { save(load().filter(d => d.id !== id)); }

  function stripMarkup(s) {
    return s.replace(/^#{1,3}\s*/gm, '').replace(/\[(gambar|tabel)[^\]]*\]/gi, '').replace(/\[@[^\]]+\]/g, '').replace(/[*|_]/g, ' ');
  }
  function wordsIn(text) { const m = stripMarkup(text || '').match(/[\p{L}\p{N}'-]+/gu); return m ? m.length : 0; }
  function countWords(doc) { return doc.chapters.reduce((n, c) => n + wordsIn(c.body), 0); }

  // Bab dianggap "terisi" bila tiap subbab punya isi minimal 30 kata
  function chapterProgress(ch) {
    const w = wordsIn(ch.body.replace(/^#{2,3}.*$/gm, ''));
    return Math.min(100, Math.round((w / 300) * 100));
  }
  function docProgress(doc) {
    if (!doc.chapters.length) return 0;
    return Math.round(doc.chapters.reduce((n, c) => n + chapterProgress(c), 0) / doc.chapters.length);
  }

  // terapkan format ke semua dokumen yang ada
  function applyFormatToAll(f) {
    const docs = load(); docs.forEach(d => { d.format = pickFormat(f); }); save(docs); return docs.length;
  }

  return { TEMPLATES, DEFAULT_FORMAT, FORMAT_FIELDS, pickFormat, builtinTemplates, defaultSettings, getSettings, saveSettings,
    hashPin, checkPin, templates, template, defaultFormat, isFormatLocked, formatOf, applyFormatToAll, all, get, create, update, remove, uid, wordsIn, countWords, chapterProgress, docProgress };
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
