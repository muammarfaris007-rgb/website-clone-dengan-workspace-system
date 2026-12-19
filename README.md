# website-clone-dengan-workspace-system

Ruang Tulis: dashboard dan workspace untuk menulis skripsi, "fokus nulis tanpa ribet format".
Pengguna menulis teks polos; format akademik diatur otomatis.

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
- Akun dengan peran **admin** dan **mahasiswa**; kata sandi di-hash (PBKDF2), sesi lewat cookie HttpOnly.
- Dokumen setiap mahasiswa terpisah dan bisa dibuka dari perangkat mana pun setelah masuk.
- Pengaturan admin (pedoman format, templat, sampul) berlaku untuk semua pengguna.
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

- **Dashboard** (`index.html`): statistik kata dan progres, daftar dokumen, grafik aktivitas 7 hari,
  dokumen baru dari templat (Skripsi, Proposal, Laporan Kerja Praktik, Kosong).
- **Workspace** (`workspace.html`): struktur bab, editor teks polos, dan pratinjau A4
  (Times New Roman 12, spasi 1,5, margin 4-3-3-3 cm, halaman sampul).
- Mode Fokus, simpan otomatis, ekspor ke Word (.doc), PDF (cetak), dan .txt.
- **Pengaturan Format** (tombol *Format* di workspace): jenis dan ukuran huruf, ukuran judul bab,
  spasi baris, perataan, jorok paragraf, jarak antarparagraf, dan margin. Disimpan per dokumen,
  berlaku untuk pratinjau, PDF, dan Word. Ada preset (standar skripsi, margin 4-4-3-3, spasi 2, dll.)
  dan pilihan untuk menjadikannya format bawaan dokumen baru.

## Admin

Buka **Admin** di sidebar Dashboard (`admin.html`). Dengan server, hanya akun berperan admin yang bisa masuk
(tanpa server: PIN awal `admin`).

- **Pedoman Format**: buat, ubah, duplikat, atau hapus pedoman (huruf, spasi, margin, dll.), pilih satu sebagai
  *Standar* untuk dokumen baru, dan **kunci format** agar mahasiswa tidak bisa mengubahnya. Tombol
  *Terapkan ke semua dokumen* menimpa format dokumen yang sudah ada.
- **Templat Dokumen**: atur jenis dokumen dan struktur bab/subbab yang muncul saat membuat dokumen baru.
- **Sampul & Institusi**: nama universitas, fakultas, dan logo di halaman sampul.
- **Pengguna** (dengan server): tambah, ubah, reset kata sandi, ubah peran, atau hapus akun; lihat jumlah
  dokumen dan kapan terakhir menulis.
- **Keamanan & Data**: ganti kata sandi, buka/tutup pendaftaran mandiri mahasiswa, ekspor/impor pengaturan (.json).

Dokumen dan pengaturan yang dibuat sebelum memakai server bisa dipindahkan ke server lewat tombol
*Pindahkan* yang muncul di Dashboard dan Admin.

## Cara menulis

Semua markup bisa diketik sendiri atau dibuat lewat **toolbar** di atas editor (Paragraf/Subbab, B I U, daftar, perataan, tabel, gambar, Σ). Pintasan: Ctrl+B, Ctrl+I, Ctrl+U.

> Ekspor Word yang berisi foto memakai format MHTML: terbuka di Microsoft Word, tetapi tidak di LibreOffice/Google Docs.

| Ketik | Hasil |
|---|---|
| `## Judul` / `### Judul` | Subbab bernomor 1.1 / 1.1.1 |
| baris kosong | paragraf baru |
| `- butir` / `1. butir` | daftar |
| `**tebal**` / `*miring*` / `__garis bawah__` | huruf tebal / miring / bergaris bawah |
| `x^2^` / `H~2~O` | pangkat / indeks |
| `> kutipan` | kutipan blok |
| `[tengah]` / `[kiri]` / `[rata]` / `[kanan]` di awal paragraf | perataan paragraf |
| `[rumus: E = mc^2^]` | persamaan bernomor (1.1) |
| `[gambar: keterangan]` | Gambar 1.1 (kotak kosong) |
| `[gambar: keterangan \| id]` | Gambar 1.1 dengan foto asli (dibuat lewat tombol gambar / tempel / seret) |
| `[tabel: keterangan]` diikuti baris `\| a \| b \|` | Tabel 1.1 |
| `[@kunci]` / `[@kunci, 12]` | sitasi, Daftar Pustaka otomatis |

## Struktur

- `js/store.js`: penyimpanan (localStorage), templat, hitung kata dan progres
- `js/formatter.js`: mengubah teks polos menjadi HTML berformat akademik
- `js/dashboard.js`, `js/workspace.js`: logika halaman
- `css/style.css`: tampilan aplikasi dan halaman A4

Data tersimpan di localStorage browser; belum ada login atau server.
