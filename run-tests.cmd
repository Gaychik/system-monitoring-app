@echo off
rem Запуск всех тестов в Docker-контейнере (секреты в контейнер не передаются).
cd /d "%~dp0"

docker compose -f docker-compose.test.yml build
if errorlevel 1 goto :fail

docker compose -f docker-compose.test.yml run --rm tests
if errorlevel 1 goto :fail

echo.
echo === ALL TESTS PASSED ===
pause
exit /b 0

:fail
echo.
echo === TESTS FAILED ===
pause
exit /b 1
