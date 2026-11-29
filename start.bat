@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher.ps1"
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERR] Launcher exited with code %ERRORLEVEL%.
    pause
)
