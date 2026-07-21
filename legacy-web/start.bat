@echo off
cd /d "%~dp0"
echo.
echo  ========================================
echo   RHYTHM TAP - servidor local
echo  ========================================
echo.
echo  Abrindo em http://localhost:8080
echo  Feche esta janela para parar o servidor.
echo.

where py >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080
  py -m http.server 8080
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080
  python -m http.server 8080
  goto :eof
)

where node >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8080
  npx --yes serve -l 8080
  goto :eof
)

echo Nao achei Python nem Node.
echo Instale Python (python.org) ou abra o index.html direto
echo (a musica pode nao carregar sem servidor).
pause
