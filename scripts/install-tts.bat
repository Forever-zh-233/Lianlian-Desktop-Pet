@echo off
chcp 65001 >nul
echo 正在安装 Edge-TTS...
pip install edge-tts
if %errorlevel% equ 0 (
    echo Edge-TTS 安装成功！
) else (
    echo 安装失败，请确认已安装 Python 和 pip
    echo 手动安装：pip install edge-tts
)
pause
