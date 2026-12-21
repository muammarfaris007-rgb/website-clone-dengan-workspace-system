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

- **Tiga unit, masing-masing dengan kop surat dan administrasinya sendiri**: **BPL** (Badan Pengelola Latihan),
  **Bidang PA**, dan **Komisariat**. Pilih unit di Dashboard (tombol *Unit*). Buku agenda, Nomor terakhir, dan
  unduhan agenda hanya berisi surat unit itu, dan surat baru memakai kop surat, penanda tangan, serta penomoran
  (pola, kode internal/eksternal, nomor urut) unit itu. Nomor urut tiap unit terpisah, jadi Surat Tugas BPL dan
  Surat Tugas Komisariat sama-sama mulai dari 001. Pedoman format dan jenis surat dipakai bersama oleh ketiga
  unit. Workspace menampilkan nama unit surat di kiri atas. Kop dan penanda tangan Bidang PA serta Komisariat
  awalnya salinan dari BPL; ubah lewat Admin → Kop Surat / Penanda Tangan / Penomoran setelah memilih unitnya.

- **Dashboard** (`index.html`), langsung ke pekerjaan:
  - *Perlu diselesaikan*: draf yang belum bernomor (dan yang masih berisi titik-titik), tombol *Lanjutkan*.
  - *Buku agenda*: nomor, tanggal Masehi + Hijriah, perihal (jenis dan tujuan), penanda tangan, status.
    Kolom bisa diurutkan; saringan jenis, status, dan periode (bulan ini, tahun Hijriah, per bulan);
    jumlah di bawah tabel selalu mengikuti saringan. *Salin* membuat surat baru dari surat lama.
  - **Unduh agenda** (.csv untuk Excel) mengikuti saringan yang aktif, lengkap dengan tanggal Hijriah.
  - *Nomor terakhir* per kode untuk tahun penomoran berjalan dan *Surat per bulan*; klik barisnya untuk menyaring.
  - *Buat cepat*: tiga jenis surat yang paling sering dipakai. Pintasan: `/` cari, `N` surat baru.
- **Surat baru** dari jenis: Undangan, Permohonan, Pemberitahuan, Keterangan, Tugas, **Mandat**, Pengumuman,
  Berita Acara, **Surat Keputusan**, atau Kosong. Kalimat pembuka dan penutup sudah disiapkan.
- **Spasi baris baku 1,15** untuk seluruh surat dan lampiran; kop surat, tempat dan tanggal surat, serta penanda tangan
  dan jabatannya spasi 1. Spasi baris tidak bisa diubah (jarak sebelum dan sesudah paragraf tetap bisa).
- **Surat dinas bersalam** (Surat Undangan, Surat Permohonan, dan Surat Pemberitahuan; bisa dipilih untuk jenis lain di Admin → Jenis Surat → Bentuk):
  Nomor, Lamp, dan Perihal rata margin kiri dengan titik dua sejajar (tanpa Sifat); *Kepada Yth.* di kanan, sebaris
  dengan Perihal. Di bawahnya *Assalamu'alaikum Wr. Wb.*, isi surat, *Billahittaufiq Wal Hidayah*, dan
  *Wassalamu'alaikum Wr. Wb.*, semuanya mulai sejajar titik dua (salam dicetak tebal miring dan bisa diubah admin).
  Nama/jabatan tujuan tebal, *Tempat* tebal bergaris bawah; rincian (Hari/Tanggal, Waktu, ...) sejajar salam.
  Antara *Kepada Yth.* dan salam pembuka ada baris kosong sebanyak yang diatur admin (bawaan Surat Undangan: 5 baris).
  Lalu tempat dan tanggal surat (Hijriah bergaris bawah di atas Masehi, H dan M rata margin kanan), pihak berwenang, dan tanda tangan, dengan huruf depan sejajar *Kepada Yth.*
