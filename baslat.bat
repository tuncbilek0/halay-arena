@echo off
chcp 65001 >nul
title HalayArena - Gelistirme Modu
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [HATA] Node.js bulunamadi. https://nodejs.org adresinden Node.js 22 LTS veya 24 LTS kurun.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Ilk calistirma: bagimliliklar kuruluyor, birkac dakika surebilir...
  call npm install
  if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu.
    pause
    exit /b 1
  )
)

echo.
echo HalayArena gelistirme modunda baslatiliyor...
echo   Yonetim paneli : http://localhost:3000/admin
echo   Yayin ekrani   : http://localhost:3000/overlay
echo   Kapatmak icin bu pencerede Ctrl+C
echo.
rem Tarayiciyi otomatik acmamak icin: set HALAY_NO_BROWSER=1
if not defined HALAY_NO_BROWSER start "" /b cmd /c "timeout /t 6 /nobreak >nul & start http://localhost:3000/admin"
call npm run dev
pause
