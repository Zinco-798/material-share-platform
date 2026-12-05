@echo off
set "ROOT=C:\dev\share-platform"

start "mysql-lab" /min "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqld.exe" --no-defaults --basedir="C:/Program Files/MySQL/MySQL Server 8.0" --datadir="C:/dev/mysql-lab/data" --port=3307 --socket= --skip-log-error --console

start "redis" /min "C:\dev\redis-5.0.14.1\redis-server.exe" "C:\dev\redis-5.0.14.1\redis.windows.conf"

set MINIO_ROOT_USER=minioadmin
set MINIO_ROOT_PASSWORD=minioadmin
start "minio" /min "C:\dev\minio\minio.exe" server "C:/dev/minio/data" --address :9000 --console-address :9001

ping -n 13 127.0.0.1 > nul

start "share-backend" /min "C:\dev\jdk-21.0.12.1\bin\java.exe" -jar "%ROOT%\share-backend\target\share-backend-1.0.0.jar" --spring.web.resources.static-locations=file:%ROOT%/share-admin/