- **Surat Tugas, Surat Keterangan, Surat Mandat, dan Berita Acara**: rincian `Nama : ...`, `Jabatan : ...`, `Keperluan : ...` mulai
  sejajar kalimat pembuka (tanpa jorok) dengan titik dua lurus, juga antarblok rincian. Tempat dan tanggal surat seperti
  Surat Undangan (kota sebaris tanggal Hijriah, Masehi di bawahnya), bukan *Ditetapkan di / Pada Tanggal*.
- **Surat Keputusan (SK)**: judul, nomor, *TENTANG* (pokok keputusan), garis pembatas, lalu konsideran
  (Menimbang, Mengingat, Memperhatikan) dan diktum (KESATU, KEDUA, ...). Titik dua *Menetapkan* dan diktum
  sejajar dengan titik dua konsideran di atasnya, meski diselingi baris *MEMUTUSKAN* (juga di file Word).
- **Blok penetapan** untuk naskah berjudul: *Ditetapkan di* / *Pada Tanggal* dengan titik dua sejajar,
  tanggal Hijriah dan Masehi (huruf H dan M rata ke margin kanan), lalu baris *pihak berwenang* yang
  huruf, ukuran, dan warnanya bisa diatur.
- **1 atau 2 penanda tangan** per jenis surat (misalnya Ketua Umum dan Sekretaris Umum); dengan dua
  penanda tangan, jabatan dan nama keduanya sejajar. Blok kanan (Ditetapkan di, Pada Tanggal, pihak berwenang,
  penanda tangan kanan) mulai 9,8 cm dari margin kiri, penanda tangan kiri rata margin kiri; keduanya bisa diubah admin.
- **Tanda tangan dan stempel**: admin memilih per jenis surat apakah dibubuhkan (gambar dari tab Penanda Tangan
  dan Kop Surat). Di pratinjau workspace, seret untuk memindahkan dan tarik sudut kanan bawah untuk mengubah ukuran.
  Latar putih hasil pindai dibuat transparan otomatis.
- **Lampiran baku**: format halaman lampiran diatur admin per jenis surat (Admin → Jenis Surat → Lampiran).
  Di workspace hanya bagian bertanda `....` yang diisi, lewat tombol **Isi lampiran** di atas kotak tulis (angka merah =
  bagian yang belum diisi) atau dengan mengeklik bagian berwarna kuning di pratinjau. Bagian yang dikosongkan tetap
  dicetak titik-titik. Kepala lampiran satu baris, rata kiri-kanan dan tebal, ditulis Kapital Tiap Kata
  (singkatan seperti `(MOT)`, `(LK II)`, `HMI` tetap huruf besar):
  `Lampiran : {judul naskah} Nomor: {nomor surat} Tentang {Tentang}`.
- **HP dan tablet**: di layar sempit workspace menampilkan tombol **Tulis | Pratinjau** (tulis dan pratinjau tidak muat
  berdampingan), dan Buku agenda di dashboard tampil sebagai kartu per surat.
- **Aksesibilitas**: jendela (Data Surat, Format, dan lainnya) bisa dipakai penuh dengan keyboard: fokus masuk ke jendela,
  Tab berputar di dalamnya, Esc menutup, dan fokus kembali ke tombol pembuka. Kolom wajib yang kosong diberi pesan merah
  di bawahnya. Pesan status dibacakan pembaca layar, tombol minimal 24 × 24 px, teks antarmuka minimal 12 px, dan
  animasi dimatikan bila perangkat memakai pengaturan *kurangi gerak*.
- **Huruf**: seluruh surat memakai **Tahoma**. Hanya baris nama instansi di kop surat yang hurufnya bisa dipilih
  (Admin → Kop Surat).
