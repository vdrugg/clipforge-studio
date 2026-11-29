@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0launcher.ps1" -SetupOnly
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [ERR] Setup exited with code %ERRORLEVEL%.
    pause
)
