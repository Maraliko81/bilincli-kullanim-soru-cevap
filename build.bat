@echo off
REM Windows'ta derleme: Go (https://go.dev/dl/) kurulu olmalı.
chcp 65001 >nul
cd /d "%~dp0app"
go mod download
go build -trimpath -ldflags "-s -w -H windowsgui" -o ..\BilincliKullanim_SoruCevap.exe .
if errorlevel 1 (
  echo Derleme basarisiz oldu.
  pause
  exit /b 1
)
echo Hazir: BilincliKullanim_SoruCevap.exe
pause
