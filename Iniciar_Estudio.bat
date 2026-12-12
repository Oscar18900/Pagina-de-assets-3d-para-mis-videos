@echo off
setlocal
cd /d "%~dp0"
title Estudio 3D Low-Poly - Servidor Local

echo ==================================================
echo   Estudio Local de Assets y Animaciones 3D
echo ==================================================
echo.

if not exist "node_modules" (
  echo Instalando dependencias por primera vez...
  call npm install
  if errorlevel 1 (
    echo Error al instalar dependencias.
    pause
    exit /b 1
  )
)

echo Abriendo http://localhost:5173 en el navegador...
start "" cmd /c "timeout /t 3 /nobreak > nul && start http://localhost:5173"

echo Iniciando servidor Vite (cierra esta ventana para detener el estudio)...
echo.
call npm run dev -- --port 5173
endlocal
