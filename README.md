# website-clone-dengan-workspace-system

Ruang Tulis: dashboard dan workspace untuk surat menyurat dan administrasi, "fokus nulis tanpa ribet format".
Pengguna menulis isi surat sebagai teks polos; kop, nomor, tanggal, tujuan, tanda tangan, dan tata letak diatur otomatis.

## Menjalankan

Tanpa build dan tanpa dependensi selain Python 3.8+ (pustaka bawaan saja).

```bash
python server.py
```

lalu buka http://localhost:8000. Di Windows cukup klik dua kali `sync.bat`.

Saat pertama dijalankan, halaman Masuk meminta Anda membuat **akun admin pertama**.
Perangkat lain di jaringan yang sama (Wi-Fi kampus/rumah) bisa membuka alamat yang
ditampilkan di jendela server, misalnya `http://192.168.1.10:8000`.

### Server dan database

- `server.py` menyajikan halaman dan API, menyimpan data di **SQLite** `data/ruangtulis.db`
  (folder `data/` tidak ikut Git, jadi aman dari sinkron otomatis).
- Akun dengan peran **admin** dan **staf**; kata sandi di-hash (PBKDF2), sesi lewat cookie HttpOnly.
- Surat setiap staf terpisah dan bisa dibuka dari perangkat mana pun setelah masuk.
- Pengaturan admin (pedoman format, jenis surat, kop, penanda tangan, pola nomor) berlaku untuk semua pengguna.
- Nomor surat diambil dari server satu per satu, jadi dua orang tidak akan mendapat nomor yang sama.
- Server menyalakan ulang dirinya sendiri bila `server.py` diperbarui.
- **Cadangkan** `data/ruangtulis.db` secara berkala (salin berkasnya saat server mati).
- Untuk dipasang di internet, jalankan di belakang HTTPS (misalnya reverse proxy).

Tanpa server (dibuka sebagai berkas atau di hosting statis), aplikasi tetap jalan
dengan penyimpanan browser (localStorage) dan admin memakai PIN sederhana.

## Sinkron otomatis dengan GitHub

Agar setiap perubahan yang di-push ke GitHub langsung tampil di komputer Anda:

- macOS/Linux: `./sync.sh`
- Windows: klik dua kali `sync.bat`

Skrip ini menjalankan `server.py` di http://localhost:8000, mengambil perubahan (`git pull`) tiap 10 detik,
dan halaman yang terbuka memuat ulang sendiri ketika ada berkas yang berubah.
Buka aplikasinya lewat http://localhost:8000, bukan dengan klik dua kali `index.html`.

## Fitur

- **Dashboard** (`index.html`): jumlah surat, surat bulan ini, bernomor vs draf, daftar surat dengan
  pencarian dan saringan jenis/status, grafik 6 bulan, tombol *Salin* (surat baru dari surat lama), dan
  **agenda surat keluar** (.csv, bisa dibuka di Excel).
- **Surat baru** dari jenis: Undangan, Permohonan, Pemberitahuan, Keterangan, Tugas, Pengumuman,
  Berita Acara, **Surat Keputusan**, atau Kosong. Kalimat pembuka dan penutup sudah disiapkan.
- **Surat Keputusan (SK)**: judul, nomor, *TENTANG* (pokok keputusan), garis pembatas, lalu konsideran
  (Menimbang, Mengingat, Memperhatikan) dan diktum (KESATU, KEDUA, ...).
- **Blok penetapan** untuk naskah berjudul: *Ditetapkan di* / *Pada Tanggal* dengan titik dua sejajar,
  tanggal Hijriah dan Masehi (huruf H dan M rata ke margin kanan), lalu baris *pihak berwenang* yang
  huruf, ukuran, dan warnanya bisa diatur.
- **1 atau 2 penanda tangan** per jenis surat (misalnya Ketua Umum dan Sekretaris Umum); dengan dua
  penanda tangan, jabatan dan nama keduanya sejajar.
- **Workspace** (`workspace.html`):
  - Panel kiri *Kelengkapan Surat*: nomor, tempat dan tanggal, sifat, lampiran, perihal, kepada,
    penanda tangan (pilih dari daftar admin), tembusan, kop ya/tidak, dan daftar periksa sebelum cetak.
  - Tombol **Ambil nomor**: nomor urut berikutnya sesuai pola admin, misalnya `007/UND/A/VII/2026`
    (`A` internal, `B` eksternal, `VII` = bulan Hijriah Rajab).
  - **Bingkai tabel/gambar** ala Word: semua garis, garis luar, garis dalam, atas & bawah, tanpa garis;
    jenis garis tipis, tebal, ganda, putus-putus.
  - **Lebar kolom tabel**: arahkan kursor ke garis batas kolom di pratinjau (kursor ↔) lalu seret.
  - Editor teks polos dengan toolbar dan pratinjau A4 lengkap dengan kop surat.
  - Dua bentuk: *surat dinas* (nomor/perihal di kiri, tanggal di kanan, Kepada Yth.) dan
    *naskah berjudul* (judul bergaris bawah di tengah, nomor di bawahnya, tanggal di atas tanda tangan).
  - Mode Fokus, simpan otomatis, ekspor ke Word (.doc), PDF (cetak), dan .txt.
