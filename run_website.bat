@echo off
cd /d "%~dp0"
echo Starting Rust detector at http://localhost:5000
start "" http://localhost:5000
python web\app.py
