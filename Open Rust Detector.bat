@echo off
rem Opens the Rust detector website. Starts the server in the background first if it is not already running.
cd /d "%~dp0"
set URL=http://127.0.0.1:5000
curl.exe -s -o nul %URL%/api/meta && goto open
echo Starting the Rust detector server in the background...
start "" pythonw web\serve.py
set /a tries=0
:wait
ping -n 2 127.0.0.1 >nul
curl.exe -s -o nul %URL%/api/meta && goto open
set /a tries+=1
if %tries% lss 60 goto wait
echo The server did not start. Check reports\web.log, and that the packages are installed: pip install -r requirements.txt
pause
exit /b 1
:open
if "%NO_BROWSER%"=="1" (echo Ready at %URL%) else start "" %URL%
exit /b 0
