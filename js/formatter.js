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

  // Nomor surat dari pola, contoh {urut}/{kode}/{instansi}/{bulan}/{tahun} -> 007/SK/A/VII/2026
  // {bulan} = bulan Hijriah (Romawi), {instansi} = A (internal) / B (eksternal)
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
      .replace(/\{tahunH\}/g, String(h.year))
      .replace(/\{tahun\}/g, String(d.getFullYear()))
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
    return s;
  }
  const lines = s => String(s || '').replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);

  // ---------- Baris bergaya (kop, pihak berwenang): huruf, ukuran, warna per baris ----------
  const COLOR_OK = /^#[0-9a-f]{6}$/i;
  function rowStyle(r) {
    const st = [];
    if (r.font && FONT_STACK[r.font]) st.push(`font-family:${FONT_STACK[r.font].replace(/"/g, "'")}`);
    if (Number(r.size) > 0) st.push(`font-size:${Math.min(40, Number(r.size))}pt`);
    if (COLOR_OK.test(r.color || '') && r.color.toLowerCase() !== '#000000') st.push(`color:${r.color}`);
    st.push(`font-weight:${r.bold === false ? 'normal' : 'bold'}`);
    if (r.italic) st.push('font-style:italic');
    if (r.underline) st.push('text-decoration:underline');
    return st.join(';');
  }
  const rowsHtml = (rows, cls) => (rows || []).filter(r => r && String(r.text || '').trim())
    .map(r => `<p class="${cls}" style="${rowStyle(r)}">${escapeHtml(r.text)}</p>`).join('');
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
  const DETAIL = /^([^:|\[>#\s][^:]{0,31}?)\s+:\s*(.*)$/;
  const MARKER = /^([a-z]|\d{1,2})[.)]\s+(.*)$/;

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
  function renderBody(body, images = {}) {
    const out = [];
    const src = String(body || '').replace(/\r/g, '').split('\n');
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
      if (detail.length) out.push(`<table class="f-detail">${detail.map(d =>
        `<tr><td class="f-dk">${inline(d.k)}</td><td class="f-dc">:</td><td class="f-dv">${valueHtml(d)}</td></tr>`).join('')}</table>`);
      detail = [];
    };
    const flush = () => { flushPara(); flushList(); flushDetail(); };

    for (let i = 0; i < src.length; i++) {
      const line = src[i].trim();
      let m;
      if (!line) { flush(); continue; }
      const last = detail[detail.length - 1];

      if (last && last.items && (m = line.match(MARKER))) {
        // lanjutan konsideran: b. ..., 2. ...
        last.items.push({ m: line.slice(0, line.indexOf(m[2])).trim(), t: m[2] });
      } else if ((m = line.match(/^#{1,3}\s+(.+)/))) {
        flush();
        out.push(`<p class="f-h2">${inline(m[1])}</p>`);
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
      } else if ((m = line.match(/^\[tabel\s*:?\s*([^\]]*)\]/i))) {
        flush();
        const tagLine = i;
        const { o, rest } = parseOpts(m[1].split('|').map(x => x.trim()));
        const cap = rest.join(' | ').trim();
        const rows = [];
        while (i + 1 < src.length && src[i + 1].trim().startsWith('|')) {
          i++;
          const cells = src[i].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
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
          t += '<tr>' + r.map((c, ci) => `<${tag} style="${cellBorder(mode, o.garis, ri, ci, rows.length, r.length)}">${inline(c)}</${tag}>`).join('') + '</tr>';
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
      } else if ((m = line.match(DETAIL)) && m[1].trim().split(/\s+/).length <= 4) {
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
    return out.join('\n');
  }

  // ---------- Kop surat: baris bergaya + logo kiri/kanan yang bisa digeser dan diubah ukurannya ----------
  const LOGO_OK = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/;
  function logoOf(k, side) {
    let l = side === 'left' ? (k.logoLeft || (k.logo ? { data: k.logo } : null)) : k.logoRight;
    if (!l || !LOGO_OK.test(l.data || '')) return null;
    return { data: l.data, w: Math.min(8, Math.max(0.8, Number(l.w) || 2.3)), x: Number(l.x) || 0, y: Number(l.y) || 0 };
  }
  function kop(k) {
    k = k || {};
    const rows = kopRows(k);
    const L = logoOf(k, 'left'), R = logoOf(k, 'right');
    if (!rows.some(r => String(r.text || '').trim()) && !L && !R) return '';
    const img = (l, side) => l ? `<img class="l-kop-img" data-logo="${side}" src="${l.data}" alt="Logo" style="width:${l.w}cm;position:relative;left:${l.x}cm;top:${l.y}cm">` : '';
    const side = (L || R) ? Math.max(L ? L.w : 0, R ? R.w : 0) + 0.2 : 0;
    const text = rowsHtml(rows, 'l-kop-l')
      + lines(k.alamat).concat(lines(k.kontak)).map(l => `<p class="l-kop-addr">${escapeHtml(l)}</p>`).join('');
    const cell = (l, s) => side ? `<td class="l-kop-logo" style="width:${side}cm">${img(l, s)}</td>` : '';
    return `<table class="l-kop"><tr>${cell(L, 'left')}<td class="l-kop-text">${text}</td>${cell(R, 'right')}</tr></table><p class="l-kop-line">&nbsp;</p>`;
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

  // Tanda tangan: 1 orang (kanan) atau 2 orang (kiri-kanan, nama dan jabatan sejajar)
  function closing(doc, S, plain) {
    const pos = doc.jabatanPos === 'bawah' ? 'bawah' : 'atas';
    const two = Number(doc.signCount) === 2;
    const signers = two ? [doc.ttd || {}, doc.ttd2 || {}] : [doc.ttd || {}];
    const jab = (t, comma) => t.jabatan ? lines(t.jabatan).map(inline).join('<br>') + (comma ? ',' : '') : ph('Jabatan', plain);
    const name = t => `<b><u>${t.nama ? escapeHtml(t.nama) : ph('Nama Lengkap', plain)}</u></b>`;
    const nip = t => { const n = (t.nip || '').trim(); return n ? (/^(NIP|NIK|NIDN|NIY|NBM|NIA)\b/i.test(n) ? '' : 'NIP. ') + escapeHtml(n) : ''; };
    const auth = rowsHtml(doc.authority, 'l-auth');
    const pen = doc.layout === 'naskah' ? penetapan(doc, S, plain) : '';
    const rowsFor = list => {
      const r = [];
      if (pos === 'atas') r.push(list.map(t => `<td class="l-sg">${jab(t, true)}</td>`));
      r.push(list.map(() => '<td class="l-sg"><p class="l-sign-gap">&nbsp;</p></td>'));
      r.push(list.map(t => `<td class="l-sg">${name(t)}</td>`));
      if (pos === 'bawah') r.push(list.map(t => `<td class="l-sg">${jab(t, false)}</td>`));
      if (list.some(t => nip(t))) r.push(list.map(t => `<td class="l-sg">${nip(t)}</td>`));
      return r.map(cells => `<tr>${cells.join('')}</tr>`).join('');
    };
    if (!two) {
      return `<table class="l-sign-wrap"><tr><td class="l-sign-space">&nbsp;</td><td class="l-sign">
        ${pen}${auth ? `<div class="l-auth-wrap">${auth}</div>` : ''}
        <table class="l-sign-grid">${rowsFor(signers)}</table></td></tr></table>`;
    }
    return `${pen ? `<table class="l-sign-wrap"><tr><td class="l-sign-space">&nbsp;</td><td class="l-sign">${pen}</td></tr></table>` : ''}
      ${auth ? `<div class="l-auth-wrap l-auth-full">${auth}</div>` : ''}
      <table class="l-sign-grid l-sign-two">${rowsFor(signers)}</table>`;
  }

  // Surat lengkap. settings: pengaturan admin (kop). plain: tanpa penanda isian kosong (untuk Word)
  function render(doc, { settings = null, plain = false } = {}) {
    const S = settings || (typeof Store !== 'undefined' ? Store.getSettings() : {});
    const parts = [];
    if (doc.showKop !== false) parts.push(kop(S.kop));
    const no = doc.nomor ? escapeHtml(doc.nomor) : ph('(nomor belum diambil)', plain);
    const place = escapeHtml(doc.tempat || '');
    const date = tanggal(doc.tanggal);

    if (doc.layout === 'naskah') {
      const judul = lines(doc.judul || doc.typeLabel || 'SURAT');
      parts.push(`<div class="l-title${doc.useTentang ? ' l-title-sk' : ''}">${judul.map(l => `<p>${escapeHtml(l.toUpperCase())}</p>`).join('')}</div>`);
      parts.push(`<p class="l-no">Nomor: ${no}</p>`);
      if (doc.useTentang) {
        parts.push(`<p class="l-tentang-k">TENTANG</p><div class="l-tentang">${lines(doc.perihal).map(l => `<p>${escapeHtml(l.toUpperCase())}</p>`).join('') || ph('POKOK KEPUTUSAN', plain)}</div>`);
        parts.push('<p class="l-sep">&nbsp;</p>');
      }
    } else {
      const row = (k, v, right = '') => `<tr><td class="l-mk">${k}</td><td class="l-mc">:</td><td class="l-mv">${v}</td><td class="l-md">${right}</td></tr>`;
      parts.push(`<table class="l-meta">
        ${row('Nomor', no, `${place}${place && date ? ', ' : ''}${escapeHtml(date)}`)}
        ${doc.sifat && doc.sifat !== '-' ? row('Sifat', escapeHtml(doc.sifat)) : ''}
        ${row('Lampiran', escapeHtml(doc.lampiran || '-'))}
        ${row('Perihal', `<b>${doc.perihal ? inline(doc.perihal) : ph('Perihal surat', plain)}</b>`)}
      </table>`);
      const to = lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean);
      const toHtml = to.map(l => /^tempat\.?$/i.test(l) ? `<span class="l-to-place">${inline(l)}</span>` : inline(l)).join('<br>');
      parts.push(`<div class="l-to"><p>Kepada Yth.<br>${to.length ? toHtml : ph('Nama/jabatan penerima', plain)}</p></div>`);
    }

    parts.push(`<div class="l-body">${renderBody(doc.body, doc.images || {})}</div>`);
    parts.push(closing(doc, S, plain));
    const cc = lines(doc.tembusan);
    if (cc.length) parts.push(`<div class="l-cc"><p>Tembusan:</p><ol>${cc.map(c => `<li>${inline(c.replace(/^\d+[.)]\s*/, ''))}</li>`).join('')}</ol></div>`);
    return `<section class="f-page f-letter">${parts.join('\n')}</section>`;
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
    } else {
      out.push(head, '', `Nomor    : ${doc.nomor || '....'}`);
      if (doc.sifat && doc.sifat !== '-') out.push(`Sifat    : ${doc.sifat}`);
      out.push(`Lampiran : ${doc.lampiran || '-'}`, `Perihal  : ${doc.perihal || ''}`, '', 'Kepada Yth.',
        ...lines(doc.kepada).map(l => l.replace(/^(kepada\s*)?yth\.?\s*/i, '')).filter(Boolean), '');
    }
    out.push(String(doc.body || '').replace(/\[(kiri|tengah|rata|kanan)\]\s*/gi, '').replace(/\[gambar[^\]]*\]/gi, '[gambar]').replace(/\[tabel[^\]]*\]/gi, ''), '');
    if (doc.layout === 'naskah') {
      const N = S.numbering || {};
      out.push(`Ditetapkan di : ${doc.tempat || ''}`, `Pada Tanggal  : ${N.showHijri === false ? '' : tanggalH(doc.tanggal, N.hijriOffset) + ' / '}${tanggal(doc.tanggal)} M`, '');
    }
    out.push(...(doc.authority || []).map(r => r.text).filter(Boolean));
    const signers = Number(doc.signCount) === 2 ? [doc.ttd || {}, doc.ttd2 || {}] : [doc.ttd || {}];
    signers.forEach(t => {
      if (doc.jabatanPos !== 'bawah') out.push(`${t.jabatan || ''},`);
      out.push('', '', t.nama || '');
      if (doc.jabatanPos === 'bawah') out.push(t.jabatan || '');
      if (t.nip) out.push(`NIP. ${t.nip}`);
      out.push('');
    });
    const cc = lines(doc.tembusan);
    if (cc.length) out.push('Tembusan:', ...cc.map((c, i) => `${i + 1}. ${c.replace(/^\d+[.)]\s*/, '')}`));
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

  function cssVars(f) {
    return {
      '--f-font': FONT_STACK[f.font] || `"${f.font}", serif`,
      '--f-size': f.size + 'pt', '--f-line': f.line, '--f-chsize': f.chapterSize + 'pt',
      '--f-mt': f.top + 'cm', '--f-mr': f.right + 'cm', '--f-mb': f.bottom + 'cm', '--f-ml': f.left + 'cm',
      '--f-indent': f.indent + 'cm', '--f-gap': f.gap + 'pt', '--f-align': f.align,
    };
  }
  function printCss(f) {
    return `@media print { @page { size: A4; margin: ${f.top}cm ${f.right}cm ${f.bottom}cm ${f.left}cm; } }`;
  }

  // CSS untuk berkas Word
  function wordCss(f) {
    const font = FONT_STACK[f.font] || `"${f.font}", serif`;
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
      .l-sign-wrap { width: 100%; border-collapse: collapse; margin-top: 18pt; }
      .l-sign-space { width: 55%; } .l-sign { vertical-align: top; }
      .l-sign-gap { height: 60pt; }
      .l-cc { margin-top: 18pt; } .l-cc ol { margin-top: 0; }
      .f-items { border-collapse: collapse; } .f-items td { vertical-align: top; padding: 0 3pt 0 0; } .f-im { width: 16pt; }
      .l-title p { text-align: center; font-weight: bold; } .l-title-sk p { text-decoration: none; }
      .l-tentang-k, .l-tentang p { text-align: center; font-weight: bold; }
      .l-sep { border-bottom: 1.5pt solid #000; font-size: 2pt; line-height: 2pt; margin: 6pt 0 12pt; }
      .l-penetapan { width: 100%; border-collapse: collapse; margin-bottom: 8pt; }
      .l-penetapan td { padding: 0; vertical-align: top; } .l-pk { width: 3cm; } .l-pc { width: 10pt; }
      .l-py { text-align: right; } .l-pu { border-bottom: 1px solid #000; }
      .l-auth { text-align: center; } .l-auth-wrap { margin-bottom: 4pt; }
      .l-sign-grid { width: 100%; border-collapse: collapse; } .l-sg { text-align: center; vertical-align: top; }
      .l-sign-two .l-sg { width: 50%; }`;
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
    return `${f.font} ${num(f.size)} pt · spasi ${num(f.line)} · margin ${num(f.top)}-${num(f.right)}-${num(f.bottom)}-${num(f.left)} cm`;
  }
  function sample(el, f) {
    el.style.cssText = `font-family:${FONT_STACK[f.font]};font-size:${f.size}pt;line-height:${f.line}`;
    el.innerHTML = `<b style="font-size:${f.chapterSize}pt;text-decoration:underline">SURAT KETERANGAN</b>
      <p style="margin:6px 0 0;text-align:${f.align};text-indent:${f.indent}cm">Contoh paragraf: ${escapeHtml(describe(f))} (atas-kanan-bawah-kiri).</p>`;
  }

  return { render, renderBody, plainText, kop, kopRows, rowStyle, tanggal, tanggalH, hijri, hariTanggal, todayIso, nomor, ROMAN, BULAN, BULAN_H, BINGKAI, FONT_STACK, cssVars, printCss, wordCss, fillForm, readForm, describe, sample };
})();