- **Pengaturan Format** (tombol *Format*): huruf, ukuran, spasi, perataan, jorok, dan margin per surat.

## Admin

Buka **Admin** di sidebar Dashboard (`admin.html`). Dengan server, hanya akun berperan admin yang bisa masuk
(tanpa server: PIN awal `admin`).

- **Pedoman Format**: pedoman huruf/spasi/margin, pilih satu sebagai *Standar*, dan **kunci format**.
- **Jenis Surat**: nama, kode nomor (UND, KET, ...), bentuk (surat dinas/naskah), judul, perihal dan tujuan bawaan,
  serta isi baku. Ada pratinjau langsung.
- **Kop Surat**: nama instansi per baris (huruf, ukuran, warna, tebal/miring/garis bawah tiap baris), alamat,
  kontak, kota, kode unit, dan **logo kiri dan/atau kanan**. Di pratinjau, seret logo untuk memindahkan
  (kursor ✥) atau seret sudut kanan bawahnya untuk mengubah ukuran (kursor ⤡).
- **Penanda Tangan**: daftar pejabat (Nama Lengkap, Jabatan, NIP/NBM) yang bisa dipilih pengguna.
- **Penomoran**: pola nomor dengan token `{urut}` `{kode}` `{instansi}` (A internal / B eksternal) `{unit}`
  `{bulan}` (bulan Hijriah, angka Romawi) `{bulanM}` (bulan Masehi, Romawi) `{blnH}` `{bln}` `{tahunH}` `{tahun}`,
  jumlah digit, reset tahunan Masehi atau Hijriah, koreksi tanggal Hijriah (±hari), dan nomor terakhir per kode.
- **Pengguna** (dengan server): tambah, ubah, reset kata sandi, ubah peran, atau hapus akun.
- **Keamanan & Data**: ganti kata sandi, buka/tutup pendaftaran mandiri, ekspor/impor pengaturan (.json).

Dokumen skripsi dari versi sebelumnya tetap bisa dibuka (tampil sebagai *Dokumen lama*).
Pengaturan admin versi skripsi diganti bawaan surat; logo dan nama instansi dibawa ke kop surat.

## Cara menulis

Semua markup bisa diketik sendiri atau dibuat lewat **toolbar** di atas editor
(Paragraf/Judul bagian, B I U, daftar, perataan, tabel, gambar, Rincian, Kalimat baku). Pintasan: Ctrl+B, Ctrl+I, Ctrl+U.

> Ekspor Word yang berisi gambar (termasuk logo kop) memakai format MHTML: terbuka di Microsoft Word, tetapi tidak di LibreOffice/Google Docs.

| Ketik | Hasil |
|---|---|
| baris kosong | paragraf baru |
| `Nama : Budi` (spasi sebelum titik dua) | rincian, titik dua otomatis sejajar |
| `- butir` / `1. butir` | daftar |
| `## Peserta` | judul bagian (tebal) |
| `**tebal**` / `*miring*` / `__garis bawah__` | huruf tebal / miring / bergaris bawah |
| `x^2^` / `H~2~O` | pangkat / indeks |
| `> kutipan` | kutipan menjorok |
| `[tengah]` / `[kiri]` / `[rata]` / `[kanan]` di awal paragraf | perataan paragraf |
| `[gambar: keterangan \| id]` | gambar (dibuat lewat tombol gambar / tempel / seret) |
| `[tabel]` diikuti baris `\| a \| b \|` | tabel, baris pertama jadi judul kolom |
| `[tabel: judul \| bingkai: luar \| garis: tebal \| lebar: 10,45,45]` | tabel dengan bingkai dan lebar kolom (%) |
| `[gambar: ket \| id \| bingkai: ganda]` | gambar berbingkai |
| `Menimbang : a. ...` lalu baris `b. ...` | konsideran dengan butir sejajar |

## Struktur

- `server.py`: server, API, dan database SQLite (akun, surat, pengaturan, penghitung nomor)
- `js/store.js`: penyimpanan (server atau localStorage), jenis surat, pengaturan admin, nomor surat
- `js/formatter.js`: mengubah teks polos menjadi surat berformat (kop, nomor, tanda tangan)
- `js/toolbar.js`: toolbar editor
- `js/dashboard.js`, `js/workspace.js`, `js/admin.js`, `js/login.js`: logika halaman
- `css/style.css`, `css/admin.css`: tampilan aplikasi dan halaman A4
