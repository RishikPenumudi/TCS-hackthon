$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:PYTHONPATH = "$Root\backend;$Root\backend\.pydeps"
$PyExe = "C:\Users\penum\AppData\Roaming\uv\python\cpython-3.14.6-windows-x86_64-none\python.exe"
if (-Not (Test-Path $PyExe)) {
    $PyExe = "python"
}
Write-Host "Starting RetailPulse AI on http://127.0.0.1:8000 ..."
& $PyExe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
