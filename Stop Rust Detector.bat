@echo off
rem Stops the Rust detector server that runs in the background.
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*web\serve.py*' -or $_.CommandLine -like '*web\app.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo Rust detector server stopped.
ping -n 3 127.0.0.1 >nul
