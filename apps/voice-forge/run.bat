@echo off
title Voice Forge
cd /d "%~dp0"
echo Starting Voice Forge on http://127.0.0.1:3200 ...

if not exist ".venv\Scripts\python.exe" (
    echo Creating Python virtual environment...
    python -m venv .venv
    call .venv\Scripts\python.exe -m pip install --upgrade pip -q
    call .venv\Scripts\python.exe -m pip install -r requirements.txt
)

set HOST=127.0.0.1
set PORT=3200
start "" http://127.0.0.1:3200
call .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 3200
pause

