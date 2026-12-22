@echo off
rem Double-click to start the app and open it in the browser. Close this window to stop the app.
title Mock exams
cd /d "%~dp0"
set "URL=http://localhost:3000"
where npm >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org and try again. & pause & exit /b 1)
if not exist node_modules (echo The app is not set up yet. Follow "Start" in README.md first. & pause & exit /b 1)

rem Already running: only open the browser. Another program on the port: say so.
powershell -NoProfile -Command "try { $r = Invoke-WebRequest '%URL%' -UseBasicParsing -TimeoutSec 20; if ($r.Content -match 'Mock exams') { exit 10 } else { exit 11 } } catch { if ($_.Exception.Response) { exit 11 } else { exit 0 } }"
if %errorlevel%==10 (start "" "%URL%" & exit /b 0)
if %errorlevel%==11 (echo Another program is using port 3000. Close it and try again. & pause & exit /b 1)

echo Starting the app. The browser opens when it is ready.
echo Keep this window open while you use the app. Close it to stop the app.
echo.
start "" /b powershell -NoProfile -Command "for ($i = 0; $i -lt 90; $i++) { try { $null = Invoke-WebRequest '%URL%' -UseBasicParsing -TimeoutSec 20; Start-Process '%URL%'; break } catch { Start-Sleep 1 } }"
call npm run dev
echo.
echo The app has stopped.
pause
