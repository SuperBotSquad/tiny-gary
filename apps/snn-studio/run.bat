@echo off
title SNN Studio
cd /d "%~dp0"
echo Starting SNN Studio on http://127.0.0.1:3100 ...
if not exist node_modules (
    echo Installing dependencies...
    call npm install --no-audit --no-fund
)
if not exist .env (
    echo Creating local settings...
    call node first-run.mjs
)
rem Every start: bring the database and its client up to date with the code (needed after an update).
rem Adds what is new; never removes data.
echo Checking database...
call npx prisma db push
call npm run dev
pause
