@echo off
rem Serves this folder to this computer only, and opens it. Close this window to stop.
cd /d "%~dp0"
title Every Noise Explorer
where python >nul 2>nul || (echo Python was not found. Install it from python.org, then try again. & pause & exit /b 1)
start "" /min cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:8765/"
python -I -m http.server 8765 --bind 127.0.0.1
if errorlevel 1 (echo. & echo Port 8765 is already in use. If Every Noise is already running, just use that tab. & pause)
