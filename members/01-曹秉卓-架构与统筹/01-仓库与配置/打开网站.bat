@echo off
chcp 65001 >nul
cd /d "%~dp0share-admin"

if not exist "home.html" (
  echo 没找到 share-admin 目录，请把本文件放回「资料共享平台」文件夹里。
  pause
  exit /b
)

where python >nul 2>nul
if errorlevel 1 goto noPy

echo 正在启动本地服务 http://localhost:8930 ...
start "资料共享平台-本地服务" /min cmd /c "python -m http.server 8930 --bind 127.0.0.1"
timeout /t 2 >nul
start "" "http://localhost:8930/home.html"
echo 已打开浏览器。关闭那个黑窗口即停止服务。
timeout /t 3 >nul
exit

:noPy
echo 没检测到 python，改用直接打开本地文件的方式。
start "" "%~dp0share-admin\home.html"
exit
