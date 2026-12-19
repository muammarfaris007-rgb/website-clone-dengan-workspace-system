# website-clone-dengan-workspace-system

Ruang Tulis: dashboard dan workspace untuk menulis skripsi, "fokus nulis tanpa ribet format".
Pengguna menulis teks polos; format akademik diatur otomatis.

## Menjalankan

Tanpa build dan tanpa dependensi. Buka `index.html` di browser, atau sajikan foldernya:

```bash
python3 -m http.server 8000
```

lalu buka http://localhost:8000.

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

## Cara menulis

| Ketik | Hasil |
|---|---|
| `## Judul` / `### Judul` | Subbab bernomor 1.1 / 1.1.1 |
| baris kosong | paragraf baru |
| `- butir` / `1. butir` | daftar |
| `**tebal**` / `*miring*` | huruf tebal / miring |
| `[gambar: keterangan]` | Gambar 1.1 |
| `[tabel: keterangan]` diikuti baris `\| a \| b \|` | Tabel 1.1 |
| `[@kunci]` / `[@kunci, 12]` | sitasi, Daftar Pustaka otomatis |

## Struktur

- `js/store.js`: penyimpanan (localStorage), templat, hitung kata dan progres
- `js/formatter.js`: mengubah teks polos menjadi HTML berformat akademik
- `js/dashboard.js`, `js/workspace.js`: logika halaman
- `css/style.css`: tampilan aplikasi dan halaman A4

Data tersimpan di localStorage browser; belum ada login atau server.
