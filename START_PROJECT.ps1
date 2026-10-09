# PredictiveX Startup Script
# Run this with: Right-click → "Run with PowerShell" or from PowerShell as Administrator

Write-Host "============================================" -ForegroundColor Cyan
Write-Host "   PredictiveX - Starting All Services" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# Check if running as Administrator
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "⚠️  NOT running as Administrator" -ForegroundColor Yellow
    Write-Host "   If you encounter DLL errors, try running as Administrator" -ForegroundColor Yellow
    Write-Host ""
}

$ErrorActionPreference = "Continue"

# Change to project directory
Set-Location $PSScriptRoot

Write-Host "📍 Project Location: $PSScriptRoot" -ForegroundColor Gray
Write-Host ""

# 1. Start MQTT Broker
Write-Host "[1/4] Starting MQTT Broker..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\backend'; ..\\.venv\Scripts\python.exe -m simulator.dev_broker" -WindowStyle Normal
Start-Sleep -Seconds 3

# 2. Start Backend API
Write-Host "[2/4] Starting Backend API..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\backend'; ..\\.venv\Scripts\python.exe run_server.py" -WindowStyle Normal
Start-Sleep -Seconds 15

# 3. Start Simulator
Write-Host "[3/4] Starting Sensor Simulator..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\backend'; ..\\.venv\Scripts\python.exe -m simulator.run --scenario demo --demo-delay 60 --life-frames 150" -WindowStyle Normal
Start-Sleep -Seconds 3

# 4. Start Frontend
Write-Host "[4/4] Starting Frontend Dashboard..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\frontend'; & 'C:\Program Files\nodejs\npm.cmd' run dev" -WindowStyle Normal

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "✅ All services are starting!" -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "📊 Access the application at:" -ForegroundColor White
Write-Host "   Frontend:  http://localhost:5173" -ForegroundColor Cyan
Write-Host "   API Docs:  http://localhost:8000/docs" -ForegroundColor Cyan
Write-Host "   Health:    http://localhost:8000/health" -ForegroundColor Cyan
Write-Host ""
Write-Host "👤 Login Credentials:" -ForegroundColor White
Write-Host "   Username: admin" -ForegroundColor Cyan
Write-Host "   Password: NYgQWJGrsukyldX5zLiU" -ForegroundColor Cyan
Write-Host ""
Write-Host "⏱️  Demo: Pump #01 will start degrading after 60 seconds" -ForegroundColor Yellow
Write-Host ""
Write-Host "Press any key to stop all services..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
