param(
    [switch]$SetupOnly,
    [switch]$CheckOnly
)

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = "ClipForge Studio"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RootDir

function Write-Banner {
    Write-Host ""
    Write-Host "  ======================================================" -ForegroundColor DarkGray
    Write-Host "    CLIPFORGE STUDIO  |  Local Shorts / Reels / TikTok" -ForegroundColor Yellow
    Write-Host "  ======================================================" -ForegroundColor DarkGray
    Write-Host ""
}

function Write-Step([string]$Text) {
    Write-Host "  [ .. ] " -ForegroundColor Yellow -NoNewline
    Write-Host $Text -ForegroundColor Gray
}

function Write-Ok([string]$Text) {
    Write-Host "  [ OK ] " -ForegroundColor Green -NoNewline
    Write-Host $Text -ForegroundColor White
}

function Write-Warn([string]$Text) {
    Write-Host "  [WARN] " -ForegroundColor DarkYellow -NoNewline
    Write-Host $Text -ForegroundColor Yellow
}

function Write-Err([string]$Text) {
    Write-Host "  [ERR!] " -ForegroundColor Red -NoNewline
    Write-Host $Text -ForegroundColor Red
}

function Refresh-Path {
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
}

function Ensure-Command {
    param(
        [string]$CmdName,
        [string]$DisplayName,
        [string]$WingetId
    )
    if (Get-Command $CmdName -ErrorAction SilentlyContinue) {
        return $true
    }
    Write-Warn "$DisplayName не найден в PATH. Пробую установить автоматически через winget..."
    if (Get-Command "winget" -ErrorAction SilentlyContinue) {
        winget install --id $WingetId --silent --accept-package-agreements --accept-source-agreements
        Refresh-Path
        if (Get-Command $CmdName -ErrorAction SilentlyContinue) {
            Write-Ok "$DisplayName успешно установлен"
            return $true
        }
    }
    Write-Err "$DisplayName не удалось установить автоматически. Установи вручную и перезапусти start.bat."
    return $false
}

