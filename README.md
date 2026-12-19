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
  Berita Acara, atau Kosong. Kalimat pembuka dan penutup sudah disiapkan.
- **Workspace** (`workspace.html`):
  - Panel kiri *Kelengkapan Surat*: nomor, tempat dan tanggal, sifat, lampiran, perihal, kepada,
    penanda tangan (pilih dari daftar admin), tembusan, kop ya/tidak, dan daftar periksa sebelum cetak.
  - Tombol **Ambil nomor**: nomor urut berikutnya sesuai pola admin, misalnya `007/UND/FT-UPB/XII/2026`.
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
- **Kop Surat**: nama instansi bertingkat, alamat, kontak, logo, kota, dan kode instansi untuk nomor.
- **Penanda Tangan**: daftar pejabat (jabatan, nama, NIP) yang bisa dipilih pengguna.
- **Penomoran**: pola nomor (`{urut}`, `{kode}`, `{instansi}`, `{bulan}`, `{bln}`, `{tahun}`), jumlah digit,
  dan nomor terakhir per kode untuk tahun berjalan (untuk melanjutkan buku agenda yang sudah ada).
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

## Struktur

- `server.py`: server, API, dan database SQLite (akun, surat, pengaturan, penghitung nomor)
- `js/store.js`: penyimpanan (server atau localStorage), jenis surat, pengaturan admin, nomor surat
- `js/formatter.js`: mengubah teks polos menjadi surat berformat (kop, nomor, tanda tangan)
- `js/toolbar.js`: toolbar editor
- `js/dashboard.js`, `js/workspace.js`, `js/admin.js`, `js/login.js`: logika halaman
- `css/style.css`, `css/admin.css`: tampilan aplikasi dan halaman A4
