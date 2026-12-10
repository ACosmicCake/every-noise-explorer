@echo off
rem Serves this folder to this computer only, and opens it. Close this window to stop.
cd /d "%~dp0"
title Every Noise Explorer
where python >nul 2>nul || (echo Python was not found. Install it from python.org, then try again. & pause & exit /b 1)
start "" /min cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:8765/"
rem scripts\serve.py: the same as python -m http.server, plus the one address RYM mode's Fetch from RYM button uses
python -I scripts\serve.py
if errorlevel 1 (echo. & pause)
