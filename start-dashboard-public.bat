@echo off
cd /d "%~dp0"
set "PATH="
echo Starting Sportna Dashboard...
start "Sportna Dashboard Server" "%ComSpec%" /k ""C:\Users\Administrator\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" server.js"
%SystemRoot%\System32\timeout.exe /t 3 >nul
echo.
echo Keep this window open.
echo Copy the public URL shown below and open it from any Wi-Fi.
echo PIN is saved in data\auth.json
echo.
C:\WINDOWS\System32\OpenSSH\ssh.exe -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=60 -R 80:localhost:3000 nokey@localhost.run
pause
