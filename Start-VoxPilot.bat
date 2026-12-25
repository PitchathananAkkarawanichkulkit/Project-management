@echo off
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=
if not exist "dist-electron\main.cjs" (
  echo Building VoxPilot PM...
  call npm run build
)
start "" "node_modules\.bin\electron.cmd" .