- **Workspace** (`workspace.html`):
  - Hanya kotak tulis dan pratinjau. Tombol **Data Surat** (Ctrl+Shift+D) membuka isian yang berbeda tiap surat:
    nomor, kode instansi, tempat, tanggal, perihal, Kepada Yth., judul naskah, dan daftar periksa sebelum cetak.
    Angka merah pada tombol = bagian yang belum lengkap.
  - Sifat, baris Lampiran, tembusan, kop, penanda tangan, tanda tangan, dan stempel diatur admin per jenis surat
    dan dipasang ulang setiap kali surat dibuka, jadi selalu mengikuti pengaturan admin terbaru.
  - Tombol **Ambil nomor**: nomor urut berikutnya sesuai pola admin, misalnya `007/B/UND/VII/1448` (SK: `007/SK/A/VII/1448`)
    (`A` internal, `B` eksternal, `VII` = bulan Hijriah Rajab, `1448` = tahun Hijriah).
  - **Ikon warna, ukuran, dan jarak paragraf** (sebelum dan sesudah paragraf) di toolbar isi surat
    dan di jendela Data Surat (untuk kelengkapan surat). Blok teks dulu untuk mengubah teks terpilih saja
    (hasilnya `[gaya ukuran=14; warna=#c00000]teks[/gaya]`).
  - **Tombol perataan** (kiri, tengah, kiri-kanan) berlaku untuk paragraf, judul bagian, dan **sel tabel**:
    kursor di satu sel = sel itu; blok beberapa sel = semua sel terpilih; kursor di baris `[tabel]` = seluruh tabel.
    Rincian (`Nama : ...`) dan konsideran SK mengikuti tata letak surat, jadi tidak diubah tombol ini.
  - **Bingkai tabel/gambar** ala Word: semua garis, garis luar, garis dalam, atas & bawah, tanpa garis;
    jenis garis tipis, tebal, ganda, putus-putus.
  - **Lebar kolom tabel**: arahkan kursor ke garis batas kolom di pratinjau (kursor ↔) lalu seret.
  - Editor teks polos dengan toolbar dan pratinjau A4 lengkap dengan kop surat.
  - Dua bentuk: *surat dinas* (nomor/perihal di kiri, tanggal di kanan, Kepada Yth.) dan
    *naskah berjudul* (judul bergaris bawah di tengah, nomor di bawahnya, tanggal di atas tanda tangan).
  - Garis merah putus-putus di pratinjau = awal halaman berikutnya, berlabel *Halaman N · kop diulang*.
  - **Kop diulang di setiap halaman**: bila surat lebih dari satu halaman, kop (tanpa Lafaz Bismillah) ikut tercetak
    di halaman 2 dan seterusnya, termasuk halaman lampiran. Berlaku di PDF dan Word (kop jadi kepala halaman Word).
  - Mode Fokus, simpan otomatis, ekspor ke **Word (.docx)**, PDF (cetak), dan .txt.
    - Word: file .docx asli yang dibaca dari tata letak pratinjau (lebar kolom, jarak, huruf, garis, logo,
      tanda tangan, stempel), bisa dibuka di Word, LibreOffice, dan Google Docs.
    - PDF: kertas A4 penuh tanpa margin printer; margin surat diulang di setiap halaman sehingga tidak ada yang terpotong.
  - Pintasan: Ctrl+B/I/U, Ctrl+Z/Y, Ctrl+S simpan, Ctrl+P PDF, Ctrl+Shift+F mode fokus, Ctrl+Shift+D Data Surat, Esc.
- **Perubahan admin langsung terlihat di workspace**, juga pada surat yang sedang terbuka (mode server: saat jendela
  kembali aktif dan tiap 15 detik): kelengkapan surat, tata letak, pedoman format jenisnya, serta isi baku, Kepada
  bawaan selama penulis belum mengubahnya, dan lampiran baku (selalu mengikuti admin). Format surat yang diubah sendiri lewat tombol *Format*
  tetap dipakai; *Kembalikan ke pedoman* membuatnya mengikuti admin lagi.
