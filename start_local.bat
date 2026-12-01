@echo off
title DMTA Generator - Lokaler Server
cd /d "%~dp0"
echo Starte lokalen Webserver unter http://localhost:8080 ...
echo Zum Beenden Strg+C druecken.
start "" "http://localhost:8080"
python -m http.server 8080 --bind 127.0.0.1
pause
