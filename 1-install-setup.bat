@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================================
echo   食光镜 NutriLens AI - 首次一键安装依赖
echo ========================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [错误] 未检测到 Python，请先安装 Python 3.10 或以上版本：
    echo        https://www.python.org/downloads/
    echo        安装时请务必勾选 "Add Python to PATH"
    pause
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo [错误] 未检测到 Node.js，请先安装 Node.js 18 LTS 或以上版本：
    echo        https://nodejs.org/
    pause
    exit /b 1
)

echo [1/3] 正在创建并安装 Python 后端环境 (backend\.venv)...
cd /d "%~dp0backend"
if not exist ".venv\Scripts\python.exe" (
    python -m venv .venv
    if errorlevel 1 (
        echo [错误] 创建 Python 虚拟环境失败。
        pause
        exit /b 1
    )
)
".venv\Scripts\python.exe" -m pip install --upgrade pip -i https://pypi.tuna.tsinghua.edu.cn/simple >nul 2>nul
".venv\Scripts\python.exe" -m pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
if errorlevel 1 (
    echo [提示] 清华源安装失败，尝试默认 PyPI 源...
    ".venv\Scripts\python.exe" -m pip install -r requirements.txt
    if errorlevel 1 (
        echo [错误] 后端依赖安装失败，请检查网络连接。
        pause
        exit /b 1
    )
)

if not exist ".env" (
    copy /Y ".env.example" ".env" >nul
    echo [提示] 已生成 backend\.env，如尚未填写 API Key，请编辑该文件后再启动。
) else (
    echo [OK] 检测到已有 backend\.env 配置文件。
)

echo.
echo [2/3] 正在安装 React 前端依赖 (frontend\node_modules)...
cd /d "%~dp0frontend"
call npm install
if errorlevel 1 (
    echo [错误] 前端依赖安装失败，请检查网络连接。
    pause
    exit /b 1
)

echo.
echo [3/3] 全部依赖安装完成！
echo       接下来双击运行 "2-start-nutrilens.bat" 即可启动应用。
echo ========================================================
pause