- **Pengaturan Format** (tombol *Format*): ukuran kertas (A4 21 × 29,7 cm, F4 21 × 33 cm, atau Legal 22 × 36 cm), ukuran huruf, perataan, jorok, jarak paragraf, dan margin per surat (spasi baris tetap 1,15). Ukuran kertas ikut ke pratinjau, PDF, dan Word.

## Admin

Buka **Admin** di sidebar Dashboard (`admin.html`). Dengan server, hanya akun berperan admin yang bisa masuk
(tanpa server: PIN awal `admin`).

- **Pedoman Format**: pedoman per kelompok jenis surat, yaitu *Format Surat Undangan* (Undangan, Permohonan,
  Pemberitahuan), *Format Surat Mandat* (Mandat, Tugas, Keterangan, Berita Acara), *Format Surat Keputusan*, dan
  *Format Surat Umum* (Pengumuman, Surat Kosong, dan jenis tanpa pedoman sendiri; berlabel *Standar*). Isinya kertas,
  margin, ukuran huruf, perataan, jorok, dan jarak paragraf (huruf selalu Tahoma, spasi baris 1,15). Tiap kartu
  menunjukkan jenis surat yang memakainya; *Terapkan ke surat jenis ini* menimpa format surat yang sudah ada dari
  jenis-jenis itu. Ada juga **kunci format**.
- **Daftar jenis surat**: tombol ✕ di tiap kartu untuk menghapus jenis surat (surat yang sudah dibuat tidak berubah).
- **Jenis Surat**: pilih kartu jenis surat, lalu atur lewat lima bagian: **Umum** (nama, kode nomor, keterangan,
  bentuk, kop, sifat, kode instansi, pedoman format), **Isi surat** (judul/Tentang, perihal, Kepada, salam, isi baku, tembusan),
  **Tanda tangan** (jumlah, pejabat, letak jabatan, gambar tanda tangan/stempel, pihak berwenang), **Tata letak**
  (blok kanan, spasi isi, jarak naskah), dan **Lampiran**. Saat Simpan, kolom wajib yang kosong langsung dibukakan
  bagiannya. Judul naskah dan *Tentang* (pokok keputusan) diatur per baris: ukuran, warna, tebal/miring. Ada pratinjau langsung.
  - **Jarak antarbagian naskah** (pt, khusus naskah berjudul). Bawaan: Bismillah 6 pt dari garis kop, judul 6 pt dari
    Bismillah, nomor 6 pt dari judul, TENTANG 8 pt dari nomor, garis 6 pt dari Tentang, isi surat 6 pt dari garis.
  - **Letak blok kanan dan tanda tangan** (cm): posisi blok kanan (Kepada Yth. pada surat bersalam, tanggal, pihak
    berwenang, penanda tangan kanan), jorok penanda tangan kiri, tinggi ruang tanda tangan. Geser dengan tombol
    ← 1 cm / ← 0,5 / 0,5 → / 1 cm → atau seret blok kanan langsung di pratinjau. Blok kanan selalu tepat di posisi
    yang diatur. Nama kota selalu sebaris dengan tanggal Hijriah, dengan skema yang menyesuaikan panjang teks:
    (1) nama kota lengkap bila muat, (2) disingkat (Kabupaten → Kab., Kecamatan → Kec., Provinsi → Prov., ...) bila
    muat, (3) bila tetap tidak muat, hanya baris tanggal yang mulai lebih kiri secukupnya (H dan M tetap di margin
    kanan). Panel Atur langsung memberi tahu skema yang sedang dipakai.
  - **Atur langsung** di atas pratinjau Jenis Surat: tombol − / + untuk blok kanan serta jarak sebelum dan
    sesudah paragraf, dengan tombol Simpan yang muncul saat ada perubahan.
  - **Jarak paragraf isi surat** per jenis: sebelum dan sesudah paragraf (kosong = ikut pedoman format jenis itu).
  - **Kelengkapan surat** (tersebar di Umum dan Tanda tangan): jumlah dan pilihan penanda tangan, letak jabatan, sifat,
    kop ya/tidak, bubuhkan tanda tangan dan/atau stempel, tembusan.
  - **Toolbar format seperti di workspace** di setiap kolom teks admin. *Isi baku* dan *isi lampiran* punya toolbar
    lengkap (Paragraf, B I U, huruf/warna/ukuran/spasi, daftar, perataan, tabel, bingkai, gambar, Rincian, Kalimat baku);
    gaya isi surat dan gambar yang disisipkan ikut tersimpan di jenis surat dan terbawa ke surat baru.
    Kolom satu baris (perihal, Kepada Yth., tembusan, alamat dan kontak kop, jabatan) memunculkan toolbar kecil
    (B I U, huruf, warna, ukuran, spasi) saat diklik.
  - **Lampiran (baku)**: centang *Jenis surat ini memakai halaman lampiran*, lalu atur **kalimat kepala lampiran**
    (bawaan `{judul} Nomor: {nomor} Tentang {tentang}`; kode lain: `{tanggal}`), tebal atau tidak, jorok dari margin
    kiri, tulisan baris *Lampiran* per baris (mis. `1 (satu) berkas`), dan **isi lampiran** (boleh berisi tabel dan
    rincian). Tulis `....` di bagian yang boleh diisi penulis; bagian lain tidak bisa diubah di workspace.
  - **Isi surat → Rincian sejajar kalimat pembuka** dan **Tata letak → Tempat dan tanggal surat** (*Ditetapkan di /
    Pada Tanggal* atau *Kota, tanggal Hijriah/Masehi* seperti Surat Undangan), serta **Baris kosong antara Kepada Yth.
    dan salam pembuka** untuk surat bersalam.
