@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================================
echo   食光镜 NutriLens AI - 一键启动服务
echo ========================================================
echo.

if not exist "%~dp0backend\.venv\Scripts\python.exe" (
    echo [提示] 尚未检测到后端虚拟环境，请先双击运行 1-install-setup.bat
    pause
    exit /b 1
)

if not exist "%~dp0frontend\node_modules" (
    echo [提示] 尚未检测到前端依赖，请先双击运行 1-install-setup.bat
    pause
    exit /b 1
)

if not exist "%~dp0backend\.env" (
    copy /Y "%~dp0backend\.env.example" "%~dp0backend\.env" >nul
    echo [提示] 已自动创建 backend\.env，请在文件中填入 API Key 后重启后端窗口。
)

echo [1/2] 正在新窗口启动 FastAPI 后端 (http://127.0.0.1:8000)...
start "NutriLens Backend :8000" cmd /k "cd /d ""%~dp0backend"" && "".venv\Scripts\python.exe"" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo [2/2] 正在新窗口启动 Vite 前端 (http://127.0.0.1:5173)...
start "NutriLens Frontend :5173" cmd /k "cd /d ""%~dp0frontend"" && npm run dev -- --host 127.0.0.1 --port 5173"

echo.
echo 正在等待服务启动（约 4 秒后自动打开浏览器）...
timeout /t 4 /nobreak >nul
start "" "http://127.0.0.1:5173/"

echo.
echo 已启动完成！
echo   前端界面：http://127.0.0.1:5173/
echo   后端文档：http://127.0.0.1:8000/docs
echo   演示账号：demo_fit 或 demo_sugar（密码均为 demo123456）
echo   关闭弹出的两个命令行窗口即可停止服务。
echo ========================================================
pause
