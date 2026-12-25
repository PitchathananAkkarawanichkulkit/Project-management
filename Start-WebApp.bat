@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Project Management Web App

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed. Please install Node.js 18+ from https://nodejs.org
  pause
  exit /b 1
)

if not exist "dist-server\server.cjs" goto :need_build
if not exist "dist\index.html" goto :need_build
goto :start_server

:need_build
echo Building Project Management Web App...
call npm run build:web
if errorlevel 1 (
  echo [ERROR] Build failed.
  pause
  exit /b 1
)

:start_server
if "%PORT%"=="" set PORT=3000
echo Starting Project Management Web App on http://localhost:%PORT% ...
start "" "http://localhost:%PORT%"
node dist-server\server.cjs
pause
