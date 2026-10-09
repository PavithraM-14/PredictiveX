# 🚀 Manual Start Guide for PredictiveX

## ⚠️ Application Control Issue Detected

Your system has an **Application Control policy** blocking scikit-learn DLL files. Here are your options:

---

## ✅ Option 1: Run as Administrator (RECOMMENDED)

1. **Right-click** on `START_PROJECT_ADMIN.bat`
2. Select **"Run as administrator"**
3. Wait for all 4 windows to open (MQTT, Backend, Simulator, Frontend)
4. Access the dashboard at: **http://localhost:5173**

---

## ✅ Option 2: Manual Start (Each in separate PowerShell window AS ADMINISTRATOR)

### Window 1 - MQTT Broker
```powershell
cd C:\Users\pavit\OneDrive\Desktop\FSD\backend
..\.venv\Scripts\python.exe -m simulator.dev_broker
```

### Window 2 - Backend API (wait 5 seconds after Window 1)
```powershell
cd C:\Users\pavit\OneDrive\Desktop\FSD\backend
..\.venv\Scripts\python.exe run_server.py
```
**Wait for:** "PredictiveX started" message (~15 seconds)

### Window 3 - Sensor Simulator (wait for backend to fully start)
```powershell
cd C:\Users\pavit\OneDrive\Desktop\FSD\backend
..\.venv\Scripts\python.exe -m simulator.run --scenario demo --demo-delay 60 --life-frames 150
```

### Window 4 - Frontend Dashboard
```powershell
cd C:\Users\pavit\OneDrive\Desktop\FSD\frontend
& "C:\Program Files\nodejs\npm.cmd" run dev
```

---

## ✅ Option 3: Fix Application Control (Permanent Solution)

### For Work/Corporate Machine:
Contact your IT department and ask them to:
- Whitelist Python DLLs in: `C:\Users\pavit\OneDrive\Desktop\FSD\.venv\Lib\site-packages\sklearn`
- Or whitelist the entire virtual environment folder

### For Personal Machine:

1. **Check Windows Defender Application Control:**
   ```powershell
   Get-MpPreference | Select-Object -Property EnableControlledFolderAccess
   ```

2. **Disable AppLocker (if active):**
   - Press `Win + R`, type `gpedit.msc`
   - Navigate to: Computer Configuration → Windows Settings → Security Settings → Application Control Policies → AppLocker
   - Right-click "AppLocker" → Properties → Uncheck enforcement for "DLL Rules"

3. **Add Python to Windows Defender exclusions:**
   - Open Windows Security
   - Virus & threat protection → Manage settings
   - Add exclusion → Folder → Select: `C:\Users\pavit\OneDrive\Desktop\FSD\.venv`

---

## 📊 After Starting

### Access Points:
- **Dashboard:** http://localhost:5173
- **API Documentation:** http://localhost:8000/docs
- **API Health Check:** http://localhost:8000/health

### Login Credentials:
- **Username:** `admin`
- **Password:** `NYgQWJGrsukyldX5zLiU`

### What to Expect:
1. Dashboard shows all machines with **LOW** risk (green)
2. Live sensor readings update every 2 seconds
3. After **60 seconds**, "Pump #01" starts degrading:
   - Temperature, vibration, pressure increase
   - Risk level rises to **MEDIUM** → **HIGH** → **CRITICAL**
   - RUL prediction drops (e.g., 200h → 30h)
4. An **alert** appears with:
   - Risk assessment
   - Predicted Remaining Useful Life
   - Contributing sensors (SHAP values)
   - Recommended maintenance action
5. Click the alert to see full explanation
6. Acknowledge alert and schedule maintenance

---

## 🔧 Troubleshooting

### "DLL load failed" Error
- **Cause:** Application Control policy blocking sklearn
- **Solution:** Run as Administrator (Option 1 or 2)

### MQTT Connection Errors
- **Cause:** MQTT broker not started or port 1883 in use
- **Check:** Run `netstat -an | findstr "1883"` to see if port is occupied
- **Solution:** Close other MQTT applications or change port in `.env`

### Backend won't start
- **Cause:** Port 8000 already in use
- **Check:** Run `netstat -an | findstr "8000"`
- **Solution:** Stop other applications using port 8000

### Frontend shows "Network Error"
- **Cause:** Backend API not running
- **Check:** Visit http://localhost:8000/health in browser
- **Solution:** Ensure backend is fully started (shows "PredictiveX started")

### Simulator can't connect
- **Cause:** Backend API or MQTT broker not ready
- **Solution:** Wait 15 seconds after starting backend, then start simulator

---

## 🛑 Stopping Services

Press `Ctrl+C` in each PowerShell window to stop the services, or close the windows.

---

## 📚 Project Architecture Quick Reference

```
┌─────────────────┐
│   IoT Sensors   │  (or Simulator)
│  Temperature    │
│  Vibration, etc │
└────────┬────────┘
         │ MQTT/REST
         ↓
┌─────────────────┐
│  Backend API    │
│  • Ingestion    │
│  • ML Pipeline  │
│  • Risk Engine  │
└────────┬────────┘
         │ WebSocket + REST
         ↓
┌─────────────────┐
│  React Dashboard│
│  • Live Metrics │
│  • Alerts       │
│  • Reports      │
└─────────────────┘
```

### ML Models in Use:
1. **Isolation Forest:** Detects anomalous sensor patterns
2. **Random Forest:** Predicts Remaining Useful Life (hours)
3. **SHAP:** Explains which sensors contribute to risk

---

Need help? Check README.md for full documentation.
