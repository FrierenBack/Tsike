@echo off
setlocal EnableDelayedExpansion
title Tsike Scanner - Installer
cd /d "%~dp0"

echo ============================================
echo   Tsike Scanner installer
echo ============================================
echo.

rem ---- Python check -------------------------------------------------------
set "PYCMD="
where python >nul 2>nul && set "PYCMD=python"
if not defined PYCMD ( where py >nul 2>nul && set "PYCMD=py -3" )
if not defined PYCMD (
    echo [!] Python 3.10+ was not found.
    echo     Install it from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^)
    echo     or run:  winget install Python.Python.3.12
    goto :fail
)
%PYCMD% -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)"
if errorlevel 1 (
    echo [!] Python 3.10 or newer is required.
    goto :fail
)
echo [OK] Python found: %PYCMD%

rem ---- Node check ---------------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
    echo [!] Node.js was not found.
    echo     Install it from https://nodejs.org/ or run:  winget install OpenJS.NodeJS.LTS
    goto :fail
)
where npm >nul 2>nul
if errorlevel 1 (
    echo [!] npm was not found. Reinstall Node.js.
    goto :fail
)
echo [OK] Node.js found

rem ---- Install Electron ---------------------------------------------------
echo.
echo Installing Electron ^(this can take a minute^)...
call npm install
if errorlevel 1 (
    echo [!] npm install failed.
    goto :fail
)

rem ---- Launcher + desktop shortcut (no console window) ---------------------
rem start.vbs launches electron.exe directly, so no cmd window appears.
set /p SHORTCUT="Create a desktop shortcut? [Y/n]: "
if /i not "!SHORTCUT!"=="n" (
    powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Tsike Scanner.lnk'); $s.TargetPath='%~dp0start.vbs'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%~dp0assets\icon.ico'; $s.Save()"
    echo [OK] Shortcut created on the desktop.
)

echo.
echo ============================================
echo   Done. Launch with the desktop shortcut or start.vbs
echo   Want ONE standalone .exe? Run build.bat
echo ============================================
set /p RUN="Start Tsike Scanner now? [Y/n]: "
if /i not "!RUN!"=="n" wscript "%~dp0start.vbs"
exit /b 0

:fail
echo.
echo Installation failed.
pause
exit /b 1
