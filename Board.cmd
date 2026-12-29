@echo off
cd /d "%~dp0"
start "" /b node -e "setTimeout(()=>require('child_process').exec('start http://127.0.0.1:47631'),1200)"
node plugins/codex-tasks/tasks.mjs --web "%~1"
pause