try {
    Write-Banner

    # 1. Check Python
    Write-Step "Проверка Python..."
    if (-not (Ensure-Command -CmdName "python" -DisplayName "Python 3" -WingetId "Python.Python.3.12")) {
        throw "Требуется Python 3.11+ (https://www.python.org/downloads/)"
    }
    $pyVer = (& python --version 2>&1)
    Write-Ok "Python готов ($pyVer)"

    # 2. Check / Create Backend venv
    $BackendDir = Join-Path $RootDir "backend"
    $VenvDir = Join-Path $BackendDir ".venv"
    $VenvPython = Join-Path $VenvDir "Scripts\python.exe"
    $ReqFile = Join-Path $BackendDir "requirements.txt"

    if (-not (Test-Path $VenvPython)) {
        Write-Step "Создание виртуального окружения Python (.venv)..."
        & python -m venv $VenvDir
        if ($LASTEXITCODE -ne 0) { throw "Не удалось создать .venv" }
        Write-Ok "Виртуальное окружение создано"
    } else {
        Write-Ok "Виртуальное окружение (.venv) найдено"
    }

    # 3. Check / Install Backend dependencies
    Write-Step "Проверка зависимостей бэкенда (FastAPI, FFmpeg, yt-dlp, TTS, Gemini)..."
    $depsOk = $true
    & $VenvPython -c "import fastapi, uvicorn, aiosqlite, yt_dlp, imageio_ffmpeg, edge_tts, google.genai, PIL" 2>$null
    if ($LASTEXITCODE -ne 0) { $depsOk = $false }

    if (-not $depsOk -or $SetupOnly) {
        Write-Step "Установка зависимостей Python (это займёт 1-2 минуты при первом запуске)..."
        & $VenvPython -m pip install --upgrade pip --quiet
        & $VenvPython -m pip install -r $ReqFile
        if ($LASTEXITCODE -ne 0) { throw "Ошибка установки Python-пакетов" }
        # Optional faster-whisper (best effort, won't fail on Python 3.15)
        & $VenvPython -m pip install faster-whisper --quiet 2>$null
        Write-Ok "Все зависимости бэкенда установлены"
    } else {
        Write-Ok "Зависимости бэкенда готовы"
    }

    # 4. Check / Build Frontend
    $FrontendDir = Join-Path $RootDir "frontend"
    $DistIndex = Join-Path $FrontendDir "dist\index.html"
    $NodeModules = Join-Path $FrontendDir "node_modules"

    if (-not (Test-Path $DistIndex) -or $SetupOnly) {
        Write-Step "Проверка Node.js для сборки интерфейса..."
        if (-not (Ensure-Command -CmdName "node" -DisplayName "Node.js" -WingetId "OpenJS.NodeJS.LTS")) {
            throw "Требуется Node.js 20+ (https://nodejs.org/)"
        }
        $nodeVer = (& node --version 2>&1)
        Write-Ok "Node.js готов ($nodeVer)"

        Push-Location $FrontendDir
        try {
            if (-not (Test-Path $NodeModules) -or $SetupOnly) {
                Write-Step "Установка пакетов фронтенда (npm install)..."
                & npm.cmd install
                if ($LASTEXITCODE -ne 0) { throw "Ошибка npm install" }
                Write-Ok "Пакеты фронтенда установлены"
            }
            Write-Step "Сборка интерфейса (Vite production build)..."
            & npm.cmd run build
            if ($LASTEXITCODE -ne 0) { throw "Ошибка сборки фронтенда" }
            Write-Ok "Интерфейс собран (frontend/dist)"
        } finally {
            Pop-Location
        }
    } else {
        Write-Ok "Интерфейс уже собран (frontend/dist)"
    }

    # 5. Hardware & Engine Diagnostics
    Write-Step "Диагностика видеокарты, FFmpeg и модулей..."
    Push-Location $BackendDir
    try {
        $diagJson = & $VenvPython -c "import json; from app.config import detect_hardware; print(json.dumps(detect_hardware().to_dict()))"
        $diag = $diagJson | ConvertFrom-Json
        if ($diag.nvenc_available) {
            Write-Ok "GPU: $($diag.gpu_name) -> аппаратный рендер h264_nvenc активен"
        } elseif ($diag.gpu_name) {
            Write-Warn "GPU: $($diag.gpu_name) (NVENC недоступен, используется libx264)"
        } else {
            Write-Ok "Режим кодирования: CPU (libx264) — при переносе на RTX 4070 Ti включится NVENC"
        }
        if ($diag.ffmpeg_path) {
            Write-Ok "FFmpeg: готов"
        } else {
            Write-Err "FFmpeg не найден!"
        }
        if ($diag.ytdlp_available) { Write-Ok "yt-dlp: готов" }
        if ($diag.edge_tts_available) { Write-Ok "TTS движок: готов" }
    } finally {
        Pop-Location
    }

    if ($SetupOnly -or $CheckOnly) {
        Write-Host ""
        Write-Host "  Все компоненты проверены и готовы к работе!" -ForegroundColor Green
        if (-not $CheckOnly) {
            Write-Host "  Теперь запускай start.bat" -ForegroundColor Cyan
            Write-Host ""
            Read-Host "  Нажми Enter для выхода"
        }
        exit 0
    }

    # 6. Start Server & Open Browser when ready
    $Port = 8765
    $Url = "http://127.0.0.1:$Port"
    Write-Host ""
    Write-Host "  ------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host "  Запуск ClipForge Studio: " -ForegroundColor Cyan -NoNewline
    Write-Host $Url -ForegroundColor Green
    Write-Host "  Не закрывай это окно, пока работаешь в студии (Ctrl+C — стоп)" -ForegroundColor DarkGray
    Write-Host "  ------------------------------------------------------" -ForegroundColor DarkGray
    Write-Host ""

    # Background job to open browser right after server responds
    $openJob = Start-Job -ScriptBlock {
        param($TargetUrl)
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Milliseconds 400
            try {
                $r = Invoke-WebRequest -Uri "$TargetUrl/api/system/diagnostics" -UseBasicParsing -TimeoutSec 2
                if ($r.StatusCode -eq 200) {
                    Start-Process $TargetUrl
                    break
                }
            } catch {}
        }
    } -ArgumentList $Url

    Push-Location $BackendDir
    try {
        & $VenvPython -m uvicorn app.main:app --host 127.0.0.1 --port $Port
    } finally {
        Pop-Location
        Remove-Job -Job $openJob -Force -ErrorAction SilentlyContinue
    }
}
catch {
    Write-Host ""
    Write-Err "Запуск прерван с ошибкой:"
    Write-Host "  $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
    Read-Host "  Нажми Enter для закрытия окна"
    exit 1
}
