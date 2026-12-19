@echo off
rem Sinkron otomatis (Windows): jalankan server lokal dan ambil perubahan dari GitHub tiap 10 detik.
title Ruang Tulis - sinkron otomatis
rem Jalankan salinan file ini dari folder sementara, supaya git pull aman memperbarui sync.bat
if not "%~1"=="--jalan" (
  copy /y "%~f0" "%TEMP%\ruangtulis-sync.bat" >nul
  call "%TEMP%\ruangtulis-sync.bat" --jalan "%~dp0."
  exit /b
)
cd /d "%~2"

where git >nul 2>nul
if errorlevel 1 (
  echo Git belum terpasang. Unduh dari https://git-scm.com/download/win lalu jalankan lagi file ini.
  pause
  exit /b 1
)

git remote get-url origin >nul 2>nul
if errorlevel 1 (
  echo Folder ini belum terhubung ke GitHub ^(bukan hasil git clone, misalnya dari download ZIP^).
  echo Sinkron otomatis hanya bisa berjalan di folder hasil git clone. Buka Git Bash lalu jalankan:
  echo.
  echo   git clone https://github.com/muammarfaris007-rgb/website-clone-dengan-workspace-system.git
  echo.
  echo Lalu jalankan sync.bat dari folder website-clone-dengan-workspace-system yang baru.
  pause
  exit /b 1
)

set "PY="
py -3 --version >nul 2>nul && set "PY=py -3"
if not defined PY python --version >nul 2>nul && set "PY=python"
if not defined PY (
  echo Python belum terpasang. Unduh dari https://www.python.org/downloads/ ^(centang "Add python.exe to PATH"^) lalu jalankan lagi file ini.
  pause
  exit /b 1
)

start "Ruang Tulis server" %PY% server.py --port 8000
timeout /t 2 /nobreak >nul
echo Ruang Tulis berjalan di http://localhost:8000
echo Perubahan dari GitHub diambil tiap 10 detik; browser memuat ulang sendiri.
echo Jendela "Ruang Tulis server" menampilkan alamat untuk perangkat lain di jaringan yang sama.
echo Biarkan kedua jendela terbuka. Tutup keduanya untuk berhenti.
echo.
start "" http://localhost:8000

:loop
for /f %%i in ('git rev-parse HEAD') do set "OLD=%%i"
git pull --ff-only -q origin main
if errorlevel 1 (
  echo [%time:~0,8%] Gagal mengambil perubahan. Lihat pesan di atas.
) else (
  for /f %%i in ('git rev-parse HEAD') do if not "%%i"=="%OLD%" echo [%time:~0,8%] Diperbarui ke versi terbaru.
)
timeout /t 10 /nobreak >nul
goto loop
