@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 20 or newer from https://nodejs.org first. & pause & exit /b 1)
if not exist "mpv\mpv.exe" (echo Put mpv.exe in the mpv folder first. & pause & exit /b 1)
call npm install || (pause & exit /b 1)
call npm run dist || (pause & exit /b 1)
echo.
echo Done. Your installer and portable exe are in the dist folder.
start "" "%~dp0dist"
pause
