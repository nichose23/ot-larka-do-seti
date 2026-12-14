@echo off
rem Kopeechka game launcher for Windows. Double-click this file to start the game.
rem Lines before "chcp 65001" must stay ASCII-only. File: UTF-8 without BOM, CRLF line endings.
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Копеечка - сервер игры

rem Корень проекта = папка, где лежит этот файл (работает из любого места и с любой текущей папкой)
cd /d "%~dp0"
if errorlevel 1 goto :no_folder

if not exist "%~dp0package.json" goto :no_project
if not exist "%~dp0scripts\start-game.mjs" goto :no_project

rem Node.js мог установиться только что, а PATH в этом окне ещё старый: пробуем стандартную папку
where node >nul 2>nul
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto :no_node

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)" >nul 2>nul
if errorlevel 1 goto :old_node

where npm >nul 2>nul
if errorlevel 1 goto :no_npm

rem Дальше всё делает scripts\start-game.mjs: зависимости, esbuild, порт, Vite, браузер, Ctrl+C
node "%~dp0scripts\start-game.mjs"
if errorlevel 1 goto :fail

echo.
echo Работа завершена. Нажмите любую клавишу, чтобы закрыть окно.
pause >nul
endlocal
exit /b 0

:no_folder
echo.
echo [ОШИБКА] Не удалось перейти в папку игры: "%~dp0"
echo Перенесите папку игры в обычное место на диске, например C:\Games\, и запустите START_GAME.bat снова.
goto :fail

:no_project
echo.
echo [ОШИБКА] Рядом с START_GAME.bat нет файлов игры: package.json или scripts\start-game.mjs.
echo Если игра скачана ZIP-архивом, сначала распакуйте архив целиком,
echo а потом запустите START_GAME.bat из распакованной папки.
goto :fail

:no_node
echo.
echo [ОШИБКА] Не найден Node.js. Без него игра не запустится.
echo 1. Скачайте Node.js версии LTS с сайта https://nodejs.org/
echo 2. Установите его с настройками по умолчанию.
echo 3. Снова дважды нажмите START_GAME.bat.
echo Если Node.js уже установлен, перезагрузите компьютер, чтобы Windows обновила PATH.
goto :fail

:old_node
for /f "delims=" %%v in ('node -v 2^>nul') do set "NODE_VERSION=%%v"
echo.
echo [ОШИБКА] Установлен слишком старый Node.js %NODE_VERSION%. Игре нужен Node.js 18 или новее.
echo Скачайте версию LTS с сайта https://nodejs.org/ , установите её и снова запустите START_GAME.bat.
goto :fail

:no_npm
echo.
echo [ОШИБКА] Node.js найден, а npm нет. Обычно npm ставится вместе с Node.js.
echo Переустановите Node.js с сайта https://nodejs.org/ с настройками по умолчанию
echo и снова запустите START_GAME.bat.
goto :fail

:fail
echo.
echo Игра не запущена. Прочитайте сообщение выше.
echo Нажмите любую клавишу, чтобы закрыть окно.
pause >nul
endlocal
exit /b 1