- Panel **Pratinjau** di setiap halaman admin ikut terlihat saat halaman digulir, bisa digulir sendiri,
  dan tombol **Perbesar** membukanya dalam ukuran besar.
- Tampilan admin: satu baris menu bagian berikon, judul dan keterangan tiap bagian, daftar pedoman/jenis surat
  berupa kartu di atas formulir, dan tombol Simpan yang selalu terlihat di bawah formulir.
- **Unit** (di tab Kop Surat, Penanda Tangan, dan Penomoran): pilih BPL, Bidang PA, atau Komisariat, lalu atur
  kop, penanda tangan, dan penomoran unit itu. Nomor terakhir di tab Penomoran juga per unit.
- **Kop Surat**: nama instansi per baris (huruf, ukuran, warna, tebal/miring/garis bawah tiap baris), alamat,
  kontak, kota, kode unit, dan **logo kiri dan/atau kanan**. Di pratinjau, seret logo untuk memindahkan
  (kursor ✥) atau seret sudut kanan bawahnya untuk mengubah ukuran (kursor ⤡).
  - **Format Gambar** tiap logo: tata letak teks (*Sejajar teks, Persegi, Rapat, Menembus, Atas dan bawah,
    Di belakang teks, Di depan teks*), tinggi dan lebar dengan kunci rasio, pangkas (crop) tiap sisi, dan posisi.
    Bawaannya *Di depan teks*, jadi nama instansi bertingkat tidak bergeser.
  - **Stempel instansi**: gambar stempel yang bisa dibubuhkan pengguna di workspace.
  - **Lafaz Bismillah** di bawah garis kop: kaligrafi bawaan (font Amiri, lisensi OFL, di `fonts/`) dengan
    ukuran yang bisa diatur, atau gambar unggahan sendiri.
- **Penanda Tangan**: daftar pejabat (Nama Lengkap, Jabatan, gambar tanda tangan) yang bisa dipilih pengguna.
  Tidak ada NIP/NBM/NIDN di penanda tangan, akun pengguna, maupun hasil cetak.
