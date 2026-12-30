@echo off
setlocal
cd /d "%~dp0"
echo.
echo SAFRA VIVA - servidor local
echo Acesse http://127.0.0.1:8000/ no navegador.
echo Para encerrar, pressione Ctrl+C.
echo.
where py >nul 2>&1
if %errorlevel% equ 0 (
  py -3 server.py
) else (
  where python >nul 2>&1
  if errorlevel 1 (
    echo Python 3 nao foi localizado. Instale o Python 3.10 ou superior e tente novamente.
  ) else (
    python server.py
  )
)
pause
