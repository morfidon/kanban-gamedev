@echo off
cd /d "%~dp0"
node -e "require('node:sqlite')" || goto error
where codex >nul || goto error
call codex plugin marketplace add "%CD%" || goto error
call codex plugin add codex-tasks@game-studio || goto error
call codex mcp get game_tasks || goto error
echo Restart Codex. Ask: Pokaz tablice Game.
pause
exit /b 0
:error
echo Check Node.js 24 and Codex CLI. See README.md.
pause
exit /b 1
