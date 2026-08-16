# PowerShell equivalent of tools/mcp_relay.py (used when Python is not yet installed).
# Converts MCP {columns, rows} dumps to list-of-dicts cache JSON files.

param(
    [Parameter(Mandatory = $true)] [string] $RawFile,
    [Parameter(Mandatory = $true)] [string] $OutFile
)

$cacheDir = Join-Path $PSScriptRoot "..\output\cache"
$rawPath = Join-Path $cacheDir $RawFile
$outPath = Join-Path $cacheDir $OutFile

$payload = Get-Content $rawPath -Raw | ConvertFrom-Json
$cols = $payload.columns
$rows = $payload.rows

$records = New-Object System.Collections.Generic.List[Object]
foreach ($row in $rows) {
    $obj = [ordered]@{}
    for ($i = 0; $i -lt $cols.Count; $i++) {
        $obj[$cols[$i]] = $row[$i]
    }
    $records.Add([pscustomobject]$obj) | Out-Null
}

# Use Depth 10 to preserve nested structures; -Compress to keep file small
$json = $records | ConvertTo-Json -Depth 10 -Compress
[System.IO.File]::WriteAllText($outPath, $json, [System.Text.Encoding]::UTF8)
Write-Host "Wrote $($records.Count) records to $outPath"
