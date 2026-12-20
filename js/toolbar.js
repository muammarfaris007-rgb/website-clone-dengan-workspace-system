// Toolbar format untuk editor teks polos.
// Tombol menyisipkan tanda sederhana; pratinjau, PDF, dan Word yang mengatur tampilannya.
const Toolbar = (() => {
  // Rincian dengan titik dua sejajar (Label : isi)
  const DETAILS = {
    acara: ['Hari/Tanggal', 'Waktu', 'Tempat', 'Acara'],
    pegawai: ['Nama', 'Jabatan', 'Unit Kerja'],
    mahasiswa: ['Nama', 'NIM', 'Program Studi', 'Semester'],
    pribadi: ['Nama', 'Tempat/Tgl. Lahir', 'Alamat', 'No. HP'],
  };
  const DETAIL_LABEL = { acara: 'Acara (hari, waktu, tempat)', pegawai: 'Data pegawai', mahasiswa: 'Data mahasiswa', pribadi: 'Data pribadi' };
  // Kalimat baku surat dinas
  const PHRASES = [
    ['Pembuka', [
      'Dengan hormat,',
      "Assalamu'alaikum warahmatullahi wabarakatuh,",
      'Sehubungan dengan ..., dengan ini kami ...',
      'Menindaklanjuti surat Bapak/Ibu Nomor ... tanggal ... perihal ..., dengan ini kami sampaikan bahwa ...',
      'Bersama surat ini kami beritahukan bahwa ...',
    ]],
    ['Penutup', [
      'Demikian surat ini kami sampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.',
      'Demikian permohonan ini kami sampaikan. Atas perhatian dan bantuan Bapak/Ibu, kami ucapkan terima kasih.',
      'Demikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.',
      'Demikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.',
      "Wassalamu'alaikum warahmatullahi wabarakatuh.",
    ]],
  ];
  const STYLE_PREFIX = { p: '', h2: '## ', quote: '> ' };
  const LINE_PREFIX = /^(#{1,3}\s+|>\s?)/;
  const ALIGN_TAG = /^\[(kiri|tengah|rata|kanan)\]\s*/i;
  const BLOCK_LINE = /^(#{1,3}\s|>|[-*•]\s|\d+[.)]\s|\||\[(gambar|tabel))/i;

  function attach({ editor, root, getDoc, toast, defaultAlign }) {
    const $ = s => root.querySelector(s);
    const styleSel = $('[data-tb="style"]');
    const pop = document.createElement('div');
    pop.className = 'tb-pop'; pop.hidden = true;
    root.appendChild(pop);

    // ---------- dasar: ganti teks dengan riwayat undo (Ctrl+Z) tetap berjalan ----------
    function replaceRange(start, end, text, selStart, selEnd) {
      editor.focus();
      editor.setSelectionRange(start, end);
      let ok = false;
      try { ok = document.execCommand('insertText', false, text); } catch {}
      if (!ok || editor.value.slice(start, start + text.length) !== text) {
        editor.setRangeText(text, start, end, 'end');
        editor.dispatchEvent(new Event('input'));
      }
      const a = selStart != null ? selStart : start + text.length;
      editor.setSelectionRange(a, selEnd != null ? selEnd : a);
    }
    function insertText(text) {
      replaceRange(editor.selectionStart, editor.selectionEnd, text);
    }
    function lineBounds(pos) {
      const v = editor.value;
      return [v.lastIndexOf('\n', pos - 1) + 1, (v.indexOf('\n', pos) + 1 || v.length + 1) - 1];
    }
    function selectedLines() {
      const v = editor.value;
      const start = lineBounds(editor.selectionStart)[0];
      let endPos = editor.selectionEnd;
      if (endPos > editor.selectionStart && v[endPos - 1] === '\n') endPos--; // pilihan berakhir di awal baris
      const end = lineBounds(endPos)[1];
      return { start, end, lines: v.slice(start, end).split('\n') };
    }
    // Sisipkan blok (tabel, gambar, rincian) di baris tersendiri dengan baris kosong di sekitarnya
    function insertBlock(text, selFrom, selLen) {
      const v = editor.value;
      const [ls, le] = lineBounds(editor.selectionStart);
      const lineEmpty = v.slice(ls, le).trim() === '';
      const at = lineEmpty ? ls : le;
      const before = at === 0 ? '' : (v.slice(0, at).endsWith('\n\n') ? '' : v.slice(0, at).endsWith('\n') ? '\n' : '\n\n');
      const rest = v.slice(lineEmpty ? le : at);
      const after = rest.startsWith('\n\n') ? '' : rest.startsWith('\n') ? '\n' : '\n\n';
      const block = before + text + after;
      const end = lineEmpty ? le : at;
      const s = at + before.length + (selFrom || 0);
      replaceRange(at, end, block, selFrom != null ? s : null, selFrom != null ? s + selLen : null);
    }

    // ---------- B / I / U ----------
    function wrap(mark, placeholder) {
      const v = editor.value, s = editor.selectionStart, e = editor.selectionEnd;
      const sel = v.slice(s, e);
      const L = mark.length;
      // sudah diapit tanda yang sama: lepaskan
      if (sel.startsWith(mark) && sel.endsWith(mark) && sel.length >= 2 * L) {
        return replaceRange(s, e, sel.slice(L, -L), s, e - 2 * L);
      }
      if (v.slice(s - L, s) === mark && v.slice(e, e + L) === mark && !(mark === '*' && (v[s - L - 1] === '*' || v[e + L] === '*'))) {
        return replaceRange(s - L, e + L, sel, s - L, e - L);
      }
      const text = sel || placeholder;
      replaceRange(s, e, mark + text + mark, s + L, s + L + text.length);
    }

    // ---------- gaya baris: Paragraf / Judul bagian / Kutipan ----------
    function setStyle(style) {
      const { start, end, lines } = selectedLines();
      const prefix = STYLE_PREFIX[style] || '';
      const out = lines.map(l => (l.trim() === '' && lines.length > 1) ? l : prefix + l.replace(LINE_PREFIX, ''));
      const text = out.join('\n');
      const caret = prefix && lines.length === 1 && lines[0].replace(LINE_PREFIX, '').trim() === '';
      replaceRange(start, end, text, caret ? start + text.length : start, start + text.length);
      syncStyle();
    }
    function currentStyle() {
      const [ls, le] = lineBounds(editor.selectionStart);
      const line = editor.value.slice(ls, le);
      if (/^#{1,3}\s/.test(line)) return 'h2';
      if (/^>/.test(line)) return 'quote';
      return 'p';
    }
    function syncStyle() { if (styleSel) styleSel.value = currentStyle(); }

    // ---------- daftar berpoin / bernomor ----------
    function toggleList(kind) {
      const { start, end, lines } = selectedLines();
      const re = kind === 'ul' ? /^[-*•]\s+/ : /^\d+[.)]\s+/;
      const other = kind === 'ul' ? /^\d+[.)]\s+/ : /^[-*•]\s+/;
      const filled = lines.filter(l => l.trim());
      const allOn = filled.length && filled.every(l => re.test(l));
      let n = 0;
      const out = lines.map(l => {
        if (!l.trim()) return lines.length === 1 ? (kind === 'ul' ? '- ' : '1. ') : l;
        if (allOn) return l.replace(re, '');
        const body = l.replace(other, '').replace(re, '').replace(LINE_PREFIX, '');
        return (kind === 'ul' ? '- ' : `${++n}. `) + body;
      });
      const text = out.join('\n');
      replaceRange(start, end, text, lines.length === 1 ? start + text.length : start, start + text.length);
    }

    // ---------- perataan: paragraf, judul bagian, dan sel tabel ----------
    // Paragraf: tanda [tengah] di awal paragraf. Judul bagian: "## [tengah] Judul".
    // Sel tabel: "| [tengah] isi |" (kursor di sel = sel itu; blok beberapa sel = semua sel yang terpilih;
    // kursor di baris [tabel] = seluruh sel tabel).
    const ALIGN_NAME = { kiri: 'Rata kiri', tengah: 'Rata tengah', rata: 'Rata kiri-kanan', kanan: 'Rata kanan' };
    // posisi isi tiap sel pada satu baris tabel: [{ from, to }] (indeks kolom di baris itu)
    function cellSpans(line) {
      const pipes = [];
      for (let i = 0; i < line.length; i++) if (line[i] === '|') pipes.push(i);
      const spans = [];
      const lead = line.trim().startsWith('|') ? 0 : -1;
      const bounds = lead === 0 ? pipes : [-1, ...pipes];
      for (let k = 0; k < bounds.length; k++) {
        const from = bounds[k] + 1, to = k + 1 < bounds.length ? bounds[k + 1] : line.length;
        if (k + 1 >= bounds.length && line.slice(from).trim() === '') break; // setelah | penutup
        spans.push({ from, to });
      }
      return spans;
    }
    function align(kind) {
      const v = editor.value, lines = v.split('\n');
      const kinds = Formatter.lineKinds(v);
      const starts = []; let acc = 0;
      lines.forEach(l => { starts.push(acc); acc += l.length + 1; });
      const lineOf = pos => { let n = 0; while (n + 1 < starts.length && starts[n + 1] <= pos) n++; return n; };
      const a = editor.selectionStart;
      let b = editor.selectionEnd;
      if (b > a && v[b - 1] === '\n') b--;
      const la = lineOf(a), lb = lineOf(b);
      const ops = new Map(); // "baris:kolom" -> { line, col, header }
      const addOp = (line, col, def) => ops.set(line + ':' + col, { line, col, def });
      const paraDef = defaultAlign() === 'justify' ? 'rata' : 'kiri';
      const tableRows = n => { const rs = []; let i = n + 1; while (i < lines.length && kinds[i] === 'row') rs.push(i++); return rs; };
      const isSep = l => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
      const isHeader = n => n === 0 || kinds[n - 1] !== 'row';
      const cellTarget = (n, spans, sp) => {
        const line = lines[n];
        const lead = (line.slice(sp.from, sp.to).match(/^\s*/) || [''])[0].length;
        addOp(n, sp.from + lead, isHeader(n) ? 'tengah' : 'kiri');
      };
      for (let n = la; n <= lb; n++) {
        const k = kinds[n];
        if (k === 'p') {
          let s0 = n; while (s0 > 0 && kinds[s0 - 1] === 'p') s0--;
          addOp(s0, lines[s0].length - lines[s0].trimStart().length, paraDef);
        } else if (k === 'h') {
          addOp(n, (lines[n].match(/^\s*#{1,3}\s+/) || [''])[0].length, 'kiri');
        } else if (k === 'tabletag') {
          tableRows(n).filter(r => !isSep(lines[r])).forEach(r => cellSpans(lines[r]).forEach(sp => cellTarget(r, null, sp)));
        } else if (k === 'row') {
          if (isSep(lines[n])) continue;
          const spans = cellSpans(lines[n]);
          const ca = n === la ? a - starts[n] : 0, cb = n === lb ? b - starts[n] : lines[n].length;
          let hit = spans.filter(sp => sp.to >= ca && sp.from <= cb && (ca === cb || (sp.to > ca && sp.from < cb)));
          if (!hit.length && spans.length) hit = [ca <= spans[0].from ? spans[0] : spans[spans.length - 1]];
          hit.forEach(sp => cellTarget(n, spans, sp));
        }
      }
      if (!ops.size) return toast('Letakkan kursor di paragraf, judul bagian (##), atau sel tabel. Rincian dan daftar mengikuti tata letak surat.');
      // ubah dari belakang supaya posisi di depannya tidak bergeser
      const list = [...ops.values()].sort((x, y) => x.line - y.line || x.col - y.col);
      const first = list[0].line, last = list[list.length - 1].line;
      const out = lines.slice(first, last + 1);
      let caret = a, caretEnd = editor.selectionEnd;
      list.slice().reverse().forEach(op => {
        const i = op.line - first, line = out[i];
        const m = line.slice(op.col).match(ALIGN_TAG);
        const oldLen = m ? m[0].length : 0;
        const tag = kind === op.def ? '' : `[${kind}] `;
        out[i] = line.slice(0, op.col) + tag + line.slice(op.col + oldLen);
        const abs = starts[op.line] + op.col, d = tag.length - oldLen;
        if (abs < caret) caret = Math.max(abs, caret + d);
        if (abs < caretEnd) caretEnd = Math.max(abs, caretEnd + d);
      });
      const from = starts[first], to = starts[last] + lines[last].length;
      const text = out.join('\n');
      if (text === v.slice(from, to)) return toast(ALIGN_NAME[kind]);
      replaceRange(from, to, text, caret, Math.max(caret, caretEnd));
      const cells = list.filter(op => kinds[op.line] === 'row').length;
      toast(cells ? `${ALIGN_NAME[kind]} · ${cells} sel tabel` : ALIGN_NAME[kind]);
    }

    // ---------- popover: tabel, gambar, rumus ----------
    function openPop(btn, html, onReady) {
      // diurai di luar dokumen dulu: bila toolbar berada di dalam <form> (halaman admin), parser HTML
      // membuang <form> bersarang sehingga tombol Sisipkan tidak bekerja
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      pop.replaceChildren(...tmp.childNodes);
      pop.hidden = false;
      const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
      pop.style.left = Math.max(0, Math.min(r.left - rr.left, rr.width - pop.offsetWidth)) + 'px';
      pop.style.top = (r.bottom - rr.top + 6) + 'px';
      pop.dataset.for = btn.dataset.tb;
      onReady && onReady();
    }
    function closePop() { pop.hidden = true; pop.innerHTML = ''; delete pop.dataset.for; }
    document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-tb]')) closePop(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) { closePop(); editor.focus(); } });

    function tablePop(btn) {
      openPop(btn, `<form class="tb-form" id="tbTable">
          <b>Sisipkan tabel</b>
          <div class="row"><label>Baris<input name="rows" type="number" min="1" max="30" value="3"></label>
          <label>Kolom<input name="cols" type="number" min="1" max="10" value="3"></label></div>
          <label>Judul tabel (boleh kosong)<input name="cap" placeholder="Daftar peserta"></label>
          ${borderPicker('semua', 'tipis')}
          <button class="btn btn-primary btn-sm">Sisipkan</button>
        </form>`, () => {
        const f = pop.querySelector('form');
        f.cap.focus();
        f.onsubmit = e => {
          e.preventDefault();
          const rows = Math.max(1, Math.min(30, +f.rows.value || 3)), cols = Math.max(1, Math.min(10, +f.cols.value || 3));
          const cap = f.cap.value.trim();
          const head = '| ' + Array.from({ length: cols }, (_, i) => i === 0 ? 'No' : `Kolom ${i}`).join(' | ') + ' |';
          const body = Array.from({ length: rows }, (_, r) => '| ' + Array.from({ length: cols }, (_, c) => c === 0 ? String(r + 1) : '...').join(' | ') + ' |');
          closePop();
          const opt = borderOpts(f, 'semua');
          const tag = `[tabel${cap || opt ? ': ' : ''}${cap}${cap && opt ? ' | ' : ''}${opt}]`;
          insertBlock(`${tag}\n${head}\n${body.join('\n')}`, tag.length + 3, 2);
          toast('Ubah isi sel di antara tanda |');
        };
      });
    }

    function imagePop(btn) {
      openPop(btn, `<form class="tb-form">
          <b>Sisipkan gambar</b>
          <label>Berkas gambar (PNG/JPG)<input name="file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
          <label>Keterangan (boleh kosong)<input name="cap" placeholder="Denah lokasi"></label>
          <div class="tb-actions"><button class="btn btn-primary btn-sm">Sisipkan</button>
          <button type="button" class="btn btn-sm" data-empty>Tempat gambar kosong</button></div>
          <small>Bisa juga tempel (Ctrl+V) atau seret gambar langsung ke editor.</small>
        </form>`, () => {
        const f = pop.querySelector('form');
        f.querySelector('[data-empty]').onclick = () => {
          const cap = f.cap.value.trim();
          closePop(); insertBlock(cap ? `[gambar: ${cap}]` : '[gambar]');
        };
        f.onsubmit = async e => {
          e.preventDefault();
          const file = f.file.files[0];
          if (!file) return toast('Pilih berkas gambar dulu');
          const cap = f.cap.value.trim();
          closePop();
          addImage(file, cap);
        };
      });
    }

    // perkecil gambar agar dokumen tidak terlalu besar
    function readImage(file) {
      return new Promise((resolve, reject) => {
        if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error('Gunakan gambar PNG, JPG, WebP, atau GIF'));
        const img = new Image();
        img.onload = () => {
          const max = 1600, r = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * r)); c.height = Math.max(1, Math.round(img.height * r));
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
          ctx.drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(img.src);
          resolve({ data: c.toDataURL('image/jpeg', 0.85), w: c.width, h: c.height });
        };
        img.onerror = () => reject(new Error('Gambar tidak bisa dibaca'));
        img.src = URL.createObjectURL(file);
      });
    }
    async function addImage(file, caption) {
      try {
        const img = await readImage(file);
        const doc = getDoc();
        doc.images = doc.images || {};
        const id = 'img' + Math.random().toString(36).slice(2, 8);
        doc.images[id] = img;
        const cap = (caption || '').trim();
        insertBlock(`[gambar: ${cap} | ${id}]`, 9, cap.length);
        toast('Gambar disisipkan. Tulis keterangan sebelum tanda | bila perlu.');
      } catch (err) { toast(err.message); }
    }

    // ---------- bingkai (borders) tabel dan gambar ----------
    const B_LABEL = { semua: 'Semua garis', luar: 'Garis luar', dalam: 'Garis dalam', horizontal: 'Atas & bawah', tanpa: 'Tanpa garis' };
    const B_ICON = {
      semua: '<rect x="3" y="3" width="18" height="18"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/>',
      luar: '<rect x="3" y="3" width="18" height="18"/><line x1="3" y1="12" x2="21" y2="12" stroke-dasharray="2 2" opacity=".4"/><line x1="12" y1="3" x2="12" y2="21" stroke-dasharray="2 2" opacity=".4"/>',
      dalam: '<rect x="3" y="3" width="18" height="18" stroke-dasharray="2 2" opacity=".4"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/>',
      horizontal: '<line x1="3" y1="3" x2="21" y2="3"/><line x1="3" y1="8" x2="21" y2="8"/><line x1="3" y1="21" x2="21" y2="21"/><rect x="3" y="3" width="18" height="18" stroke-dasharray="2 2" opacity=".4"/>',
      tanpa: '<rect x="3" y="3" width="18" height="18" stroke-dasharray="2 2" opacity=".4"/><line x1="3" y1="12" x2="21" y2="12" stroke-dasharray="2 2" opacity=".4"/><line x1="12" y1="3" x2="12" y2="21" stroke-dasharray="2 2" opacity=".4"/>',
    };
    function borderPicker(mode, line, forImage) {
      const modes = forImage ? ['luar', 'tanpa'] : Object.keys(B_LABEL);
      return `<div class="tb-borders" role="radiogroup" aria-label="Bingkai">${modes.map(m =>
        `<label title="${forImage ? (m === 'luar' ? 'Bingkai' : 'Tanpa bingkai') : B_LABEL[m]}"><input type="radio" name="bingkai" value="${m}" ${m === mode ? 'checked' : ''}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">${B_ICON[m]}</svg><span>${forImage ? (m === 'luar' ? 'Bingkai' : 'Tanpa') : B_LABEL[m]}</span></label>`).join('')}</div>
        <label>Jenis garis<select name="garis">${[['tipis', 'Tipis'], ['tebal', 'Tebal'], ['ganda', 'Ganda (double)'], ['putus', 'Putus-putus']].map(([v, l]) => `<option value="${v}" ${v === line ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    }
    function borderOpts(f, def) {
      const mode = (f.querySelector('[name=bingkai]:checked') || {}).value || def;
      const line = f.garis.value;
      const o = [];
      if (mode !== def) o.push(`bingkai: ${mode}`);
      if (line !== 'tipis' && mode !== 'tanpa') o.push(`garis: ${line}`);
      return o.join(' | ');
    }
    // cari tag [tabel ...] atau [gambar ...] tempat kursor berada
    function blockAtCursor() {
      const ls = editor.value.split('\n');
      let n = editor.value.slice(0, editor.selectionStart).split('\n').length - 1;
      if (/^\s*\[gambar/i.test(ls[n])) return { n, kind: 'gambar' };
      while (n >= 0 && /^\s*\|/.test(ls[n])) n--;
      if (n >= 0 && /^\s*\[tabel/i.test(ls[n])) return { n, kind: 'tabel' };
      return null;
    }
    function lineStart(ls, n) { return ls.slice(0, n).reduce((a, l) => a + l.length + 1, 0); }
    // ubah satu opsi di tag (bingkai/garis/lebar); value kosong = hapus
    function setTagOpts(n, changes) {
      const ls = editor.value.split('\n');
      const m = ls[n].match(/^(\s*)\[(tabel|gambar)\s*:?\s*([^\]]*)\](.*)$/i);
      if (!m) return;
      let parts = m[3].split('|').map(x => x.trim());
      const isOpt = p => /^(bingkai|garis|lebar)\s*:/i.test(p);
      const head = m[2].toLowerCase() === 'gambar' ? parts.slice(0, 2).filter((p, i) => i === 0 || !isOpt(p)) : parts.filter(p => !isOpt(p));
      const opts = {};
      parts.filter(isOpt).forEach(p => { const [k, ...v] = p.split(':'); opts[k.trim().toLowerCase()] = v.join(':').trim(); });
      Object.assign(opts, changes);
      if (m[2].toLowerCase() === 'gambar') parts = [...head, ...parts.slice(2).filter(p => !isOpt(p))];
      else parts = head;
      const optStr = Object.entries(opts).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
      const all = [...parts, ...optStr].filter((p, i) => p || i === 0);
      let inner = all.join(' | ');
      if (m[2].toLowerCase() === 'tabel') inner = inner.replace(/^\s*\|\s*/, '');
      const text = `${m[1]}[${m[2].toLowerCase()}${inner ? ': ' + inner : ''}]${m[4]}`;
      const st = lineStart(ls, n);
      const caret = editor.selectionStart;
      replaceRange(st, st + ls[n].length, text);
      editor.setSelectionRange(Math.min(caret, editor.value.length), Math.min(caret, editor.value.length));
    }
    function bordersPop(btn) {
      const blk = blockAtCursor();
      if (!blk) return toast('Letakkan kursor di tabel atau gambar dulu');
      const tag = editor.value.split('\n')[blk.n];
      const cur = k => ((tag.match(new RegExp(k + '\\s*:\\s*([a-z]+)', 'i')) || [])[1] || '').toLowerCase();
      const img = blk.kind === 'gambar';
      const mode = cur('bingkai') || (img ? 'tanpa' : 'semua');
      openPop(btn, `<form class="tb-form">
          <b>Bingkai ${img ? 'gambar' : 'tabel'}</b>
          ${borderPicker(img && mode !== 'tanpa' ? 'luar' : mode, cur('garis') || 'tipis', img)}
          <small>${img ? 'Garis di sekeliling gambar.' : 'Atur lebar kolom: arahkan ke garis batas kolom di pratinjau lalu seret.'}</small>
          <button class="btn btn-primary btn-sm">Terapkan</button>
        </form>`, () => {
        const f = pop.querySelector('form');
        f.onsubmit = e => {
          e.preventDefault();
          let m = (f.querySelector('[name=bingkai]:checked') || {}).value;
          const line = f.garis.value;
          if (img) m = m === 'luar' ? line : 'tanpa';
          closePop();
          setTagOpts(blk.n, img ? { bingkai: m === 'tanpa' ? '' : m, garis: '' } : { bingkai: m === 'semua' ? '' : m, garis: line === 'tipis' || m === 'tanpa' ? '' : line });
          toast('Bingkai diterapkan');
        };
      });
    }

    function detailPop(btn) {
      openPop(btn, `<div class="tb-form tb-list">
          <b>Rincian sejajar</b>
          ${Object.keys(DETAILS).map(k => `<button type="button" class="tb-item" data-detail="${k}">${DETAIL_LABEL[k]}<small>${DETAILS[k].join(' · ')}</small></button>`).join('')}
          <small>Ketik sendiri juga bisa: <code>Label : isi</code> (spasi sebelum titik dua). Titik dua otomatis sejajar.</small>
        </div>`, () => {
        pop.querySelector('.tb-list').onclick = e => {
          const k = e.target.closest('[data-detail]')?.dataset.detail; if (!k) return;
          closePop();
          const labels = DETAILS[k];
          const text = labels.map(l => `${l} : ${k === 'acara' && l === 'Hari/Tanggal' ? Formatter.hariTanggal(getDoc().tanggal) || '...' : '...'}`).join('\n');
          const first = text.indexOf(' : ') + 3;
          insertBlock(text, first, text.split('\n')[0].length - first);
          toast('Ganti titik-titik dengan isinya');
        };
      });
    }

    function phrasePop(btn) {
      openPop(btn, `<div class="tb-form tb-list tb-phrases">
          <b>Kalimat baku</b>
          ${PHRASES.map(([g, list]) => `<span class="tb-group">${g}</span>${list.map((p, i) => `<button type="button" class="tb-item" data-phrase="${escapeHtml(g)}|${i}">${escapeHtml(p)}</button>`).join('')}`).join('')}
        </div>`, () => {
        pop.querySelector('.tb-list').onclick = e => {
          const v = e.target.closest('[data-phrase]')?.dataset.phrase; if (!v) return;
          const [g, i] = v.split('|');
          const text = PHRASES.find(x => x[0] === g)[1][+i];
          closePop();
          const dots = text.indexOf('...');
          insertBlock(text, dots >= 0 ? dots : null, dots >= 0 ? 3 : null);
        };
      });
    }

    // ---------- tombol ----------
    root.addEventListener('mousedown', e => { if (e.target.closest('button[data-tb]')) e.preventDefault(); }); // editor tetap fokus
    root.addEventListener('click', e => {
      const btn = e.target.closest('button[data-tb]'); if (!btn) return;
      const k = btn.dataset.tb;
      if (pop.dataset.for === k && !pop.hidden) return closePop();
      if (!['table', 'image', 'detail', 'phrase', 'borders'].includes(k)) closePop();
      ({
        bold: () => wrap('**', 'teks tebal'),
        italic: () => wrap('*', 'teks miring'),
        underline: () => wrap('__', 'teks bergaris bawah'),
        ul: () => toggleList('ul'),
        ol: () => toggleList('ol'),
        left: () => align('kiri'),
        center: () => align('tengah'),
        justify: () => align('rata'),
        table: () => tablePop(btn),
        image: () => imagePop(btn),
        detail: () => detailPop(btn),
        borders: () => bordersPop(btn),
        phrase: () => phrasePop(btn),
      })[k]?.();
    });
    styleSel?.addEventListener('change', () => setStyle(styleSel.value));

    editor.addEventListener('keydown', e => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); wrap('**', 'teks tebal'); }
      else if (k === 'i') { e.preventDefault(); wrap('*', 'teks miring'); }
      else if (k === 'u') { e.preventDefault(); wrap('__', 'teks bergaris bawah'); }
    });
    ['keyup', 'click', 'focus', 'input'].forEach(ev => editor.addEventListener(ev, syncStyle));

    // tempel atau seret gambar langsung ke editor
    editor.addEventListener('paste', e => {
      const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
      if (file) { e.preventDefault(); addImage(file, ''); return; }
      // Tabel sungguhan dari Word/Excel (ada <table> di clipboard) ditempel sebagai [tabel].
      // Teks biasa yang memakai tab (mis. "Menetapkan<tab>:<tab>1.") ditempel dengan spasi, bukan tabel.
      const cd = e.clipboardData;
      const txt = (cd?.getData('text/plain') || '').replace(/\r/g, '');
      const html = cd?.getData('text/html') || '';
      if (/<table[\s>]/i.test(html)) {
        const dom = new DOMParser().parseFromString(html, 'text/html');
        const tables = dom.querySelectorAll('table');
        const outside = [...dom.body.childNodes].map(nd => nd.nodeType === 3 ? nd.textContent : nd.nodeType === 1 && !(nd.matches('table') || nd.querySelector('table')) ? nd.textContent : '').join('').trim();
        if (tables.length === 1 && !outside) {
          const rows = [...tables[0].rows].map(tr => [...tr.cells].map(td => td.textContent.replace(/\s+/g, ' ').trim().replace(/\|/g, '/')))
            .filter(r => r.some(Boolean));
          if (rows.length) {
            e.preventDefault();
            insertBlock('[tabel]\n' + rows.map(r => '| ' + r.join(' | ') + ' |').join('\n'));
            toast('Tabel dari Word/Excel ditempel sebagai tabel');
            return;
          }
        }
      }
      if (txt.includes('\t')) {
        e.preventDefault();
        insertText(txt.replace(/[ \t]*\t[ \t]*/g, ' '));
      }
    });
    editor.addEventListener('dragover', e => { if ([...(e.dataTransfer?.items || [])].some(i => i.type.startsWith('image/'))) e.preventDefault(); });
    editor.addEventListener('drop', e => {
      const file = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
      if (file) { e.preventDefault(); addImage(file, ''); }
    });

    return { insertText, insertBlock, syncStyle, closePop, setTagOpts };
  }

  return { attach };
})();
