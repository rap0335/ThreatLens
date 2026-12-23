# Open the ThreatLens Platform (runs on the CTI VM port 8080, which is already
# allowed through the Fortinet firewall for the analyst VLAN).
$Url = if ($env:TL_URL) { $env:TL_URL } else { 'http://10.100.120.52:8080/' }
Write-Host "ThreatLens Platform: $Url"
Start-Process $Url
