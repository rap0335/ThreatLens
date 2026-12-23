# Open ThreatLens Platform on this workstation through an SSH tunnel.
# The network firewall only permits ports 22 and 8080 to the CTI VM, so the
# platform's port 8095 is reached through an encrypted SSH local forward.
$ErrorActionPreference = 'Stop'
$LocalPort = if ($env:TL_LOCAL_PORT) { $env:TL_LOCAL_PORT } else { '8095' }
$TargetHost = 'cti'
$Url = "http://127.0.0.1:$LocalPort/"

# Reuse an existing tunnel if it is already listening.
$probe = Test-NetConnection -ComputerName 127.0.0.1 -Port ([int]$LocalPort) -InformationLevel Quiet -WarningAction SilentlyContinue
if (-not $probe) {
    Write-Host "Starting SSH tunnel to $TargetHost ... (keep this window open)"
    Start-Process -FilePath 'ssh' -ArgumentList @('-N', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30', '-L', "${LocalPort}:127.0.0.1:8095", $TargetHost) -WindowStyle Minimized
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 500
        $probe = Test-NetConnection -ComputerName 127.0.0.1 -Port ([int]$LocalPort) -InformationLevel Quiet -WarningAction SilentlyContinue
        if ($probe) { break }
    }
}
if ($probe) {
    Write-Host "ThreatLens Platform: $Url"
    Start-Process $Url
} else {
    Write-Error "Could not establish the SSH tunnel. Run manually: ssh -N -L ${LocalPort}:127.0.0.1:8095 $TargetHost"
}
