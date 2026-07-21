@echo off
cd /d "%~dp0"
echo.
echo  ========================================
echo   RHYTHM TAP - Desktop
echo  ========================================
echo.
py -m pip install -r requirements.txt -q
py main.py
if errorlevel 1 pause
