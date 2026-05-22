@echo off
chcp 65001 >nul
start "" "%~dp0..\..\..\莲莲Bot\node_modules\electron\dist\electron.exe" "%~dp0.."
