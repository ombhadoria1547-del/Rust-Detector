@echo off
cd /d "%~dp0"
echo Starting Rust detector at http://127.0.0.1:5000
start "" http://127.0.0.1:5000
python web\app.py
