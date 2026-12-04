@echo off
setlocal EnableDelayedExpansion
title Tsike Scanner - build .exe
cd /d "%~dp0"

echo ============================================
echo   Builds a single "Tsike-Scanner.exe"
echo   (no console window, no Python needed to run it)
echo ============================================
echo.

set "PYCMD="
where python >nul 2>nul && set "PYCMD=python"
if not defined PYCMD ( where py >nul 2>nul && set "PYCMD=py -3" )
if not defined PYCMD (
    echo [!] Python 3.10+ is needed ONLY for building. Install it from python.org ^(tick "Add to PATH"^).
    goto :fail
)
where node >nul 2>nul || ( echo [!] Node.js is needed for building. Install it from nodejs.org & goto :fail )

echo [1/3] Packing the scanner into scanner.exe ...
%PYCMD% -m pip install --upgrade pyinstaller
if errorlevel 1 goto :fail
%PYCMD% -m PyInstaller --onefile --clean --noconfirm --name scanner --distpath build-py --workpath build-py\work --specpath build-py scanner.py
if errorlevel 1 goto :fail
if not exist "build-py\scanner.exe" goto :fail

echo.
echo [2/3] Installing Node packages ...
call npm install
if errorlevel 1 goto :fail

echo.
echo [3/3] Building the app ... (version from package.json)
set "CSC_IDENTITY_AUTO_DISCOVERY=false"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0fix-cache.ps1"
call npm run dist
if errorlevel 1 goto :fail

echo.
echo ============================================
echo   Done:  %~dp0dist\Tsike-Scanner.exe
echo   Copy that single file anywhere and double-click it.
echo ============================================
if exist "dist\Tsike-Scanner.exe" explorer "dist"
pause
exit /b 0

:fail
echo.
echo Build failed. Scroll up to see the first error.
echo If it mentions "symbolic link" / "privilege": turn on Windows Developer Mode
echo ^(Settings - For developers^) or run build.bat as Administrator, then run it again.
pause
exit /b 1
