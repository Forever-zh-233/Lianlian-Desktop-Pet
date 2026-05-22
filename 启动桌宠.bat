@echo off
chcp 65001 >nul
setlocal

set "APP_DIR=%~dp0"

REM 优先用本地安装的 Electron
if exist "%APP_DIR%node_modules\.bin\electron.cmd" (
    echo ┌──────────────────────────────┐
    echo │  莲莲桌宠 v2.0               │
    echo │  正在启动...                  │
    echo │  关闭本窗口不会关闭桌宠        │
    echo │  右键点击桌宠托盘图标可退出    │
    echo └──────────────────────────────┘
    start "莲莲桌宠" /B "%APP_DIR%node_modules\.bin\electron.cmd" "%APP_DIR%."
    goto :eof
)

REM 后备：用户显式指定 Electron 路径
if not "%DESKPET_ELECTRON_EXE%"=="" if exist "%DESKPET_ELECTRON_EXE%" (
    start "莲莲桌宠" /B "%DESKPET_ELECTRON_EXE%" "%APP_DIR%"
    goto :eof
)

echo [错误] 未找到 Electron，请先运行 npm install，或设置 DESKPET_ELECTRON_EXE
pause
