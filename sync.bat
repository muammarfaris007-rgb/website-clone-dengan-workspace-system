@echo off
rem Sinkron otomatis (Windows): jalankan server lokal dan ambil perubahan dari GitHub tiap 10 detik.
cd /d "%~dp0"
start "Ruang Tulis server" /min python -m http.server 8000
echo Ruang Tulis berjalan di http://localhost:8000
echo Perubahan dari GitHub diambil tiap 10 detik; browser memuat ulang sendiri. Tutup jendela ini untuk berhenti.
start "" http://localhost:8000
:loop
git pull --ff-only -q origin main
if errorlevel 1 echo Gagal mengambil perubahan. Cek pesan di atas.
timeout /t 10 /nobreak >nul
goto loop
