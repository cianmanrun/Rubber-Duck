# Run under the Windows account that owns the BitPack issuance wallet.
$ErrorActionPreference = 'Stop'
$app = Split-Path -Parent $PSScriptRoot
$service = Join-Path $env:LOCALAPPDATA 'BitPack/DistributionService'
$node = (Get-Command node.exe).Source
$python = (Get-Command python.exe).Source
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$taskName = 'BitPack WBTC distribution'
if ((Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue).State -eq 'Running') {
    Stop-ScheduledTask -TaskName $taskName
}
New-Item -ItemType Directory -Force $service | Out-Null
Push-Location -LiteralPath $app
try {
    $bundle = Join-Path $service 'worker.cjs'
    & $node -e "require('esbuild').buildSync({entryPoints:['scripts/distribution-worker.js'],bundle:true,platform:'node',format:'cjs',packages:'external',outfile:process.argv[1]})" $bundle
    if ($LASTEXITCODE) { throw 'Worker build failed' }
    Copy-Item -LiteralPath 'scripts/sign-distribution.py','package.json','package-lock.json' -Destination $service
    Set-Location -LiteralPath $service
    & npm.cmd ci --omit=dev --no-audit --no-fund --prefer-offline
    if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    [IO.File]::WriteAllText((Join-Path $service 'runtime.json'), (@{ python=$python } | ConvertTo-Json))
    $action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $bundle + '"') -WorkingDirectory $service
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
    $settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    Start-ScheduledTask -TaskName $taskName
} finally { Pop-Location }
