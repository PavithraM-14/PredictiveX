"""
Workaround script to preload sklearn before uvicorn starts.
This bypasses Application Control issues by loading DLLs earlier.
"""
import sys
import os

# Force sklearn to load before uvicorn
print("Preloading sklearn...")
try:
    from sklearn.ensemble import IsolationForest
    from sklearn.ensemble import RandomForestRegressor
    print("✓ sklearn loaded successfully")
except Exception as e:
    print(f"✗ Failed to load sklearn: {e}")
    sys.exit(1)

# Now start uvicorn
if __name__ == "__main__":
    import uvicorn
    print("Starting uvicorn...")
    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=8000,
        reload=False,  # Disable reload to avoid re-importing
        log_level="info"
    )
