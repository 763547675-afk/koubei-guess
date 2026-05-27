@echo off
chcp 65001 >nul
title 口碑竞猜游戏 - 本地服务器
echo ================================
echo   口碑竞猜游戏 - 启动中...
echo ================================
echo.
cd /d "%~dp0"
node src/app.js
pause