- **Penomoran**: pola nomor dengan token `{urut}` `{kode}` `{instansi}` (A internal / B eksternal) `{unit}`
  `{bulan}` (bulan Hijriah, Romawi) `{tahun}` (tahun Hijriah, mis. 1448) `{bulanM}` (bulan Masehi, Romawi)
  `{tahunM}` (tahun Masehi) `{blnH}` `{bln}`, jumlah digit, reset tahunan (bawaan: tahun Hijriah),
  koreksi tanggal Hijriah (±hari), dan nomor terakhir per kode. **Pola umum** `{urut}/{instansi}/{kode}/{bulan}/{tahun}`
  dipakai semua jenis, kecuali yang diberi **pola khusus**: bawaannya Surat Keputusan `{urut}/{kode}/{instansi}/{bulan}/{tahun}`.
- **Pengguna** (dengan server): nama, unit kerja, dan peran; tambah, ubah, reset kata sandi, ubah peran, atau hapus akun.
- **Keamanan & Data**: ganti kata sandi, buka/tutup pendaftaran mandiri, ekspor/impor pengaturan (.json).

Dokumen skripsi dari versi sebelumnya tetap bisa dibuka (tampil sebagai *Dokumen lama*).
Pengaturan admin versi skripsi diganti bawaan surat; logo dan nama instansi dibawa ke kop surat.

## Cara menulis

Semua markup bisa diketik sendiri atau dibuat lewat **toolbar** di atas editor
(Paragraf/Judul bagian, B I U, daftar, perataan, tabel, gambar, Rincian, Kalimat baku). Pintasan: Ctrl+B, Ctrl+I, Ctrl+U.

| Ketik | Hasil |
|---|---|
| baris kosong | paragraf baru |
| `Nama : Budi` atau `Nama: Budi` | rincian, titik dua otomatis sejajar (juga antarblok) |
| `- butir` / `1. butir` | daftar |
| `## Peserta` | judul bagian (tebal) |
| `**tebal**` / `*miring*` / `__garis bawah__` | huruf tebal / miring / bergaris bawah |
| `x^2^` / `H~2~O` | pangkat / indeks |
| `> kutipan` | kutipan menjorok |
| `[tengah]` / `[kiri]` / `[rata]` / `[kanan]` di awal paragraf | perataan paragraf |
| `## [tengah] Judul` / `\| [tengah] isi \|` | perataan judul bagian / sel tabel |
| `[gambar: keterangan \| id]` | gambar (dibuat lewat tombol gambar / tempel / seret) |
| `[tabel]` diikuti baris `\| a \| b \|` | tabel, baris pertama jadi judul kolom (baris `\|` tanpa `[tabel]` juga jadi tabel) |
| tempel tabel dari Word/Excel | otomatis jadi `[tabel]`. Teks biasa yang memakai tab (mis. `Menetapkan⇥:⇥1.`) ditempel dengan spasi, bukan tabel |
| `[tabel: judul \| bingkai: luar \| garis: tebal \| lebar: 10,45,45]` | tabel dengan bingkai dan lebar kolom (%) |
| `[gambar: ket \| id \| bingkai: ganda]` | gambar berbingkai |
| `Menimbang : a. ...` lalu baris `b. ...` | konsideran dengan butir sejajar |

## Struktur

- `server.py`: server, API, dan database SQLite (akun, surat, pengaturan, penghitung nomor)
- `js/store.js`: penyimpanan (server atau localStorage), jenis surat, pengaturan admin, nomor surat
- `js/formatter.js`: mengubah teks polos menjadi surat berformat (kop, nomor, tanda tangan)
- `js/toolbar.js`: toolbar editor; `js/stylebar.js`: ikon warna, ukuran, jarak paragraf
- `js/ui.js`: perilaku bersama semua halaman: fokus keyboard di jendela, pesan status untuk pembaca layar, pesan kolom wajib
- `js/docx.js`: ekspor Word (.docx) dari tata letak pratinjau
- `js/dashboard.js`, `js/workspace.js`, `js/admin.js`, `js/login.js`: logika halaman
- `css/style.css`, `css/admin.css`: tampilan aplikasi dan halaman A4
