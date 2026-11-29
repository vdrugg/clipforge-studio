@echo off
chcp 65001 >nul
echo === ClipForge Studio: Установка окружения ===
cd /d "%~dp0"

echo [1/3] Создание Python venv и установка зависимостей бэкенда...
cd backend
if not exist ".venv" (
    python -m venv .venv
)
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

echo [2/3] Опциональная установка faster-whisper (если поддерживается версией Python)...
.\.venv\Scripts\python.exe -m pip install faster-whisper 2>nul

echo [3/3] Сборка фронтенда...
cd ..\frontend
call npm.cmd install
call npm.cmd run build

echo.
echo Готово! Запускай студию через start.bat
pause
