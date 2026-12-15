@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "ENV=%LOCALAPPDATA%\OG-Originaux\python-1"
if exist "%ENV%\pret.txt" goto lancer
echo Installation locale initiale. Connexion Internet requise.
py -3.12 -m venv "%ENV%" || goto python
"%ENV%\Scripts\python.exe" -m pip --isolated install --require-hashes --only-binary=:all: --disable-pip-version-check -r requirements.txt || goto erreur
echo OK>"%ENV%\pret.txt"
:lancer
"%ENV%\Scripts\python.exe" -E -s interface.py
if errorlevel 1 goto erreur
exit /b 0
:python
echo Installez Python 3.12 64 bits avec le lanceur py et Tcl/Tk. Voir README.md.
:erreur
echo Echec. Consultez le guide README.md puis relancez.
pause
exit /b 1
