@echo off
rem Inicia o servidor local e abre o webapp no navegador padrao.
cd /d "%~dp0"
start "" "http://127.0.0.1:8770/"
python tools\serve.py 8770
pause
