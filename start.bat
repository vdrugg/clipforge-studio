@echo off
chcp 65001 >nul
title ClipForge Studio
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
    echo Окружение не установлено. Запускаю setup.bat...
    call setup.bat
)

if not exist "frontend\dist\index.html" (
    echo Сборка фронтенда...
    cd frontend
    call npm.cmd run build
    cd ..
)

echo Запуск ClipForge Studio на http://127.0.0.1:8765 ...
start "" http://127.0.0.1:8765
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8765
pause
