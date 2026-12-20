// Mengubah teks polos menjadi surat resmi berformat (kop, nomor, tanggal, tanda tangan)
const Formatter = (() => {
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const BULAN_H = ['Muharram', 'Safar', 'Rabiul Awal', 'Rabiul Akhir', 'Jumadil Awal', 'Jumadil Akhir', 'Rajab', 'Syakban', 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah'];
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

  function parseDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  // "2026-12-19" -> "19 Desember 2026"
  function tanggal(iso) {
    const d = parseDate(iso);
    return d ? `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}` : '';
  }
  function hariTanggal(iso) {
    const d = parseDate(iso);
    return d ? `${HARI[d.getDay()]}, ${tanggal(iso)}` : '';
  }
  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  // Tanggal Hijriah (kalender Umm al-Qura). offset: koreksi hari sesuai ketetapan setempat
  const hijriFmt = (() => { try { return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' }); } catch { return null; } })();
  function hijri(iso, offset = 0) {
    const d = parseDate(iso);
    if (!d || !hijriFmt) return null;
    d.setDate(d.getDate() + (Number(offset) || 0));
    const p = {};
    hijriFmt.formatToParts(d).forEach(x => { p[x.type] = x.value; });
    const day = parseInt(p.day, 10), month = parseInt(p.month, 10), year = parseInt(p.year, 10);
    return isNaN(day + month + year) ? null : { day, month, year, monthName: BULAN_H[month - 1] };
  }
  function tanggalH(iso, offset) {
    const h = hijri(iso, offset);
    return h ? `${h.day} ${h.monthName} ${h.year} H` : '';
  }

  // Nomor surat dari pola, contoh {urut}/{kode}/{instansi}/{bulan}/{tahun} -> 007/SK/A/VII/1448
  // {bulan} = bulan Hijriah (Romawi), {tahun} = tahun Hijriah, {instansi} = A (internal) / B (eksternal)
  function nomor(pattern, { urut, kode, instansi, unit, iso, digits = 3, hijriOffset = 0 }) {
    const d = parseDate(iso) || new Date();
    const h = hijri(iso || todayIso(), hijriOffset) || { month: d.getMonth() + 1, year: d.getFullYear() };
    return String(pattern || '{urut}/{kode}/{instansi}/{bulan}/{tahun}')
      .replace(/\{urut\}/g, String(urut).padStart(digits, '0'))
      .replace(/\{kode\}/g, kode || '')
      .replace(/\{instansi\}/g, instansi || '')
      .replace(/\{unit\}/g, unit || '')
      .replace(/\{bulan\}/g, ROMAN[h.month])
      .replace(/\{bulanM\}/g, ROMAN[d.getMonth() + 1])
      .replace(/\{blnH\}/g, String(h.month).padStart(2, '0'))
      .replace(/\{bln\}/g, String(d.getMonth() + 1).padStart(2, '0'))
      .replace(/\{tahunM\}/g, String(d.getFullYear()))
      .replace(/\{tahunH\}/g, String(h.year))
      .replace(/\{tahun\}/g, String(h.year))
      .replace(/\/{2,}/g, '/').replace(/^\/|\/$/g, '');
  }

  function inline(text) {
    let s = escapeHtml(text);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__(?!\s)(.+?)__/g, '<u>$1</u>');
    s = s.replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');
    s = s.replace(/\^([^\s^]{1,30})\^/g, '<sup>$1</sup>');
    s = s.replace(/~([^\s~]{1,30})~/g, '<sub>$1</sub>');
    s = s.replace(/(^|\s)_(?!\s)(.+?)_(?=\s|$|[.,;:])/g, '$1<em>$2</em>');
    // [gaya huruf=Arial; ukuran=14; warna=#c00000]teks[/gaya]
    for (let k = 0; k < 3 && s.includes('[gaya '); k++)
      s = s.replace(/\[gaya ([^\]]{1,160})\]((?:(?!\[gaya )[\s\S])+?)\[\/gaya\]/g, (m, o, t) => { const st = spanStyle(o); return st ? `<span style="${st}">${t}</span>` : t; });
    return s;
  }
  // opsi gaya teks: huruf, ukuran (pt), warna (#rrggbb)
  function gayaOpts(o) {
    const r = {};
    String(o || '').split(';').forEach(p => {
      const m = p.match(/^\s*(huruf|ukuran|warna)\s*=\s*(.+?)\s*$/i); if (!m) return;
      const k = m[1].toLowerCase(), v = m[2].replace(/&amp;/g, '&');
      // jenis huruf tidak lagi diatur di isi surat (selalu huruf baku); tanda huruf=... lama diabaikan
      if (k === 'ukuran' && Number(v) >= 6 && Number(v) <= 72) r.size = Number(v);
      if (k === 'warna' && /^#[0-9a-f]{6}$/i.test(v)) r.color = v;
    });
    return r;
  }
  function spanStyle(o) {
    const g = gayaOpts(o), st = [];
    if (g.size) st.push(`font-size:${g.size}pt`);
    if (g.color) st.push(`color:${g.color}`);
    return st.join(';');
  }
  // gaya satu bagian surat (isi / kelengkapan): huruf, ukuran, warna, spasi baris, spasi sebelum/sesudah
  function scopeStyle(g, isi) {
    if (!g) return '';
    const st = [];
    if (Number(g.size) >= 6 && Number(g.size) <= 72) st.push(`font-size:${Number(g.size)}pt`);
    if (/^#[0-9a-f]{6}$/i.test(g.color || '') && g.color.toLowerCase() !== '#000000') st.push(`color:${g.color}`);
    if (Number(g.line) >= 0.8 && Number(g.line) <= 4) st.push(`line-height:${Number(g.line)}`);
    const sp = v => v !== '' && v != null && Number(v) >= 0 && Number(v) <= 72;
    if (isi) {
      if (sp(g.before)) st.push(`--f-before:${Number(g.before)}pt`);
      if (sp(g.after)) st.push(`--f-gap:${Number(g.after)}pt`);
    } else {
      if (sp(g.before)) st.push(`margin-top:${Number(g.before)}pt`);
      if (sp(g.after)) st.push(`margin-bottom:${Number(g.after)}pt`);
    }
    return st.join(';');
  }
  const lines = s => String(s || '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);

  // ---------- Baris bergaya (kop, pihak berwenang): huruf, ukuran, warna per baris ----------
  const COLOR_OK = /^#[0-9a-f]{6}$/i;
  // jenis huruf per baris hanya untuk kop surat; bagian lain memakai huruf baku (BODY_FONT)
  function rowStyle(r, kop) {
    const st = [];
    if (kop && r.font && FONT_STACK[r.font]) st.push(`font-family:${FONT_STACK[r.font].replace(/"/g, "'")}`);
    if (Number(r.size) > 0) st.push(`font-size:${Math.min(40, Number(r.size))}pt`);
    if (COLOR_OK.test(r.color || '') && r.color.toLowerCase() !== '#000000') st.push(`color:${r.color}`);
    st.push(`font-weight:${r.bold === false ? 'normal' : 'bold'}`);
    if (r.italic) st.push('font-style:italic');
    st.push(`text-decoration:${r.underline ? 'underline' : 'none'}`);
    return st.join(';');
  }
  const rowsHtml = (rows, cls, kop) => (rows || []).filter(r => r && String(r.text || '').trim())
    .map(r => `<p class="${cls}" style="${rowStyle(r, kop)}">${escapeHtml(r.text)}</p>`).join('');
  // pengaturan kop versi lama (teks per baris) -> baris bergaya
  function kopRows(k) {
    if (Array.isArray(k.rows)) return k.rows;
    const ls = lines(k.lines);
    return ls.map((text, i) => ({ text, font: '', size: i === ls.length - 1 ? 16 : 13, color: '#000000', bold: true }));
  }

  const ALIGN_TAG = /^\[(kiri|tengah|rata|kanan)\]\s*/i;
  const ALIGN_CLASS = { kiri: 'f-left', tengah: 'f-center', rata: 'f-justify', kanan: 'f-right' };
  const IMG_DATA = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
  // "Hari/Tanggal : Senin" -> rincian yang titik duanya sejajar
  const DETAIL_RE = /^([^:|\[>#\s][^:]{0,31}?)(?:\s+:\s*(.*)|:\s+(\S.*))$/;
  const detailMatch = line => { const m = line.match(DETAIL_RE); return m ? [m[0], m[1], m[2] != null ? m[2] : m[3]] : null; };
  const MARKER = /^([a-z]|\d{1,2})[.)]\s+(.*)$/;
  const KONS = /^(menimbang|mengingat|memperhatikan|membaca|mendengar|menetapkan|kesatu|kedua|ketiga|keempat|kelima|keenam|ketujuh|kedelapan|kesembilan|kesepuluh|pertama)\b/i;

  // ---------- Bingkai tabel dan gambar ----------
  const LINE = { tipis: '1px solid #000', tebal: '2.5px solid #000', ganda: '3px double #000', putus: '1px dashed #000' };
  const BINGKAI = ['semua', 'luar', 'dalam', 'horizontal', 'tanpa'];
  const OPT_RE = /^(bingkai|garis|lebar)\s*:\s*(.*)$/i;
  function parseOpts(parts) {
    const o = {}, rest = [];
    parts.forEach(p => { const m = p.match(OPT_RE); if (m) o[m[1].toLowerCase()] = m[2].trim().toLowerCase(); else rest.push(p); });
    return { o, rest };
  }
  function cellBorder(mode, line, r, c, R, C) {
    const L = LINE[line] || LINE.tipis, N = 'none';
    let t = N, b = N, l = N, rt = N;
    if (mode === 'semua') t = b = l = rt = L;
    else if (mode === 'luar') { if (r === 0) t = L; if (r === R - 1) b = L; if (c === 0) l = L; if (c === C - 1) rt = L; }
    else if (mode === 'dalam') { if (r > 0) t = L; if (c > 0) l = L; }
    else if (mode === 'horizontal') { if (r === 0) t = b = L; if (r === R - 1) b = L; }
    return `border-top:${t};border-right:${rt};border-bottom:${b};border-left:${l}`;
  }

  // Isi surat: paragraf, daftar, rincian sejajar (termasuk konsideran a., b.), tabel, gambar, kutipan
  // baris tabel: diawali tanda |. Tab di baris biasa (mis. tempelan dari Word) dibaca sebagai spasi, bukan tabel.
  const isRow = raw => raw.trim().startsWith('|');
  const rowCells = raw => raw.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  const ALIGN_CSS = { kiri: 'left', tengah: 'center', rata: 'justify', kanan: 'right' };
  function renderBody(body, images = {}, opts = {}) {
    const out = [];
    const src = String(body || '').replace(/\r/g, '').split('\n');
    const dkStyle = opts.dkW ? ` style="min-width:${cm(opts.dkW)}"` : '';
    let para = [], list = null, quote = [], detail = [];

    const flushPara = () => {
      if (para.length) {
        let text = para.join(' '), cls = 'f-p';
        const m = text.match(ALIGN_TAG);
        if (m) { text = text.slice(m[0].length); cls += ' ' + ALIGN_CLASS[m[1].toLowerCase()]; }
        out.push(`<p class="${cls}">${inline(text)}</p>`);
      }
      para = [];
      if (quote.length) out.push(`<blockquote class="f-quote">${inline(quote.join(' '))}</blockquote>`);
      quote = [];
    };
    const flushList = () => {
      if (list) out.push(`<${list.tag} class="f-list">${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`);
      list = null;
    };
    const valueHtml = d => d.items
      ? `<table class="f-items">${d.items.map(it => `<tr><td class="f-im">${escapeHtml(it.m)}</td><td class="f-it">${inline(it.t)}</td></tr>`).join('')}</table>`
      : inline(d.v);
    const flushDetail = () => {
      // konsideran/diktum SK: rata margin kiri-kanan
      const kons = detail.some(d => d.items || KONS.test(d.k));
      const rows = detail.map(d => `<tr><td class="f-dk"${kons ? '' : dkStyle}>${inline(d.k)}</td><td class="f-dc">:</td><td class="f-dv">${valueHtml(d)}</td></tr>`).join('');
      if (detail.length) out.push(kons ? { kons: rows } : `<table class="f-detail">${rows}</table>`);
      detail = [];
    };
    const flush = () => { flushPara(); flushList(); flushDetail(); };

    for (let i = 0; i < src.length; i++) {
      const line = src[i].replace(/\t+/g, ' ').trim();
      let m;
      if (!line) { flush(); continue; }
      const last = detail[detail.length - 1];

      if (last && last.items && (m = line.match(MARKER))) {
        // lanjutan konsideran: b. ..., 2. ...
        last.items.push({ m: line.slice(0, line.indexOf(m[2])).trim(), t: m[2] });
      } else if ((m = line.match(/^#{1,3}\s+(.+)/))) {
        flush();
        const am = m[1].match(ALIGN_TAG);
        out.push(`<p class="f-h2${am ? ' ' + ALIGN_CLASS[am[1].toLowerCase()] : ''}">${inline(am ? m[1].slice(am[0].length) : m[1])}</p>`);
      } else if ((m = line.match(/^\[gambar\s*:?\s*([^\]]*)\]/i))) {
        flush();
        const parts = m[1].split('|').map(x => x.trim());
        const { o, rest } = parseOpts(parts.slice(1));
        const cap = parts[0] || '', id = rest[0] || '';
        const img = id && images[id];
        const border = o.bingkai && o.bingkai !== 'tanpa' ? `border:${(LINE[o.bingkai] || LINE.tipis)};padding:2px;` : '';
        const pic = img && IMG_DATA.test(img.data || '')
          ? `<img class="f-img" src="${img.data}" data-img="${escapeHtml(id)}" alt="${escapeHtml(cap)}"${border ? ` style="${border}"` : ''}>`
          : `<div class="f-figbox">${id ? '[ gambar tidak ditemukan ]' : '[ tempat gambar ]'}</div>`;
        out.push(`<div class="f-figure" data-line="${i}">${pic}${cap ? `<p class="f-caption">${inline(cap)}</p>` : ''}</div>`);
      } else if ((m = line.match(/^>\s?(.*)/))) {
        flushList(); flushDetail();
        if (para.length) { const q = quote; quote = []; flushPara(); quote = q; }
        quote.push(m[1]);
      } else if ((m = line.match(/^\[tabel\s*:?\s*([^\]]*)\]/i)) || isRow(src[i])) {
        flush();
        const tagLine = i;
        const { o, rest } = parseOpts(m ? m[1].split('|').map(x => x.trim()) : []);
        const cap = rest.join(' | ').trim();
        const rows = [];
        if (!m) i--;
        while (i + 1 < src.length && isRow(src[i + 1])) {
          i++;
          const cells = rowCells(src[i]);
          if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
          rows.push(cells);
        }
        const mode = BINGKAI.includes(o.bingkai) ? o.bingkai : 'semua';
        const C = Math.max(1, ...rows.map(r => r.length));
        const widths = (o.lebar || '').split(',').map(x => parseFloat(x)).filter(x => x > 0);
        const cols = widths.length === C ? `<colgroup>${widths.map(w => `<col style="width:${w}%">`).join('')}</colgroup>` : '';
        let t = cap ? `<p class="f-caption">${inline(cap)}</p>` : '';
        t += `<table class="f-table" data-line="${tagLine}" data-cols="${C}">${cols}`;
        rows.forEach((r, ri) => {
          const tag = ri === 0 ? 'th' : 'td';
          // perataan per sel: | [tengah] isi |
          t += '<tr>' + r.map((c, ci) => {
            const am = c.match(ALIGN_TAG);
            return `<${tag} style="${cellBorder(mode, o.garis, ri, ci, rows.length, r.length)}${am ? ';text-align:' + ALIGN_CSS[am[1].toLowerCase()] : ''}">${inline(am ? c.slice(am[0].length) : c)}</${tag}>`;
          }).join('') + '</tr>';
        });
        if (!rows.length) t += '<tr><td>(isi tabel dengan baris diawali tanda | )</td></tr>';
        out.push(t + '</table>');
      } else if ((m = line.match(/^[-*•]\s+(.+)/))) {
        flushPara(); flushDetail();
        if (!list || list.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; }
        list.items.push(m[1]);
      } else if ((m = line.match(/^\d+[.)]\s+(.+)/))) {
        flushPara(); flushDetail();
        if (!list || list.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; }
        list.items.push(m[1]);
      } else if ((m = detailMatch(line)) && m[1].trim().split(/\s+/).length <= 4) {
        flushList(); flushPara();
        const v = m[2], mk = v.match(MARKER);
        detail.push(mk ? { k: m[1].trim(), items: [{ m: v.slice(0, v.indexOf(mk[2])).trim(), t: mk[2] }] } : { k: m[1].trim(), v });
      } else {
        flushList(); flushDetail();
        if (quote.length) flushPara();
        para.push(line);
      }
    }
    flush();
    // Konsideran dan diktum (Menimbang ... Memperhatikan, MEMUTUSKAN, Menetapkan, KESATU ...) dijadikan satu tabel,
    // supaya titik dua semuanya sejajar. Paragraf pendek di antaranya (mis. MEMUTUSKAN) jadi baris selebar tabel.
    const html = [];
    for (let i = 0; i < out.length; i++) {
      const o = out[i];
      if (typeof o === 'string') { html.push(o); continue; }
      let rows = o.kons;
      for (;;) {
        let j = i + 1;
        const mid = [];
        while (j < out.length && typeof out[j] === 'string' && /^<p class="f-(p|h2)\b/.test(out[j]) && mid.length < 3) mid.push(out[j++]);
        if (j < out.length && typeof out[j] !== 'string') {
          rows += mid.map(m => `<tr class="f-kons-mid"><td colspan="3">${m}</td></tr>`).join('') + out[j].kons;
          i = j;
        } else break;
      }
      html.push(`<table class="f-detail f-kons">${rows}</table>`);
    }
    return html.join('\n');
  }

  // Jenis tiap baris isi, sama seperti cara renderBody membacanya: p (paragraf), h (judul bagian), detail, list,
  // quote, img, tabletag, row (baris tabel), blank. Dipakai toolbar untuk menentukan apa yang diratakan.
  function lineKinds(body) {
    const kinds = [];
    let items = false;
    String(body || '').replace(/\r/g, '').split('\n').forEach(raw => {
      const line = raw.replace(/\t+/g, ' ').trim();
      let k, m;
      if (!line) k = 'blank';
      else if (items && MARKER.test(line)) k = 'detail';
      else if (/^#{1,3}\s+\S/.test(line)) k = 'h';
      else if (/^\[gambar/i.test(line)) k = 'img';
      else if (/^>/.test(line)) k = 'quote';
      else if (/^\[tabel/i.test(line)) k = 'tabletag';
      else if (line.startsWith('|')) k = 'row';
      else if (/^[-*•]\s+\S/.test(line) || /^\d+[.)]\s+\S/.test(line)) k = 'list';
      else if ((m = detailMatch(line)) && m[1].trim().split(/\s+/).length <= 4) { k = 'detail'; items = MARKER.test(m[2] || ''); }
      else k = 'p';
      if (k !== 'detail') items = false;
      kinds.push(k);
    });
    return kinds;
  }

  // ---------- Kop surat: baris bergaya + logo kiri/kanan yang bisa digeser dan diubah ukurannya ----------
  const LOGO_OK = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;
  const WRAP = ['inline', 'square', 'tight', 'through', 'topBottom', 'behind', 'front'];
  const cm = v => `${Math.round(v * 1000) / 1000}cm`;
  function logoOf(k, side) {
    let l = side === 'left' ? (k.logoLeft || (k.logo ? { data: k.logo } : null)) : k.logoRight;
    if (!l || !LOGO_OK.test(l.data || '')) return null;
    const c = l.crop || {}, pc = v => Math.min(45, Math.max(0, Number(v) || 0));
    return { data: l.data, w: Math.min(10, Math.max(0.3, Number(l.w) || 2.3)), h: Number(l.h) > 0 ? Math.min(10, Number(l.h)) : 0,
      x: Number(l.x) || 0, y: Number(l.y) || 0, wrap: WRAP.includes(l.wrap) ? l.wrap : 'front',
      crop: { t: pc(c.t), r: pc(c.r), b: pc(c.b), l: pc(c.l) } };
  }
  // Gambar logo (dengan pangkas). word: versi sederhana untuk Word (tanpa pangkas/posisi bebas)
  function logoPic(l, side, word) {
    if (word) return `<img class="l-kop-img" data-logo="${side}" src="${l.data}" alt="Logo" style="width:${cm(l.w)}${l.h ? `;height:${cm(l.h)}` : ''}">`;
    const { t, r, b } = l.crop, lc = l.crop.l;
    let inner;
    if (l.h) {
      const iw = l.w / (1 - (lc + r) / 100), ih = l.h / (1 - (t + b) / 100);
      inner = `<img src="${l.data}" alt="Logo" draggable="false" style="width:${cm(iw)};height:${cm(ih)};margin-left:${cm(-iw * lc / 100)};margin-top:${cm(-ih * t / 100)}">`;
    } else inner = `<img src="${l.data}" alt="Logo" draggable="false" style="width:100%;height:auto">`;
    const st = [`width:${cm(l.w)}`];
    if (l.h) st.push(`height:${cm(l.h)}`);
    const shape = l.wrap === 'tight' || l.wrap === 'through';
    if (l.wrap === 'front' || l.wrap === 'behind') {
      st.push('position:absolute', `top:${cm(l.y)}`, side === 'left' ? `left:${cm(l.x)}` : `right:${cm(-l.x)}`);
    } else if (l.wrap === 'inline' || l.wrap === 'topBottom') {
      st.push('position:relative', `left:${cm(l.x)}`, `top:${cm(l.y)}`);
    } else {
      st.push(`float:${side}`, 'position:relative', `left:${cm(l.x)}`, `top:${cm(l.y)}`,
        side === 'left' ? `margin-right:${l.wrap === 'through' ? '0' : '0.2cm'}` : `margin-left:${l.wrap === 'through' ? '0' : '0.2cm'}`);
      if (shape && !l.h) st.push(`shape-outside:url(${l.data})`, 'shape-image-threshold:0.5', `shape-margin:${l.wrap === 'tight' ? '0.1cm' : '0'}`);
    }
    return `<span class="l-kop-pic l-wrap-${l.wrap}" data-logo="${side}" style="${st.join(';')}">${inner}</span>`;
  }
  // Kop surat. Logo "di depan/di belakang teks" tidak menggeser nama instansi sama sekali.
  function kop(k, word) {
    k = k || {};
    const rows = kopRows(k);
    const L = logoOf(k, 'left'), R = logoOf(k, 'right');
    if (!rows.some(r => String(r.text || '').trim()) && !L && !R) return '';
    const text = rowsHtml(rows, 'l-kop-l', true)
      + lines(k.alamat).concat(lines(k.kontak)).map(l => `<p class="l-kop-addr">${inline(l)}</p>`).join('');
    const logos = [[L, 'left'], [R, 'right']].filter(x => x[0]);
    if (word) {
      // Word tidak mengenal posisi bebas di HTML: logo di sel kiri/kanan, teks tetap di tengah
      const side = logos.length ? Math.max(...logos.map(x => x[0].w)) + 0.2 : 0;
      const cell = (l, s) => side ? `<td class="l-kop-logo" style="width:${cm(side)}">${l ? logoPic(l, s, true) : ''}</td>` : '';
      return `<table class="l-kop"><tr>${cell(L, 'left')}<td class="l-kop-text">${text}</td>${cell(R, 'right')}</tr></table><p class="l-kop-line">&nbsp;</p>`;
    }
    const of = (...ws) => logos.filter(x => ws.includes(x[0].wrap));
    const abs = of('front', 'behind').map(([l, s]) => logoPic(l, s)).join('');
    const tb = of('topBottom').map(([l, s]) => `<div class="l-kop-tb l-kop-tb-${s}">${logoPic(l, s)}</div>`).join('');
    const floats = of('square', 'tight', 'through').map(([l, s]) => logoPic(l, s)).join('');
    const cell = s => { const x = logos.find(([l, side]) => side === s && l.wrap === 'inline'); return x ? `<td class="l-kop-logo" style="width:${cm(x[0].w + 0.2)}">${logoPic(x[0], s)}</td>` : ''; };
    return `<div class="l-kop-wrap">${abs}<table class="l-kop"><tr>${cell('left')}<td class="l-kop-text">${tb}${floats}${text}<div class="l-kop-clear"></div></td>${cell('right')}</tr></table></div><p class="l-kop-line">&nbsp;</p>`;
  }
  // Lafaz Bismillah di bawah garis kop: teks kaligrafi (font Amiri) atau gambar unggahan admin
  function bismillah(k, word) {
    const b = (k && k.bismillah) || { show: true, size: 20 };
    if (b.show === false) return '';
    if (b.data && LOGO_OK.test(b.data)) return `<p class="l-bismillah"><img class="l-bism-img" src="${b.data}" alt="Bismillahirrahmanirrahim" style="width:${cm(Number(b.w) || 6)}"></p>`;
    return `<p class="l-bismillah" lang="ar" dir="rtl" style="font-size:${Math.min(60, Math.max(10, Number(b.size) || 20))}pt">&#xFDFD;</p>`;
  }

  const ph = (text, plain) => plain ? '…………' : `<span class="l-ph">${escapeHtml(text)}</span>`;

  // "Ditetapkan di / Pada Tanggal": titik dua sejajar, H dan M rata kanan di ujung margin
  function penetapan(doc, S, plain) {
    const N = S.numbering || {};
    const h = N.showHijri === false ? null : hijri(doc.tanggal, N.hijriOffset);
    const d = parseDate(doc.tanggal);
    const place = doc.tempat ? escapeHtml(doc.tempat) : ph('Tempat', plain);
    const rowsDate = !d ? `<tr><td class="l-pk">Pada Tanggal</td><td class="l-pc">:</td><td colspan="2">${ph('Tanggal', plain)}</td></tr>`
      : h ? `<tr><td class="l-pk">Pada Tanggal</td><td class="l-pc">:</td><td class="l-pd l-pu">${h.day} ${h.monthName}</td><td class="l-py l-pu">${h.year} H</td></tr>
          <tr><td></td><td></td><td class="l-pd">${d.getDate()} ${BULAN[d.getMonth()]}</td><td class="l-py">${d.getFullYear()} M</td></tr>`
      : `<tr><td class="l-pk">Pada Tanggal</td><td class="l-pc">:</td><td class="l-pd">${d.getDate()} ${BULAN[d.getMonth()]}</td><td class="l-py">${d.getFullYear()}</td></tr>`;
    return `<table class="l-penetapan"><tr><td class="l-pk">Ditetapkan di</td><td class="l-pc">:</td><td colspan="2">${place}</td></tr>${rowsDate}</table>`;
  }

  // Tata letak bawaan (admin bisa mengubahnya per jenis surat). Jarak dalam pt, posisi dalam cm.
  const SPACING_DEF = { bismKop: 6, judulBism: 6, nomorJudul: 6, tentangNomor: 8, garisTentang: 6, isiGaris: 6, isiNomor: 18 };
  const SIGN_DEF = { rightStart: 9.8, leftIndent: 0, gap: 2.2 };
  // surat bersalam: lebar kolom "Nomor/Lamp/Perihal" (cm) dan kolom titik dua; isi surat mulai sejajar titik dua
  const SALAM_K = 1.8, SALAM_C = 0.4;
  // Lebar teks (cm) dengan huruf surat, diukur lewat canvas
  let measureCtx = null;
  function textCm(txt, font, sizePt, bold) {
    if (typeof document === 'undefined') return 0;
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = `${bold ? 'bold ' : ''}${sizePt}pt ${FONT_STACK[font] || `"${font}", serif`}`;
    return measureCtx.measureText(txt).width / 37.795;
  }
  // Singkatan nama daerah untuk baris tanggal yang sempit
  const PLACE_ABBR = [[/^kabupaten\s+/i, 'Kab. '], [/^kota administrasi\s+/i, 'Kota Adm. '], [/^provinsi\s+/i, 'Prov. '],
    [/^kecamatan\s+/i, 'Kec. '], [/^kelurahan\s+/i, 'Kel. '], [/^daerah istimewa\s+/i, 'D.I. ']];
  const abbrPlace = p => PLACE_ABBR.reduce((t, [re, to]) => t.replace(re, to), String(p || ''));
  // Blok kanan surat bersalam (Kepada Yth., tanggal, pihak berwenang, penanda tangan kanan) selalu dimulai tepat di
  // posisi yang diatur admin. Nama kota selalu sebaris dengan tanggal Hijriah; skemanya menyesuaikan panjang teks:
  //   1. nama kota lengkap, bila muat;  2. nama kota disingkat (Kabupaten -> Kab.), bila muat;
  //   3. bila tetap tidak muat, hanya baris tanggal yang mulai lebih kiri secukupnya (berakhir di margin kanan).
  function salamFit(doc, S, tpl) {
    const L = layoutOf(tpl, 'signLayout', SIGN_DEF);
    const rs = Math.max(3, Math.min(14, L.rightStart));
    const full = doc.tempat || '';
    const f = typeof Store !== 'undefined' && Store.formatOf ? Store.formatOf(doc) : null;
    const d = parseDate(doc.tanggal);
    if (!f || !d) return { rs, place: full, mode: 'inline', start: rs };
    const kel = (doc.style || {}).kel || {};
    const font = BODY_FONT, size = Number(kel.size) >= 6 ? Number(kel.size) : f.size;
    const N = S.numbering || {}, h = N.showHijri === false ? null : hijri(doc.tanggal, N.hijriOffset);
    const w = t => textCm(t, font, size);
    const pt = v => v * 0.03528;
    const dates = h ? Math.max(w(`${h.day} ${h.monthName}`) + w(`${h.year} H`), w(`${d.getDate()} ${BULAN[d.getMonth()]}`) + w(`${d.getFullYear()} M`)) + pt(9)
      : w(tanggal(doc.tanggal));
    const content = paperOf(f).w - f.left - f.right;
    const need = place => (place ? w(place + ',') + pt(4) : 0) + dates + 0.1;
    const short = abbrPlace(full);
    if (need(full) <= content - rs) return { rs, place: full, mode: 'inline', start: rs };
    if (short !== full && need(short) <= content - rs) return { rs, place: short, mode: 'abbr', start: rs };
    const start = Math.max(0, Math.floor((content - need(short)) * 10) / 10);
    return { rs, place: short, mode: 'shift', start };
  }
  const MARK_DEF = { sig1: { x: 0.3, y: 0, w: 4 }, sig2: { x: 0.3, y: 0, w: 4 }, stamp: { x: -1.6, y: 0, w: 3.4 } };
  const numOr = (v, d) => (v === '' || v == null || !Number.isFinite(Number(v))) ? d : Number(v);
  const layoutOf = (tpl, key, def) => Object.fromEntries(Object.entries(def).map(([k, d]) => [k, numOr(((tpl || {})[key] || {})[k], d)]));
  const tplOf = (doc, S) => (S.templates || []).find(t => t.key === doc.type) || {};
  // posisi tanda tangan/stempel surat ini (cm, relatif ke ruang tanda tangan)
  function markOf(doc, k) {
    const m = ((doc.marks || {})[k]) || {};
    const d = MARK_DEF[k];
    return { on: !!m.on, x: numOr(m.x, d.x), y: numOr(m.y, d.y), w: Math.max(0.5, numOr(m.w, d.w)) };
  }
  function markImg(doc, k) {
    const m = markOf(doc, k);
    const src = k === 'stamp' ? doc.stampImg : ((k === 'sig1' ? doc.ttd : doc.ttd2) || {}).img;
    if (!m.on || !src || !LOGO_OK.test(src)) return '';
    return `<img class="l-mark l-mark-${k === 'stamp' ? 'stamp' : 'sig'}" data-mark="${k}" src="${src}" alt="${k === 'stamp' ? 'Stempel' : 'Tanda tangan'}" style="left:${cm(m.x)};top:${cm(m.y)};width:${cm(m.w)}">`;
  }

  // Tanda tangan. Kolom kanan dimulai pada posisi yang sama dengan "Ditetapkan di", sehingga huruf depan
  // pihak berwenang dan penanda tangan kanan sejajar dengannya; penanda tangan kiri menjorok dari margin kiri.
  // Lebar kolom kiri mengalah bila tanggal panjang, supaya H dan M tetap di ujung margin kanan.
  function closing(doc, S, plain, tpl) {
    const L = layoutOf(tpl, 'signLayout', SIGN_DEF);
    const pos = doc.jabatanPos === 'bawah' ? 'bawah' : 'atas';
    const two = Number(doc.signCount) === 2;
    const naskah = doc.layout === 'naskah';
    const jab = (t, comma) => t.jabatan ? lines(t.jabatan).map(inline).join('<br>') + (comma ? ',' : '') : ph('Jabatan', plain);
    const name = t => `<b><u>${t.nama ? escapeHtml(t.nama) : ph('Nama Lengkap', plain)}</u></b>`;
    const auth = rowsHtml(doc.authority, 'l-auth');
    const salam = !naskah && !!doc.salam;
    // tempat dan tanggal gaya Surat Undangan (kota, tanggal Hijriah di atas Masehi) di atas pihak berwenang:
    // surat bersalam, atau naskah (Surat Tugas, Keterangan, Mandat) yang diatur admin begitu
    const kota = salam || (naskah && doc.tanggalGaya === 'kota');
    const date = tanggal(doc.tanggal);
    // tanggal Hijriah (bergaris bawah) di atas Masehi; H dan M rata ke margin kanan, seperti "Pada Tanggal" SK
    const N = S.numbering || {}, d = parseDate(doc.tanggal);
    const h = d && N.showHijri !== false ? hijri(doc.tanggal, N.hijriOffset) : null;
    const pl = doc.tempat ? escapeHtml(doc.tempat) + ',' : '';
    const fit = kota ? salamFit(doc, S, tpl) : null;
    const spl = fit && fit.place ? escapeHtml(fit.place) + ',' : pl;
    const sDate = !kota ? '' : h
      ? `<table class="l-penetapan l-sdate-t"><tr><td class="l-pk">${spl}</td><td class="l-pd l-pu">${h.day} ${h.monthName}</td><td class="l-py l-pu">${h.year} H</td></tr>
          <tr><td></td><td class="l-pd">${d.getDate()} ${BULAN[d.getMonth()]}</td><td class="l-py">${d.getFullYear()} M</td></tr></table>`
      : `<p class="l-sdate">${spl}${spl && date ? ' ' : ''}${date ? escapeHtml(date) : ph('Tanggal', plain)}</p>`;
    const pen = naskah && !kota ? penetapan(doc, S, plain) : sDate;
    const signers = two ? [doc.ttd || {}, doc.ttd2 || {}] : [doc.ttd || {}];
    // stempel menempel pada penanda tangan kanan (pimpinan)
    const gap = i => `<div class="l-sign-gap" style="height:${cm(L.gap)}">${markImg(doc, i ? 'sig2' : 'sig1')}${i === signers.length - 1 ? markImg(doc, 'stamp') : ''}</div>`;
    const rowsOf = cellsFor => {
      const r = [];
      if (pos === 'atas') r.push(cellsFor(t => jab(t, true)));
      r.push(cellsFor((t, i) => gap(i)));
      r.push(cellsFor(name));
      if (pos === 'bawah') r.push(cellsFor(t => jab(t, false)));
      return r;
    };
    // satu penanda tangan pada surat dinas: blok kanan, rata tengah seperti biasa
    const center = !two && !naskah && !salam;
    const rs = kota ? fit.rs : L.rightStart;
    const li = L.leftIndent + (salam ? SALAM_K : 0);
    const ind = c => li ? `<div style="padding-left:${cm(li)}">${c}</div>` : c;
    const rows = [];
    // baris tanggal surat bersalam yang tidak muat: mulai lebih kiri secukupnya, berakhir di margin kanan
    if (pen && fit && fit.mode === 'shift') rows.push([null, `<div class="l-sdate-shift" style="margin-left:${cm(fit.start)}">${pen}</div>`]);
    else if (pen) rows.push(['', pen]);
    if (auth) rows.push(['', `<div class="l-auth-wrap">${auth}</div>`]);
    rowsOf(f => two ? [ind(f(signers[0], 0)), f(signers[1], 1)] : ['', f(signers[0], 0)]).forEach(c => rows.push(c));
    return `<table class="l-close${center ? ' l-close-center' : ''}${kota ? ' l-close-salam' : ''}"${kota ? ` data-rs="${rs}" data-fit="${fit.mode}" data-start="${fit.start}" data-place="${escapeHtml(fit.place)}"` : ''}><colgroup><col style="width:${cm(rs)}"><col></colgroup>${rows.map(([a, b]) => a === null
      ? `<tr><td class="l-cr l-cspan" colspan="2">${b}</td></tr>` : `<tr><td class="l-cl">${a}</td><td class="l-cr">${b}</td></tr>`).join('')}</table>`;
  }

  // Halaman lampiran: kepala satu baris (Lampiran : judul, nomor, tentang) rata kiri-kanan, lalu isi lampiran
  function lampHeadText(doc, plain, no) {
    const judul = doc.layout === 'naskah' ? lines(doc.judul || doc.typeLabel).join(' ') : (doc.typeLabel || 'Surat');
    const per = doc.perihal ? inline(titleCase(lines(doc.perihal).join(' '))) : ph(doc.useTentang ? 'Tentang' : 'Perihal', plain);
    const val = { judul: escapeHtml(titleCase(judul)), nomor: no, tentang: per, perihal: per, tanggal: escapeHtml(tanggal(doc.tanggal)) || ph('Tanggal', plain), jenis: escapeHtml(titleCase(doc.typeLabel || 'Surat')) };
    const keys = Object.keys(val);
    let t = lampHeadPattern(doc);
    keys.forEach((k, i) => { t = t.split(`{${k}}`).join(`\u0003${i}\u0003`); });
    return inline(t).replace(/\u0003(\d+)\u0003/g, (m, i) => val[keys[i]]);
  }
  // Kapital Tiap Kata untuk kepala lampiran: "SURAT KEPUTUSAN PENGURUS" -> "Surat Keputusan Pengurus".
  // Singkatan tetap huruf besar: angka Romawi (II), isi kurung (MOT), (LK II), dan kata 2-3 huruf yang bukan kata umum (HMI).
  const KATA_UMUM = new Set(('DAN DI KE YA ITU INI TIM ADA SAH BAB NO DUA IBU KAB KEC KEL JL GG AIR API JAM LAB ' +
    'BIS BUS GAS OF THE AND FOR TO IN ON AT BY AN A').split(' '));
  function titleCase(text) {
    const src = String(text || ''), mixed = /[a-z]/.test(src.replace(/\*\*|__/g, ''));
    let depth = 0;
    return src.replace(/[()]|[A-Za-zÀ-ÖØ-öø-ÿ']+/g, w => {
      if (w === '(') { depth++; return w; }
      if (w === ')') { depth = Math.max(0, depth - 1); return w; }
      const up = w === w.toUpperCase();
      if (up && (/^[IVX]+$/.test(w) || depth > 0)) return w;
      if (mixed) return w.charAt(0).toUpperCase() + w.slice(1);
      if (w.length <= 3 && !KATA_UMUM.has(w)) return w;
      return w.charAt(0) + w.slice(1).toLowerCase();
    });
  }
  function lampiranPage(doc, S, plain, tpl, ka, is, no, kopHtml) {
    const left = numOr(doc.lampiranKiri, 0);
    const bold = doc.lampiranTebal !== false ? 'font-weight:bold;' : '';
    const kst = (ka.match(/style="([^"]*)"/) || [])[1] || '';
    const head = `<table class="l-lamp-head" style="${kst}${kst ? ';' : ''}${bold}margin-left:${cm(left)};width:calc(100% - ${cm(left)})"><tr><td class="l-lk">Lampiran</td><td class="l-lc">:</td><td class="l-lv">${lampHeadText(doc, plain, no)}</td></tr></table>`;
    const filled = lampSlots(doc.lampiranIsi, doc.lampiranFill || [], !plain).text;
    let body = String(doc.lampiranIsi || '').trim() ? renderBody(filled, doc.images || {}) : `<p class="f-p">${ph('Isi lampiran belum diisi: Admin → Jenis Surat → Lampiran', plain)}</p>`;
    body = body.replace(/\u0001(\d+)(f?)\u0002([^\u0004]*)\u0004/g, (m, i, f, t) => `<span class="l-slot${f ? ' l-slot-ok' : ''}" data-slot="${i}">${t}</span>`);
    // halaman lampiran juga memakai kop (tanpa Bismillah); di pratinjau tampil sebagai salinan
    const ghost = kopHtml ? `<div class="l-kop-block l-kop-ghost" aria-hidden="true">${kopHtml.replace('<p class="l-kop-line">', '<p class="l-kop-line" style="margin-bottom:0">').replace(/ data-logo="(left|right)"/g, '')}</div>` : '';
    return `<section class="f-page f-letter f-lamp" data-src="lampiran">${ghost}${head}<div class="l-body${doc.rincianRata ? ' l-body-rata' : ''}" data-src="lampiran"${is ? ` style="${is}"` : ''}>${body}</div></section>`;
  }

  // ---------- Isian lampiran: bagian "..." pada lampiran baku diisi penulis di workspace ----------
  const SLOT = /\.{3,}|…+/g;
  // Menelusuri setiap "..." pada lampiran baku: label (untuk formulir isian) dan teks setelah diisi.
  function lampSlots(isi, fills = [], mark = false) {
    const labels = [], out = [];
    let n = 0, header = null, rowNo = 0, inTable = false;
    String(isi || '').replace(/\r/g, '').split('\n').forEach(raw => {
      const t = raw.trim();
      if (/^\[(tabel|gambar)/i.test(t)) { header = null; rowNo = 0; inTable = /^\[tabel/i.test(t); out.push(raw); return; }
      const row = isRow(raw);
      if (!row) { inTable = false; header = null; rowNo = 0; }
      let cells = null;
      if (row) { cells = rowCells(raw); if (cells.every(c => /^:?-{2,}:?$/.test(c))) { out.push(raw); return; } if (!header) { header = cells; } else rowNo++; }
      const dm = !row && detailMatch(t);
      let col = 0, pos = 0;
      const line = raw.replace(SLOT, (m0, off) => {
        const i = n++;
        let label;
        if (row) {
          const before = raw.slice(0, off);
          col = (before.match(/\|/g) || []).length - 1;
          const head = header && header !== cells ? header[col] : '';
          const first = cells[0] && !/\.{3,}|…/.test(cells[0]) ? cells[0] : String(rowNo || 1);
          label = header === cells ? `Judul kolom ${col + 1}` : `${head || 'Kolom ' + (col + 1)} · baris ${first}`;
        } else if (dm) label = dm[1].trim();
        else label = (raw.slice(Math.max(0, off - 40), off).trim() + ' [....] ' + raw.slice(off + m0.length, off + m0.length + 25).trim()).trim();
        labels.push(label.replace(/\*\*|__|\[\/?gaya[^\]]*\]|\[(kiri|tengah|rata|kanan)\]\s*/gi, ''));
        pos = off;
        const v = String(fills[i] == null ? '' : fills[i]).replace(/[\r\n]+/g, ' ').trim();
        const val = v ? (row ? v.replace(/\|/g, '/') : v) : m0;
        return mark ? `\u0001${i}${v ? 'f' : ''}\u0002${val}\u0004` : val;
      });
      out.push(line);
    });
    return { labels, text: out.join('\n') };
  }
  // Kepala halaman lampiran, satu baris: "Lampiran : {judul} Nomor: {nomor} Tentang {tentang}"
  function lampHeadPattern(doc) {
    const tail = doc.useTentang ? 'Tentang {tentang}' : 'Perihal {perihal}';
    const p = String(doc.lampiranJudul || '').trim();
    if (!p) return `{judul} Nomor: {nomor} ${tail}`;
    return p.includes('{') ? p : `${p} Nomor: {nomor} ${tail}`;
  }

  // isi baris "Lampiran": satu baris satu isian, gaya per baris dari admin (seperti TENTANG)
  function lampVal(doc, tpl) {
    const ls = lines(doc.lampiran);
    if (!ls.length || (ls.length === 1 && ls[0] === '-')) return '-';
    const st = (tpl && tpl.lampiranStyle) || [];
    return ls.map((l, i) => st.length ? `<span style="${rowStyle(st[Math.min(i, st.length - 1)])}">${inline(l)}</span>` : inline(l)).join('<br>');
  }
  // gaya kelengkapan surat (ka = ' style="..."') ditambah jorok kiri (cm)
  const sty2 = (ka, left) => ` style="${[(ka.match(/style="([^"]*)"/) || [])[1], `margin-left:${cm(left)}`].filter(Boolean).join(';')}"`;

  // Lebar kolom label rincian (cm) yang sama untuk semua blok rincian dalam isi surat, supaya titik dua sejajar
  function detailKeyW(body, doc) {
    if (typeof Store === 'undefined' || !Store.formatOf || typeof document === 'undefined') return 0;
    const f = Store.formatOf(doc), isi = (doc.style || {}).isi || {};
    const font = BODY_FONT, size = Number(isi.size) >= 6 ? Number(isi.size) : f.size;
    let w = 0;
    String(body || '').split('\n').forEach(l => {
      const m = detailMatch(l.trim());
      if (!m || m[1].trim().split(/\s+/).length > 4 || KONS.test(m[1]) || MARKER.test(m[2] || '')) return;
      const k = m[1].trim().replace(/\*\*|__|\[\/?gaya[^\]]*\]/g, '');
      w = Math.max(w, textCm(k, font, size, /\*\*/.test(m[1])));
    });
    // + padding kanan sel (6 pt): min-width memakai border-box
    return w ? Math.round((w + 0.212 + 0.03) * 100) / 100 : 0;
  }

  // Surat lengkap. settings: pengaturan admin (kop). plain: tanpa penanda isian kosong (untuk Word)
  function render(doc, { settings = null, plain = false, word = false } = {}) {
    const S = settings || (typeof Store !== 'undefined' ? Store.getSettings() : {});
    const parts = [];
    const tpl = tplOf(doc, S);
    const naskah = doc.layout === 'naskah';
    const SP = layoutOf(tpl, 'spacing', SPACING_DEF);
    const pt = v => `${Math.round(v * 100) / 100}pt`;
    const kopHtml = doc.showKop !== false ? kop(S.kop, word) : '';
    const bism = bismillah(S.kop, word);
    // kop dibungkus satu blok: saat dicetak blok ini diulang di setiap halaman (tanpa Bismillah)
    const block = h => h ? `<div class="l-kop-block">${h}</div>` : '';
    if (naskah) {
      // naskah berjudul: jarak antarbagian persis sesuai pengaturan admin (pt)
      parts.push(block(kopHtml.replace('<p class="l-kop-line">', '<p class="l-kop-line" style="margin-bottom:0">')));
      parts.push(bism.replace('<p class="l-bismillah"', `<p class="l-bismillah" style="margin:${kopHtml ? pt(SP.bismKop) : 0} 0 0"`));
    } else { parts.push(block(kopHtml)); parts.push(bism); }
    const no = doc.nomor ? escapeHtml(doc.nomor) : ph('(nomor belum diambil)', plain);
    const ks = scopeStyle((doc.style || {}).kel, false), ka = ks ? ` style="${ks}"` : '';
    const is = scopeStyle((doc.style || {}).isi, true);
    const place = escapeHtml(doc.tempat || '');
    const date = tanggal(doc.tanggal);

    if (naskah) {
      // gaya per baris (huruf, ukuran, warna) dari admin: Jenis Surat
      const styled = (ls, st) => ls.map((l, i) => {
        const r = (st || [])[Math.min(i, (st || []).length - 1)];
        return `<p${r ? ` style="${rowStyle(r)}"` : ''}>${escapeHtml(l.toUpperCase())}</p>`;
      }).join('');
      const judul = lines(doc.judul || doc.typeLabel || 'SURAT');
      const sty = (base, m) => ` style="${[base, m].filter(Boolean).join(';')}"`;
      const titleTop = bism ? SP.judulBism : kopHtml ? SP.bismKop : 0;
      parts.push(`<div class="l-title${doc.useTentang ? ' l-title-sk' : ''}"${sty(ks, `margin-top:${pt(titleTop)}`)}>${styled(judul, tpl.judulStyle)}</div>`);
      parts.push(`<p class="l-no"${sty(ks, `margin:${pt(SP.nomorJudul)} 0 ${doc.useTentang ? 0 : pt(SP.isiNomor)}`)}>Nomor: ${no}</p>`);
      if (doc.useTentang) {
        parts.push(`<p class="l-tentang-k"${sty(ks, `margin-top:${pt(SP.tentangNomor)}`)}>TENTANG</p><div class="l-tentang"${ka}>${styled(lines(doc.perihal), tpl.tentangStyle) || ph('POKOK KEPUTUSAN', plain)}</div>`);
        parts.push(`<div class="l-sep" style="margin:${pt(SP.garisTentang)} 0 ${pt(SP.isiGaris)}"></div>`);
      }
    } else if (doc.salam) {
      // Nomor/Lamp/Perihal rata margin kiri dengan titik dua sejajar; "Kepada Yth." di kanan, sebaris dengan Perihal,
      // huruf depannya pada posisi blok kanan (sama dengan tanggal dan pihak berwenang di bawah)
      const vw = Math.max(2, salamFit(doc, S, tpl).rs - SALAM_K - SALAM_C);
      const row = (k, v, right = '') => `<tr><td class="l-mk">${k}</td><td class="l-mc">:</td><td class="l-mv">${v}</td><td class="l-mto">${right}</td></tr>`;
      const to = lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean);
      // nama/jabatan tujuan tebal, "di" biasa, "Tempat" tebal bergaris bawah
      const toHtml = to.map(l => /^tempat\.?$/i.test(l) ? `<span class="l-to-place"><b><u>${inline(l)}</u></b></span>` : /^di$/i.test(l) ? inline(l) : `<b>${inline(l)}</b>`).join('<br>');
      const fl = typeof Store !== 'undefined' && Store.formatOf ? Number(Store.formatOf(doc).line) || 1.15 : 1.15;
      const kl = Number(((doc.style || {}).kel || {}).line) || fl;
      const gapLines = numOr(doc.salamGap, 1);
      const mst = [(ka.match(/style="([^"]*)"/) || [])[1], `margin-bottom:${Math.round(gapLines * kl * 1000) / 1000}em`].filter(Boolean).join(';');
      parts.push(`<table class="l-meta l-meta-salam" style="${mst}"><colgroup><col style="width:${cm(SALAM_K)}"><col style="width:${cm(SALAM_C)}"><col style="width:${cm(vw)}"><col></colgroup>
        ${row('Nomor', no)}
        ${row('Lamp', lampVal(doc, tpl))}
        ${row('Perihal', `<b>${doc.perihal ? inline(doc.perihal) : ph('Perihal surat', plain)}</b>`, `<p>Kepada Yth.<br>${to.length ? toHtml : ph('Nama/jabatan penerima', plain)}</p>`)}
      </table>`);
      const sb = lines(doc.salamBuka);
      if (sb.length) parts.push(`<div class="l-salam l-salam-buka"${sty2(ka, SALAM_K)}>${sb.map(l => `<p>${inline(l)}</p>`).join('')}</div>`);
    } else {
      const row = (k, v, right = '') => `<tr><td class="l-mk">${k}</td><td class="l-mc">:</td><td class="l-mv">${v}</td><td class="l-md">${right}</td></tr>`;
      parts.push(`<table class="l-meta"${ka}>
        ${row('Nomor', no, `${place}${place && date ? ', ' : ''}${escapeHtml(date)}`)}
        ${doc.sifat && doc.sifat !== '-' ? row('Sifat', escapeHtml(doc.sifat)) : ''}
        ${row('Lampiran', lampVal(doc, tpl))}
        ${row('Perihal', `<b>${doc.perihal ? inline(doc.perihal) : ph('Perihal surat', plain)}</b>`)}
      </table>`);
      const to = lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean);
      const toHtml = to.map(l => /^tempat\.?$/i.test(l) ? `<span class="l-to-place">${inline(l)}</span>` : inline(l)).join('<br>');
      parts.push(`<div class="l-to"${ka}><p>Kepada Yth.<br>${to.length ? toHtml : ph('Nama/jabatan penerima', plain)}</p></div>`);
    }

    const salam = !naskah && !!doc.salam;
    const bs = [is, salam ? `margin-left:${cm(SALAM_K)}` : ''].filter(Boolean).join(';');
    const rata = salam || !!doc.rincianRata;
    parts.push(`<div class="l-body${salam ? ' l-body-salam' : ''}${rata ? ' l-body-rata' : ''}" data-src="body"${bs ? ` style="${bs}"` : ''}>${renderBody(doc.body, doc.images || {}, { dkW: detailKeyW(doc.body, doc) })}</div>`);
    if (salam) {
      const st = lines(doc.salamTutup);
      if (st.length) parts.push(`<div class="l-salam l-salam-tutup"${sty2(ka, SALAM_K)}>${st.map(l => `<p>${inline(l)}</p>`).join('')}</div>`);
    }
    parts.push(closing(doc, S, plain, tpl).replace('<table class="l-close', `<table${ka} class="l-close`));
    const cc = lines(doc.tembusan);
    if (cc.length) parts.push(`<div class="l-cc"${salam ? sty2(ka, SALAM_K) : ka}><p>Tembusan:</p><ol>${cc.map(c => `<li>${inline(c.replace(/^\d+[.)]\s*/, ''))}</li>`).join('')}</ol></div>`);
    const lamp = doc.lampiranOn ? lampiranPage(doc, S, plain, tpl, ka, is, no, kopHtml) : '';
    return `<section class="f-page f-letter">${parts.join('\n')}</section>${lamp}`;
  }

  // Versi teks polos (untuk ekspor .txt)
  function plainText(doc, settings) {
    const S = settings || Store.getSettings();
    const out = [];
    if (doc.showKop !== false && S.kop) out.push(...kopRows(S.kop).map(r => r.text).filter(Boolean), ...lines(S.kop.alamat), ...lines(S.kop.kontak), '='.repeat(60), '');
    const head = `${doc.tempat || ''}${doc.tempat ? ', ' : ''}${tanggal(doc.tanggal)}`;
    if (doc.layout === 'naskah') {
      out.push(...lines(doc.judul).map(l => l.toUpperCase()), `Nomor: ${doc.nomor || '....'}`);
      if (doc.useTentang) out.push('TENTANG', ...lines(doc.perihal).map(l => l.toUpperCase()), '-'.repeat(60));
      out.push('');
    } else if (doc.salam) {
      const lp = lines(doc.lampiran);
      out.push(`Nomor   : ${doc.nomor || '....'}`, `Lamp    : ${lp[0] || '-'}`, ...lp.slice(1).map(l => `          ${l}`), `Perihal : ${doc.perihal || ''}`, '', 'Kepada Yth.',
        ...lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean), '', ...lines(doc.salamBuka), '');
    } else {
      out.push(head, '', `Nomor    : ${doc.nomor || '....'}`);
      if (doc.sifat && doc.sifat !== '-') out.push(`Sifat    : ${doc.sifat}`);
      out.push(`Lampiran : ${doc.lampiran || '-'}`, `Perihal  : ${doc.perihal || ''}`, '', 'Kepada Yth.',
        ...lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean), '');
    }
    out.push(String(doc.body || '').replace(/\[(kiri|tengah|rata|kanan)\]\s*/gi, '').replace(/\[gambar[^\]]*\]/gi, '[gambar]').replace(/\[tabel[^\]]*\]/gi, '').replace(/\[gaya [^\]]*\]|\[\/gaya\]/gi, ''), '');
    if (doc.layout !== 'naskah' && doc.salam || doc.layout === 'naskah' && doc.tanggalGaya === 'kota') {
      const N = S.numbering || {};
      out.push(...(doc.layout !== 'naskah' ? lines(doc.salamTutup) : []), '', `${doc.tempat ? doc.tempat + ', ' : ''}${N.showHijri === false ? '' : tanggalH(doc.tanggal, N.hijriOffset) + ' / '}${tanggal(doc.tanggal)}${N.showHijri === false ? '' : ' M'}`, '');
    }
    if (doc.layout === 'naskah' && doc.tanggalGaya !== 'kota') {
      const N = S.numbering || {};
      out.push(`Ditetapkan di : ${doc.tempat || ''}`, `Pada Tanggal  : ${N.showHijri === false ? '' : tanggalH(doc.tanggal, N.hijriOffset) + ' / '}${tanggal(doc.tanggal)} M`, '');
    }
    out.push(...(doc.authority || []).map(r => r.text).filter(Boolean));
    const signers = Number(doc.signCount) === 2 ? [doc.ttd || {}, doc.ttd2 || {}] : [doc.ttd || {}];
    signers.forEach(t => {
      if (doc.jabatanPos !== 'bawah') out.push(`${t.jabatan || ''},`);
      out.push('', '', t.nama || '');
      if (doc.jabatanPos === 'bawah') out.push(t.jabatan || '');
      out.push('');
    });
    const cc = lines(doc.tembusan);
    if (cc.length) out.push('Tembusan:', ...cc.map((c, i) => `${i + 1}. ${c.replace(/^\d+[.)]\s*/, '')}`));
    if (doc.lampiranOn) {
      const tmp = document.createElement('div'); tmp.innerHTML = lampHeadText(doc, true, escapeHtml(doc.nomor || '....'));
      out.push('', '-'.repeat(60), `Lampiran : ${tmp.textContent}`, '', lampSlots(doc.lampiranIsi, doc.lampiranFill || []).text.replace(/\[gaya [^\]]*\]|\[\/gaya\]/gi, ''));
    }
    return out.join('\n');
  }

  const FONT_STACK = {
    'Times New Roman': '"Times New Roman", Times, serif',
    'Arial': 'Arial, Helvetica, sans-serif',
    'Calibri': 'Calibri, Carlito, "Segoe UI", sans-serif',
    'Cambria': 'Cambria, Caladea, Georgia, serif',
    'Bookman Old Style': '"Bookman Old Style", "URW Bookman", Bookman, serif',
    'Tahoma': 'Tahoma, Verdana, sans-serif',
    'Georgia': 'Georgia, serif',
    'Verdana': 'Verdana, sans-serif',
    'Arial Black': '"Arial Black", Arial, sans-serif',
    'Century Gothic': '"Century Gothic", "URW Gothic", sans-serif',
    'Monotype Corsiva': '"Monotype Corsiva", "URW Chancery L", cursive',
    'Old English Text MT': '"Old English Text MT", "UnifrakturMaguntia", serif',
  };

  // huruf baku seluruh surat (kecuali kop surat, yang hurufnya diatur per baris oleh admin)
  const BODY_FONT = 'Tahoma';
  const PAPER_DEF = { A4: { w: 21, h: 29.7 }, F4: { w: 21, h: 33 }, Legal: { w: 22, h: 36 } };
  const paperOf = f => (typeof Store !== 'undefined' && Store.PAPERS && Store.PAPERS[f.paper]) || PAPER_DEF[f.paper] || PAPER_DEF.A4;
  function cssVars(f) {
    const pp = paperOf(f);
    return {
      '--f-pw': pp.w + 'cm', '--f-ph': pp.h + 'cm',
      '--f-font': FONT_STACK[BODY_FONT],
      '--f-size': f.size + 'pt', '--f-line': f.line, '--f-chsize': f.chapterSize + 'pt',
      '--f-mt': f.top + 'cm', '--f-mr': f.right + 'cm', '--f-mb': f.bottom + 'cm', '--f-ml': f.left + 'cm',
      '--f-indent': f.indent + 'cm', '--f-gap': f.gap + 'pt', '--f-align': f.align,
    };
  }
  // Cetak/PDF: kertas penuh tanpa margin printer; margin surat menjadi padding halaman (diulang di tiap halaman),
  // sehingga tidak ada bagian yang terpotong oleh margin printer
  function printCss(f) {
    const pp = paperOf(f);
    return `@media print { @page { size: ${pp.w}cm ${pp.h}cm; margin: 0; } }`;
  }

  // CSS untuk berkas Word
  function wordCss(f) {
    const font = FONT_STACK[BODY_FONT];
    const lh = Math.round(f.line * 100) + '%';
    return `
      @page Section1 { size: 21cm 29.7cm; margin: ${f.top}cm ${f.right}cm ${f.bottom}cm ${f.left}cm; }
      div.Section1 { page: Section1; }
      body, p, li, td, th { font-family: ${font}; font-size: ${f.size}pt; line-height: ${lh}; }
      p { margin: 0; }
      .f-p { text-align: ${f.align}; text-indent: ${f.indent}cm; margin: 0 0 ${f.gap}pt; }
      .f-h2 { font-weight: bold; margin: 6pt 0 ${f.gap}pt; }
      .f-list { margin-top: 0; margin-bottom: ${f.gap}pt; }
      .f-detail { border-collapse: collapse; margin: 0 0 ${f.gap}pt 1cm; }
      .f-detail td { padding: 0 4pt 0 0; vertical-align: top; }
      .f-dc { width: 10pt; }
      .f-caption { text-align: center; }
      .f-figure { text-align: center; } .f-img { max-width: 14cm; }
      .f-figbox { border: 1px dashed #999; height: 4cm; text-align: center; color: #888; }
      .f-table { border-collapse: collapse; width: 100%; }
      .f-table td, .f-table th { border: 1px solid #000; padding: 2pt 5pt; font-size: ${Math.max(8, f.size - 1)}pt; }
      .f-center { text-align: center; text-indent: 0; } .f-left { text-align: left; } .f-right { text-align: right; text-indent: 0; } .f-justify { text-align: justify; }
      .f-quote { margin: 6pt 1cm; line-height: 100%; text-align: justify; }
      .l-kop { width: 100%; border-collapse: collapse; }
      .l-kop td { vertical-align: middle; text-align: center; }
      .l-kop-img { height: auto; }
      .l-kop-l { font-weight: bold; text-align: center; line-height: 115%; }
      .l-kop-addr { font-size: ${Math.max(8, f.size - 2)}pt; line-height: 115%; }
      .l-kop-line { border-bottom: 3pt double #000; font-size: 2pt; line-height: 2pt; margin: 2pt 0 12pt; }
      .l-meta { border-collapse: collapse; width: 100%; margin-bottom: 12pt; }
      .l-meta td { vertical-align: top; padding: 0; }
      .l-mk { width: 2.3cm; } .l-mc { width: 10pt; } .l-md { text-align: right; width: 6cm; }
      .l-to { margin: 0 0 12pt; } .l-to-place { padding-left: 1cm; }
      .l-title p { text-decoration: underline; font-size: ${f.chapterSize}pt; }
      .l-no { text-align: center; margin: 0 0 18pt; }
      .l-close { width: 100%; border-collapse: collapse; margin-top: 18pt; }
      .l-close td { vertical-align: top; text-align: left; padding: 0; } .l-cl { width: 55%; }
      .l-close-center td.l-cr { text-align: center; }
      .l-sign-gap { height: 60pt; }
      .l-bismillah { text-align: center; font-family: "Traditional Arabic", "Arabic Typesetting", Arial; margin: 0 0 8pt; }
      .f-kons { margin-left: 0; width: 100%; } .f-kons .f-items { width: 100%; }
      .l-cc { margin-top: 18pt; } .l-cc ol { margin-top: 0; }
      .f-items { border-collapse: collapse; } .f-items td { vertical-align: top; padding: 0 3pt 0 0; } .f-im { width: 16pt; }
      .l-title p { text-align: center; font-weight: bold; } .l-title-sk p { text-decoration: none; }
      .l-tentang-k, .l-tentang p { text-align: center; font-weight: bold; }
      .l-sep { border-bottom: 1.5pt solid #000; font-size: 2pt; line-height: 2pt; margin: 6pt 0 12pt; }
      .l-penetapan { width: 100%; border-collapse: collapse; margin-bottom: 8pt; }
      .l-penetapan td { padding: 0; vertical-align: top; } .l-pk { width: 3cm; } .l-pc { width: 10pt; }
      .l-py { text-align: right; } .l-pu { border-bottom: 1px solid #000; }
      .l-auth { text-align: left; } .l-close-center .l-auth { text-align: center; } .l-auth-wrap { margin-bottom: 4pt; }`;
  }

  // ---- Helper form format (dipakai workspace dan admin) ----
  const NUM_FIELDS = ['size', 'chapterSize', 'line', 'indent', 'gap', 'top', 'right', 'bottom', 'left'];
  function fillForm(form, f) {
    Store.FORMAT_FIELDS.forEach(k => { if (form.elements[k]) form.elements[k].value = f[k]; });
  }
  function readForm(form, base) {
    const f = { ...base };
    Store.FORMAT_FIELDS.forEach(k => {
      const el = form.elements[k]; if (!el) return;
      if (NUM_FIELDS.includes(k)) { const n = parseFloat(String(el.value).replace(',', '.')); if (!isNaN(n)) f[k] = n; }
      else f[k] = el.value;
    });
    return f;
  }
  const num = v => String(v).replace('.', ',');
  function describe(f) {
    return `${f.paper && f.paper !== 'A4' ? f.paper + ' · ' : ''}${BODY_FONT} ${num(f.size)} pt · spasi ${num(f.line)} · margin ${num(f.top)}-${num(f.right)}-${num(f.bottom)}-${num(f.left)} cm`;
  }
  function sample(el, f) {
    el.style.cssText = `font-family:${FONT_STACK[BODY_FONT]};font-size:${f.size}pt;line-height:${f.line}`;
    el.innerHTML = `<b style="font-size:${f.chapterSize}pt;text-decoration:underline">SURAT KETERANGAN</b>
      <p style="margin:6px 0 0;text-align:${f.align};text-indent:${f.indent}cm">Contoh paragraf: ${escapeHtml(describe(f))} (atas-kanan-bawah-kiri).</p>`;
  }

  return { render, renderBody, lineKinds, titleCase, BODY_FONT, plainText, lampSlots, lampHeadPattern, SPACING_DEF, SIGN_DEF, MARK_DEF, markOf, layoutOf, kop, kopRows, rowStyle, gayaOpts, scopeStyle, WRAP, tanggal, tanggalH, hijri, hariTanggal, todayIso, nomor, ROMAN, BULAN, BULAN_H, BINGKAI, FONT_STACK, cssVars, paperOf, printCss, wordCss, fillForm, readForm, describe, sample };
})();
