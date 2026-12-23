# Open the ThreatLens Platform (runs on the CTI VM port 8095, which is already
# allowed through the firewall allow-list).
$Url = if ($env:TL_URL) { $env:TL_URL } else { 'http://10.100.120.52:8095/' }
Write-Host "ThreatLens Platform: $Url"
Start-Process $Url
