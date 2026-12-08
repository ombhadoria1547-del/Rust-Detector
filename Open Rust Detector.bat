@echo off
rem Opens the Rust detector website. Starts the server first if it is not already running.
cd /d "%~dp0"
set URL=http://localhost:5000
curl.exe -s -o nul %URL%/api/meta && goto open
echo Starting the Rust detector server...
start "Rust detector server" /min python web\app.py
set /a tries=0
:wait
ping -n 2 127.0.0.1 >nul
curl.exe -s -o nul %URL%/api/meta && goto open
set /a tries+=1
if %tries% lss 60 goto wait
echo The server did not start. Check that Python and the packages in requirements.txt are installed (pip install -r requirements.txt), then run: python web\app.py
pause
exit /b 1
:open
if "%NO_BROWSER%"=="1" (echo Ready at %URL%) else start "" %URL%
exit /b 0
