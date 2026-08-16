# Smoke proof: pure-PowerShell version of the Python pipeline.
# Reads output/cache/{new_sellers,existing_sellers}.json, runs simplified
# versions of the checks (exact name match, geo cluster, activity, contact),
# scores each seller, prints a CLI summary, and writes a smoke-proof HTML
# + CSV to output/.
# Use this when Python isn't installed yet but you want to validate that
# the rules + data find the expected fraud patterns.

param(
    [string] $ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = "Stop"
$cacheDir  = Join-Path $ProjectRoot "output\cache"
$outputDir = Join-Path $ProjectRoot "output"

$newSellers      = Get-Content (Join-Path $cacheDir "new_sellers.json")      -Raw | ConvertFrom-Json
$existingSellers = Get-Content (Join-Path $cacheDir "existing_sellers.json") -Raw | ConvertFrom-Json

# ── Helpers ──────────────────────────────────────────────────────
$stopWords = @(
  'auction','auctions','auctioneers','auctioneer','llc','inc','corp','co',
  'company','ltd','group','estate','estates','sales','sale','service',
  'services','online','house','the','and','&','of','liquidation',
  'liquidations','trading','resell','enterprises','associates','partners'
)

function Normalize-Name([string]$name) {
    if (-not $name) { return "" }
    $n = $name.ToLower().Trim()
    foreach ($ch in [char[]] ".,'-()!@#$%^*+=[]{}|\/<>") { $n = $n.Replace($ch, ' ') }
    $toks = $n -split '\s+' | Where-Object { $_ -and ($stopWords -notcontains $_) -and $_.Length -gt 1 }
    return ($toks -join ' ')
}
function Normalize-Phone([string]$p) {
    if (-not $p) { return $null }
    $d = ($p -replace '\D','')
    if ($d.Length -ge 10) { return $d.Substring($d.Length - 10, 10) }
    return $null
}

$freeDomains = @('gmail.com','yahoo.com','hotmail.com','outlook.com','aol.com',
                 'icloud.com','mail.com','live.com','msn.com','ymail.com',
                 'comcast.net','verizon.net','att.net','sbcglobal.net',
                 'cox.net','me.com','protonmail.com')

# ── Build name lookups ───────────────────────────────────────────
$existingByNorm = @{}
foreach ($e in $existingSellers) {
    $k = Normalize-Name $e.name
    if ($k) {
        if (-not $existingByNorm.ContainsKey($k)) { $existingByNorm[$k] = New-Object System.Collections.ArrayList }
        [void] $existingByNorm[$k].Add($e)
    }
}
$newByNorm = @{}
foreach ($s in $newSellers) {
    $k = Normalize-Name $s.name
    if ($k) {
        if (-not $newByNorm.ContainsKey($k)) { $newByNorm[$k] = New-Object System.Collections.ArrayList }
        [void] $newByNorm[$k].Add($s)
    }
}
$newIds = @{}; foreach ($s in $newSellers) { $newIds[$s.source_id] = $true }

# ── Check 1: Exact name match (new ↔ existing) ───────────────────
$nameFlags = New-Object System.Collections.ArrayList
foreach ($s in $newSellers) {
    $k = Normalize-Name $s.name
    if (-not $k) { continue }
    if ($existingByNorm.ContainsKey($k)) {
        foreach ($m in $existingByNorm[$k]) {
            if ($newIds.ContainsKey($m.source_id)) { continue }
            [void] $nameFlags.Add([pscustomobject]@{
                source_id    = $s.source_id
                matched_name = $m.name
                matched_id   = $m.source_id
                same_city    = ($s.country_state_city_id -eq $m.country_state_city_id -and $s.country_state_city_id -gt 0)
                same_state   = ($s.country_state_id -eq $m.country_state_id)
                both_new     = $false
            })
        }
    }
}
# ── Check 1b: New ↔ New exact dupes ──────────────────────────────
foreach ($k in $newByNorm.Keys) {
    $grp = $newByNorm[$k]
    if ($grp.Count -gt 1) {
        for ($i = 0; $i -lt $grp.Count; $i++) {
            for ($j = 0; $j -lt $grp.Count; $j++) {
                if ($i -eq $j) { continue }
                $a = $grp[$i]; $b = $grp[$j]
                [void] $nameFlags.Add([pscustomobject]@{
                    source_id    = $a.source_id
                    matched_name = $b.name
                    matched_id   = $b.source_id
                    same_city    = ($a.country_state_city_id -eq $b.country_state_city_id -and $a.country_state_city_id -gt 0)
                    same_state   = ($a.country_state_id -eq $b.country_state_id)
                    both_new     = $true
                })
            }
        }
    }
}

# ── Check 2: Geo clusters in the new batch ───────────────────────
$geoFlags = New-Object System.Collections.ArrayList
$geoGroups = $newSellers | Where-Object { $_.country_state_city_id -gt 0 } | Group-Object -Property country_state_city_id
foreach ($g in $geoGroups) {
    if ($g.Count -ge 2) {
        [void] $geoFlags.Add([pscustomobject]@{
            city_id = $g.Name
            city    = $g.Group[0].city_name
            state   = $g.Group[0].state_name
            count   = $g.Count
            sellers = $g.Group
        })
    }
}

# ── Check 3: Activity signals ────────────────────────────────────
$activityBy = @{}
foreach ($s in $newSellers) {
    $signals = @()
    if (-not $s.chargebee_id) { $signals += "no_billing_account" }
    $rep = if ($s.soldby_rep) { ($s.soldby_rep.ToString().Trim().ToLower()) } else { "" }
    if ($rep -in @("unattributed","")) { $signals += "unattributed_signup" }
    if ($signals.Count -gt 0) { $activityBy[$s.source_id] = $signals }
}

# ── Check 4: Contact dedup (within new batch only for the proof) ─
$phoneGroups = @{}; $emailGroups = @{}; $domainGroups = @{}
foreach ($s in $newSellers) {
    $email = if ($s.cb_email) { $s.cb_email.ToString().ToLower().Trim() } else { '' }
    $phone = Normalize-Phone $s.cb_phone
    if ($email) {
        if (-not $emailGroups.ContainsKey($email)) { $emailGroups[$email] = New-Object System.Collections.ArrayList }
        [void] $emailGroups[$email].Add($s)
        $parts = $email -split '@', 2
        if ($parts.Length -eq 2) {
            $dom = $parts[1]
            if ($dom -and ($freeDomains -notcontains $dom)) {
                if (-not $domainGroups.ContainsKey($dom)) { $domainGroups[$dom] = New-Object System.Collections.ArrayList }
                [void] $domainGroups[$dom].Add($s)
            }
        }
    }
    if ($phone) {
        if (-not $phoneGroups.ContainsKey($phone)) { $phoneGroups[$phone] = New-Object System.Collections.ArrayList }
        [void] $phoneGroups[$phone].Add($s)
    }
}
$contactFlags = New-Object System.Collections.ArrayList
foreach ($k in $phoneGroups.Keys)  { if ($phoneGroups[$k].Count  -gt 1) { [void] $contactFlags.Add([pscustomobject]@{ type='shared_phone';  value=$k; count=$phoneGroups[$k].Count;  sellers=$phoneGroups[$k]  }) } }
foreach ($k in $emailGroups.Keys)  { if ($emailGroups[$k].Count  -gt 1) { [void] $contactFlags.Add([pscustomobject]@{ type='shared_email';  value=$k; count=$emailGroups[$k].Count;  sellers=$emailGroups[$k]  }) } }
foreach ($k in $domainGroups.Keys) { if ($domainGroups[$k].Count -gt 1) { [void] $contactFlags.Add([pscustomobject]@{ type='shared_domain'; value=$k; count=$domainGroups[$k].Count; sellers=$domainGroups[$k] }) } }

# ── Score each seller ────────────────────────────────────────────
$nameByS = @{}; foreach ($f in $nameFlags) {
    if (-not $nameByS.ContainsKey($f.source_id)) { $nameByS[$f.source_id] = New-Object System.Collections.ArrayList }
    [void] $nameByS[$f.source_id].Add($f)
}
$geoByS = @{}; foreach ($g in $geoFlags) {
    foreach ($s in $g.sellers) {
        if (-not $geoByS.ContainsKey($s.source_id)) { $geoByS[$s.source_id] = New-Object System.Collections.ArrayList }
        [void] $geoByS[$s.source_id].Add($g)
    }
}
$contactByS = @{}; foreach ($c in $contactFlags) {
    foreach ($s in $c.sellers) {
        if (-not $contactByS.ContainsKey($s.source_id)) { $contactByS[$s.source_id] = New-Object System.Collections.ArrayList }
        [void] $contactByS[$s.source_id].Add($c)
    }
}

$scored = New-Object System.Collections.ArrayList
foreach ($s in $newSellers) {
    $score = 0
    $flags = New-Object System.Collections.ArrayList

    # Name (capped at 50)
    $nameTotal = 0
    foreach ($nf in @($nameByS[$s.source_id])) {
        if ($null -eq $nf) { continue }
        if ($nf.same_city) {
            $nameTotal += 40
            $tag = if ($nf.both_new) { ' (both new)' } else { '' }
            [void] $flags.Add("EXACT name match + same city: '$($nf.matched_name)' (#$($nf.matched_id))$tag")
        } else {
            $nameTotal += 30
            $tag = if ($nf.both_new) { ' (both new)' } else { '' }
            [void] $flags.Add("EXACT name match: '$($nf.matched_name)' (#$($nf.matched_id))$tag")
        }
        if ($nf.both_new) {
            $nameTotal += 10
            [void] $flags.Add("Both sellers onboarded in same batch")
        }
    }
    $score += [Math]::Min(50, $nameTotal)

    # Geo
    foreach ($g in @($geoByS[$s.source_id])) {
        if ($null -eq $g) { continue }
        if ($g.count -gt 3) {
            $score += 15
            [void] $flags.Add("$($g.count) new sellers from $($g.city) this period")
        } elseif ($g.count -gt 1) {
            $score += 8
            $others = ($g.sellers | Where-Object { $_.source_id -ne $s.source_id } | Select-Object -First 3 | ForEach-Object { $_.name }) -join ', '
            [void] $flags.Add("City cluster ($($g.count) sellers in $($g.city)): $others")
        }
    }

    # Activity
    if ($activityBy.ContainsKey($s.source_id)) {
        foreach ($sig in $activityBy[$s.source_id]) {
            if ($sig -eq "no_billing_account") { $score += 10; [void] $flags.Add("No billing/Chargebee account linked") }
            if ($sig -eq "unattributed_signup") { $score += 3;  [void] $flags.Add("Unattributed signup (no sales rep)") }
        }
    }

    # Contact
    foreach ($c in @($contactByS[$s.source_id])) {
        if ($null -eq $c) { continue }
        $other = $c.count - 1
        if ($c.type -eq "shared_phone")  { $score += 20; [void] $flags.Add("Shared phone with $other other(s): $($c.value)") }
        if ($c.type -eq "shared_email")  { $score += 25; [void] $flags.Add("Shared billing email with $other other(s): $($c.value)") }
        if ($c.type -eq "shared_domain") { $score += 10; [void] $flags.Add("Shared email domain with $other other(s): @$($c.value)") }
    }

    $final = [Math]::Max(0, [Math]::Min(100, $score))
    $level = if ($final -ge 60) { "HIGH" } elseif ($final -ge 30) { "MEDIUM" } elseif ($final -gt 0) { "LOW" } else { "CLEAN" }

    [void] $scored.Add([pscustomobject]@{
        source_id  = $s.source_id
        name       = $s.name
        city       = $s.city_name
        state      = $s.state_name
        onboarded  = $s.onboarded_dt
        rep        = $s.soldby_rep
        risk_score = $final
        risk_level = $level
        flags      = ,@($flags)
    })
}

# ── Print summary ────────────────────────────────────────────────
$high  = $scored | Where-Object { $_.risk_level -eq "HIGH"   } | Sort-Object -Property risk_score -Descending
$med   = $scored | Where-Object { $_.risk_level -eq "MEDIUM" } | Sort-Object -Property risk_score -Descending
$low   = $scored | Where-Object { $_.risk_level -eq "LOW"    } | Sort-Object -Property risk_score -Descending
$clean = $scored | Where-Object { $_.risk_level -eq "CLEAN"  }

$bar = '=' * 60
Write-Host ""
Write-Host $bar
Write-Host "  HiBid Seller Fraud Detection — Smoke Proof"
Write-Host $bar
Write-Host ("  Total new sellers: {0}" -f $newSellers.Count)
Write-Host ("  Existing universe: {0:N0} (sample)" -f $existingSellers.Count)
Write-Host ("  HIGH:    {0}" -f $high.Count)
Write-Host ("  MEDIUM:  {0}" -f $med.Count)
Write-Host ("  LOW:     {0}" -f $low.Count)
Write-Host ("  CLEAN:   {0}" -f $clean.Count)
Write-Host $bar

function Print-Group([string]$label, $rows) {
    if (-not $rows -or $rows.Count -eq 0) { return }
    Write-Host ""
    Write-Host "  $label RISK SELLERS:"
    foreach ($s in $rows) {
        Write-Host ("  --- #{0}  {1}  ({2}, {3})  score={4}  rep={5}" -f $s.source_id, $s.name, $s.city, $s.state, $s.risk_score, $s.rep)
        foreach ($f in $s.flags) { Write-Host ("      - {0}" -f $f) }
    }
}
Print-Group "HIGH"   $high
Print-Group "MEDIUM" $med
Print-Group "LOW"    $low

# ── HTML preview (simplified version of the real report) ────────
function Esc([string]$t) { if ($null -eq $t) { return "" } [System.Web.HttpUtility]::HtmlEncode($t) }
Add-Type -AssemblyName System.Web | Out-Null

function Card($s, $color, $border) {
    $flagHtml = ""
    foreach ($f in $s.flags) {
        $flagHtml += "<div style='padding:4px 0;color:#555;font-size:13px;'>!! " + (Esc $f) + "</div>"
    }
    if (-not $flagHtml) { $flagHtml = "<span style='color:#999;font-size:13px;'>No flags</span>" }
    @"
<div style="border:1px solid $border;border-left:4px solid $border;border-radius:8px;padding:16px;margin-bottom:12px;background:white;">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
    <div><span style="font-weight:700;font-size:15px;">$(Esc $s.name)</span> <span style="color:#888;font-size:12px;margin-left:8px;">#$($s.source_id)</span></div>
    <span style="display:inline-block;padding:3px 10px;border-radius:12px;font-size:12px;font-weight:700;color:white;background:$color;">Score: $($s.risk_score)</span>
  </div>
  <div style="display:flex;gap:24px;font-size:13px;color:#666;margin-bottom:8px;flex-wrap:wrap;">
    <span>Location: $(Esc $s.city), $(Esc $s.state)</span>
    <span>Onboarded: $($s.onboarded)</span>
    <span>Rep: $(Esc $s.rep)</span>
  </div>
  <div style="border-top:1px solid #f0f0f0;padding-top:8px;">$flagHtml</div>
</div>
"@
}

$cardsH = ($high  | ForEach-Object { Card $_ "#dc2626" "#fca5a5" }) -join ""
$cardsM = ($med   | ForEach-Object { Card $_ "#d97706" "#fcd34d" }) -join ""
$cardsL = ($low   | ForEach-Object { Card $_ "#2563eb" "#93c5fd" }) -join ""
$cleanRows = ($clean | ForEach-Object {
    "<tr><td style='padding:6px 12px;font-size:13px;'>$($_.source_id)</td><td style='padding:6px 12px;font-size:13px;'>$(Esc $_.name)</td><td style='padding:6px 12px;font-size:13px;color:#666;'>$(Esc $_.city), $(Esc $_.state)</td><td style='padding:6px 12px;font-size:13px;'>$($_.onboarded)</td><td style='padding:6px 12px;font-size:13px;'>$(Esc $_.rep)</td></tr>"
}) -join ""

$now = (Get-Date).ToString("MMMM dd, yyyy 'at' hh:mm tt")
$html = @"
<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Seller Verification Smoke Proof</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#1e293b;line-height:1.5}
  .container{max-width:1000px;margin:0 auto;padding:24px}
  h1{font-size:22px;font-weight:700}
  h2{font-size:17px;font-weight:700;margin:24px 0 12px}
  .grid{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin:20px 0}
  .card{background:white;border-radius:10px;padding:16px;text-align:center;border:1px solid #e2e8f0}
  .card .num{font-size:28px;font-weight:800}
  .card .lbl{font-size:12px;color:#64748b;margin-top:4px}
  table{width:100%;border-collapse:collapse;background:white;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0}
  th{background:#f1f5f9;padding:8px 12px;text-align:left;font-size:12px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.5px}
  td{border-top:1px solid #f1f5f9}
  .section{margin-bottom:32px}
  .banner{background:#fef3c7;border:1px solid #fcd34d;border-radius:6px;padding:10px 14px;font-size:13px;color:#78350f;margin:8px 0 20px}
</style></head><body><div class="container">
<div style="display:flex;justify-content:space-between;align-items:center;">
  <h1>New Seller Verification &mdash; Smoke Proof</h1>
  <span style="font-size:13px;color:#94a3b8;">$now</span>
</div>
<p style="color:#64748b;font-size:14px;">Period: 2026-04-05 &rarr; 2026-05-05 &nbsp;|&nbsp; existing universe: $('{0:N0}' -f $existingSellers.Count) sample</p>
<div class="banner">PowerShell smoke proof &mdash; uses exact-name normalization only (no fuzzy match), and contact dedup limited to the new batch. The full Python pipeline adds rapidfuzz token-sort matching and new&harr;existing contact dedup.</div>
<div class="grid">
  <div class="card"><div class="num">$($newSellers.Count)</div><div class="lbl">Total New</div></div>
  <div class="card"><div class="num" style="color:#dc2626">$($high.Count)</div><div class="lbl">High Risk</div></div>
  <div class="card"><div class="num" style="color:#d97706">$($med.Count)</div><div class="lbl">Medium Risk</div></div>
  <div class="card"><div class="num" style="color:#2563eb">$($low.Count)</div><div class="lbl">Low Risk</div></div>
  <div class="card"><div class="num" style="color:#16a34a">$($clean.Count)</div><div class="lbl">Clean</div></div>
</div>
$(if ($high.Count -gt 0)  {"<div class='section'><h2 style='color:#dc2626'>High Risk ($($high.Count))</h2>$cardsH</div>"})
$(if ($med.Count -gt 0)   {"<div class='section'><h2 style='color:#d97706'>Medium Risk ($($med.Count))</h2>$cardsM</div>"})
$(if ($low.Count -gt 0)   {"<div class='section'><h2 style='color:#2563eb'>Low Risk ($($low.Count))</h2>$cardsL</div>"})
$(if ($clean.Count -gt 0) {"<div class='section'><h2 style='color:#16a34a'>Clean ($($clean.Count))</h2><table><thead><tr><th>ID</th><th>Name</th><th>Location</th><th>Onboarded</th><th>Rep</th></tr></thead><tbody>$cleanRows</tbody></table></div>"})
</div></body></html>
"@

$ts = Get-Date -Format "yyyyMMdd_HHmm"
$htmlPath = Join-Path $outputDir "smoke_proof_$ts.html"
$csvPath  = Join-Path $outputDir "smoke_proof_$ts.csv"

[System.IO.File]::WriteAllText($htmlPath, $html, [System.Text.Encoding]::UTF8)

$scored | Select-Object source_id, name, city, state, onboarded, rep, risk_level, risk_score,
    @{n='flags'; e={ ($_.flags) -join '; ' }} |
    Export-Csv -Path $csvPath -NoTypeInformation -Encoding UTF8

Write-Host ""
Write-Host "  HTML report: $htmlPath"
Write-Host "  CSV report:  $csvPath"
Write-Host ""
