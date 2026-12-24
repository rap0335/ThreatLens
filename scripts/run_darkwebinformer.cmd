@echo off
setlocal
set "ROOT=%~dp0.."
set "PROFILE=%LOCALAPPDATA%\ThreatLens\x-browser"
set "PYTHON=%LOCALAPPDATA%\Python\pythoncore-3.14-64\python.exe"
"%PYTHON%" "%ROOT%\scripts\sync_darkwebinformer.py" --headless --profile "%PROFILE%" >> "%LOCALAPPDATA%\ThreatLens\collector.log" 2>&1
if errorlevel 1 exit /b %ERRORLEVEL%
"%PYTHON%" "%ROOT%\scripts\sync_x_sources.py" "%PROFILE%" >> "%LOCALAPPDATA%\ThreatLens\collector.log" 2>&1
exit /b %ERRORLEVEL%
