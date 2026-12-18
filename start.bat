@echo off
cd /d "%~dp0"

where /q git
if errorlevel 1 (
    echo Git is necessary. Install it from https://git-scm.com, then run this again.
    pause
    exit /b 1
)

where /q npm
if errorlevel 1 (
    echo Node.js 24 or newer is necessary. Install it from https://nodejs.org, then run this again.
    pause
    exit /b 1
)

node -e "process.exit(parseInt(process.versions.node) >= 24 ? 0 : 1)"
if errorlevel 1 (
    echo Your Node.js is too old. Install version 24 or newer from https://nodejs.org, then run this again.
    pause
    exit /b 1
)

call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
    echo The launcher could not be installed. Check your internet connection, then run this again.
    pause
    exit /b 1
)

node start.js
if errorlevel 1 pause
