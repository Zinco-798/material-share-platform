@echo off
chcp 65001 >nul
title Share Link - Redis Proxy (127.0.0.1:8088)
cd /d "%~dp0_redis_proxy"

echo.
echo  ============================================
echo   Share Link - Redis cache proxy
echo   Proxy : http://127.0.0.1:8088
echo   Redis : 127.0.0.1:6379
echo   Open  : any page with  ?redis=1
echo  ============================================
echo.

python proxy.py %*
echo.
echo  [proxy stopped] press any key to close
pause >nul
