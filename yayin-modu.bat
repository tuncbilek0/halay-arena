@echo off
chcp 65001 >nul
title HalayArena - Yayin Modu
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi. https://nodejs.org adresinden Node.js 22 LTS veya 24 LTS kurun.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Bagimliliklar kuruluyor...
  call npm install
  if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu.
    pause
    exit /b 1
  )
)

echo.
echo HalayArena YAYIN MODUNDA derleniyor ve baslatiliyor (tek port: 3000)...
echo   Yonetim paneli : http://localhost:3000/admin
echo   Yayin ekrani   : http://localhost:3000/overlay   (OBS / TikTok LIVE Studio tarayici kaynagi)
echo.
call npm run start
pause
