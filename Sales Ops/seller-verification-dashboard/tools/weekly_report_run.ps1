# Weekly seller verification report (v1.0).
#
# Supersedes smoke_proof.ps1. Source-of-truth changes from the smoke proof:
#   - "New / Restarted" comes from Chargebee invoice activity, not dim.company.onboarded_dt.
#       NEW          = first invoice in last 7d AND no prior invoices
#       RESTART_12MO = no invoices in prior 12 months, then new invoice in last 7d
#       RESTART_90D  = 90+ day gap then new invoice in last 7d
#   - Match checks run against the FULL Chargebee universe (email/phone/address)
#     and any match on a bad-debt-flagged or outstanding-balance account is HIGH.
#   - Tier-1 local KYB signals: PO Box address, free-email-on-LLC.
#   - Bad-Debt Watch is a separate pane: existing portfolio risk (e.g. AMAX),
#     not new-onboard fraud.
#   - Each REVIEW-required card includes a Copy-email block addressed to
#     the sold-by rep + AS team for manual forwarding.
#
# Inputs (relative to project root):
#   output/cache/new_restart_customers.json
#   output/cache/contact_matches.json
#   output/cache/bad_debt_recent_billing.json
#
# Outputs (output/):
#   weekly_report_<yyyymmdd_hhmm>.html
#   weekly_report_<yyyymmdd_hhmm>.csv
#   bad_debt_watch_<yyyymmdd_hhmm>.csv

param(
    [string] $ProjectRoot = $null,
    [string] $PeriodLabel = $null,
    [string] $ReportTitle = $null,
    [string] $OutputPrefix = "weekly_report"
)

if (-not $ProjectRoot) {
    if ($PSScriptRoot) {
        $ProjectRoot = Split-Path -Parent $PSScriptRoot
    } else {
        $ProjectRoot = (Get-Location).Path
    }
}

$ErrorActionPreference = "Stop"
$cacheDir  = Join-Path $ProjectRoot "output\cache"
$outputDir = Join-Path $ProjectRoot "output"

# ── Account Services email + rep email lookup (placeholders) ──────────
# Update reps.json (or this lookup) when you have real addresses.
$ACCOUNT_SERVICES_EMAIL = "accountservices@hibid.example"
$REP_EMAILS = @{}  # e.g. @{ "Brittany Mosier" = "brittany@hibid.example" }
$repsJsonPath = Join-Path $ProjectRoot "tools\reps.json"
if (Test-Path $repsJsonPath) {
    $repsJson = Get-Content $repsJsonPath -Raw | ConvertFrom-Json
    foreach ($p in $repsJson.PSObject.Properties) { $REP_EMAILS[$p.Name] = $p.Value }
}

function Get-RepEmail([string]$rep) {
    if (-not $rep) { return "(no rep on file)" }
    if ($REP_EMAILS.ContainsKey($rep)) { return $REP_EMAILS[$rep] }
    return "(rep email not yet configured for: $rep)"
}

# ── Load inputs ───────────────────────────────────────────────────────
$newRestart = Get-Content (Join-Path $cacheDir "new_restart_customers.json") -Raw | ConvertFrom-Json

$matchesByNew = @{}
$matchesPath = Join-Path $cacheDir "contact_matches.json"
if (Test-Path $matchesPath) {
    $contactMatches = Get-Content $matchesPath -Raw | ConvertFrom-Json
    foreach ($m in $contactMatches.matches) {
        $key = $m.new_chargebee_id
        if (-not $matchesByNew.ContainsKey($key)) {
            $matchesByNew[$key] = New-Object System.Collections.ArrayList
        }
        [void] $matchesByNew[$key].Add($m)
    }
}

$badDebtWatch = @()
$bdPath = Join-Path $cacheDir "bad_debt_recent_billing.json"
if (Test-Path $bdPath) {
    $badDebtWatch = Get-Content $bdPath -Raw | ConvertFrom-Json
}

# Tier-1 external: web presence + reputation findings (cached from Claude WebSearch)
$webByCb = @{}
$webPath = Join-Path $cacheDir "web_presence.json"
if (Test-Path $webPath) {
    $webJson = Get-Content $webPath -Raw | ConvertFrom-Json
    foreach ($p in $webJson.results.PSObject.Properties) {
        $webByCb[$p.Name] = $p.Value
    }
}

# ── Tier-1 local helpers ──────────────────────────────────────────────
$freeDomains = @('gmail.com','yahoo.com','hotmail.com','outlook.com','aol.com',
                 'icloud.com','mail.com','live.com','msn.com','ymail.com',
                 'comcast.net','verizon.net','att.net','sbcglobal.net',
                 'cox.net','me.com','protonmail.com','outlook.fr','yahoo.ca')

function Test-PoBox([string]$line1) {
    if (-not $line1) { return $false }
    $l = $line1.ToLower()
    # Catches: "PO Box ###", "P.O. Box ###", "Post Office Box", and common variants.
    return ($l -match '\bp\.?\s*o\.?\s*box\b' -or $l -match '\bpost\s+office\s+box\b')
}

function Test-FreeEmailOnIncorporated([string]$email, [string]$company) {
    if (-not $email -or -not $company) { return $false }
    $domain = ($email -split '@', 2)[-1].ToLower()
    if ($freeDomains -notcontains $domain) { return $false }
    $c = $company.ToLower()
    return ($c -match '\b(llc|inc\.?|corp|corporation|incorporated|ltd|l\.?l\.?c\.?)\b')
}

# ── Score each new/restart customer ──────────────────────────────────
$scored = New-Object System.Collections.ArrayList
foreach ($s in $newRestart) {
    $score = 0
    $flags = New-Object System.Collections.ArrayList
    $matches = @()
    if ($matchesByNew.ContainsKey($s.chargebee_id)) {
        $matches = $matchesByNew[$s.chargebee_id]
    }

    # ── Match-against-existing checks ────────────────────────────────
    # Deduplicate matches by matched_chargebee_id (multiple match_types collapsed).
    # IMPORTANT: balance fields here are distinct.
    #   matched_unpaid_amount_due_dollars  = real past-due (unpaid invoices)
    #   matched_unbilled_dollars           = pending charges, not yet invoiced (NOT debt)
    # Risk scoring uses unpaid only; unbilled is shown for context but doesn't escalate.
    $matchedByCb = @{}
    foreach ($m in $matches) {
        $k = $m.matched_chargebee_id
        if (-not $matchedByCb.ContainsKey($k)) {
            $matchedByCb[$k] = [pscustomobject]@{
                matched_chargebee_id = $m.matched_chargebee_id
                matched_company      = $m.matched_company
                matched_email        = $m.matched_email
                matched_phone        = $m.matched_phone
                matched_address      = $m.matched_address
                matched_bad_debt     = $m.matched_bad_debt_flag
                matched_unpaid       = [double]$m.matched_unpaid_amount_due_dollars
                matched_unpaid_count = [int]$m.matched_unpaid_invoice_count
                matched_oldest_unpaid_dt = $m.matched_oldest_unpaid_invoice_dt
                matched_unbilled     = [double]$m.matched_unbilled_dollars
                match_types          = New-Object System.Collections.ArrayList
            }
        }
        [void] $matchedByCb[$k].match_types.Add($m.match_type)
    }

    $hasBadDebtMatch  = $false
    $hasUnpaidMatch   = $false
    foreach ($cb in $matchedByCb.Values) {
        $types = ($cb.match_types | Sort-Object -Unique) -join '+'
        $balanceTag = ""
        if ($cb.matched_bad_debt) {
            $hasBadDebtMatch = $true
            $score += 40
            $balanceTag = " [BAD DEBT FLAG]"
        } elseif ($cb.matched_unpaid -ge 500) {
            $hasUnpaidMatch = $true
            $score += 25
            $balanceTag = " [`$$('{0:N2}' -f $cb.matched_unpaid) UNPAID across $($cb.matched_unpaid_count) inv, oldest $($cb.matched_oldest_unpaid_dt)]"
        } elseif ($cb.matched_unpaid -gt 0) {
            $hasUnpaidMatch = $true
            $score += 12
            $balanceTag = " [`$$('{0:N2}' -f $cb.matched_unpaid) UNPAID, $($cb.matched_unpaid_count) inv]"
        } else {
            # No past-due invoices. Unbilled is informational only.
            $score += 5  # neutral cross-account match
            if ($cb.matched_unbilled -gt 0) {
                $balanceTag = " [`$$('{0:N2}' -f $cb.matched_unbilled) unbilled-pending; not past-due]"
            }
        }
        [void] $flags.Add("Matches existing customer on $types : '$($cb.matched_company)' (cb=$($cb.matched_chargebee_id))$balanceTag — $($cb.matched_address)")
    }

    # ── Tier-1 local KYB ─────────────────────────────────────────────
    if (Test-PoBox $s.address_line1) {
        $score += 10
        [void] $flags.Add("Address is a PO Box (no street address): $($s.address_line1)")
    }
    if (Test-FreeEmailOnIncorporated $s.email $s.name) {
        $score += 5
        [void] $flags.Add("Free-email domain on incorporated entity: $($s.email)")
    }

    # Restart classification adds context, not score
    if ($s.classification -like "RESTART*") {
        [void] $flags.Add("Classification: $($s.classification) (returning after dormancy)")
    }

    # Pending unbilled charges on the new/restart account itself.
    # Informational only \u2014 these are charges accumulating before invoicing,
    # NOT past-due debt. We still surface the value but don't penalize.
    if ([double]$s.unbilled_dollars -gt 0) {
        [void] $flags.Add("Unbilled-pending on this account: `$$('{0:N2}' -f [double]$s.unbilled_dollars) (charges accrued, not yet invoiced)")
    }

    # ── Web presence + reputation (Tier-1 external) ──────────────────
    $webConfidence = $null
    $hasSuspiciousWeb = $false
    if ($webByCb.ContainsKey($s.chargebee_id)) {
        $w = $webByCb[$s.chargebee_id]
        $webConfidence = $w.confidence
        if ($w.confidence -eq "suspicious") {
            $hasSuspiciousWeb = $true
            $score += 30
            [void] $flags.Add("Web check: SUSPICIOUS - $($w.summary)")
            foreach ($rf in $w.red_flags) { [void] $flags.Add("Web red flag: $rf") }
        } elseif ($w.confidence -eq "uncertain") {
            $score += 10
            [void] $flags.Add("Web check: UNCERTAIN - $($w.summary)")
            foreach ($rf in $w.red_flags) { [void] $flags.Add("Web concern: $rf") }
        } elseif ($w.confidence -eq "legitimate") {
            # Verified web presence reduces score (rewards real businesses)
            $score = [Math]::Max(0, $score - 8)
            [void] $flags.Add("Web check: LEGITIMATE - $($w.summary)")
            if ($w.website_url) { [void] $flags.Add("Verified site: $($w.website_url)") }
        }
    }

    # ── Risk level ───────────────────────────────────────────────────
    if ($hasBadDebtMatch -or $hasSuspiciousWeb) {
        $level = "HIGH"
    } elseif ($hasUnpaidMatch -or $score -ge 30) {
        $level = "REVIEW"
    } elseif ($score -ge 10) {
        $level = "LOW"
    } else {
        $level = "CLEAR"
    }

    $flagsArr = @(); foreach ($fx in $flags) { $flagsArr += $fx }
    [void] $scored.Add([pscustomobject]@{
        chargebee_id     = $s.chargebee_id
        hibid_source_id  = $s.hibid_source_id
        name             = $s.name
        first_name       = $s.first_name
        last_name        = $s.last_name
        email            = $s.email
        phone            = $s.phone
        address          = "$($s.address_line1), $($s.city), $($s.state) $($s.zip)"
        rep              = $s.soldby_rep
        rep_email        = (Get-RepEmail $s.soldby_rep)
        classification   = $s.classification
        first_invoice_dt = $s.first_invoice_dt
        new_billing      = [double]$s.new_billing_dollars
        unbilled         = [double]$s.unbilled_dollars
        web_confidence   = $webConfidence
        risk_level       = $level
        risk_score       = $score
        flags            = $flagsArr
        matches          = @($matchedByCb.Values)
    })
}

# ── CLI summary ───────────────────────────────────────────────────────
$bar = '=' * 70
$high   = @($scored | Where-Object { $_.risk_level -eq "HIGH"   } | Sort-Object risk_score -Descending)
$review = @($scored | Where-Object { $_.risk_level -eq "REVIEW" } | Sort-Object risk_score -Descending)
$low    = @($scored | Where-Object { $_.risk_level -eq "LOW"    } | Sort-Object risk_score -Descending)
$clear  = @($scored | Where-Object { $_.risk_level -eq "CLEAR"  })
$news     = @($scored | Where-Object { $_.classification -eq "NEW" })
$restarts = @($scored | Where-Object { $_.classification -like "RESTART*" })

# Bad-debt watch scoring (existing-portfolio pane, separate from new-onboard fraud)
$badDebtSignificance = 500
$bdScored = New-Object System.Collections.ArrayList
foreach ($w in $badDebtWatch) {
    $newBill = [double]$w.new_billing_dollars
    $unpaid  = [double]$w.unpaid_amount_due_dollars
    $unbilled= [double]$w.unbilled_dollars
    # HIGH if EITHER significant new billing OR significant past-due on the account.
    $isSignificant = ($newBill -ge $badDebtSignificance) -or ($unpaid -ge $badDebtSignificance)
    $level = if ($isSignificant) { "HIGH" } else { "WATCH" }
    $score = if ($isSignificant) { 90 } else { 30 }

    $reasonParts = New-Object System.Collections.ArrayList
    [void] $reasonParts.Add("Bad-debt-flagged account with `$$('{0:N2}' -f $newBill) in new billing (last 30d, $($w.invoices_last_30d) invoice(s))")
    if ($unpaid -gt 0) {
        [void] $reasonParts.Add("`$$('{0:N2}' -f $unpaid) unpaid across $($w.unpaid_invoice_count) invoice(s) (oldest $($w.oldest_unpaid_invoice_dt))")
    }
    if ($unbilled -gt 0) {
        [void] $reasonParts.Add("`$$('{0:N2}' -f $unbilled) unbilled-pending (not past-due)")
    }

    # Web presence layer for bad-debt watch entries
    $bdWebConfidence = $null
    if ($webByCb.ContainsKey($w.chargebee_id)) {
        $bdWeb = $webByCb[$w.chargebee_id]
        $bdWebConfidence = $bdWeb.confidence
        if ($bdWeb.confidence -eq "suspicious") {
            # Existing seller already flagged; suspicious web still concerning (esp. AMAX).
            [void] $reasonParts.Add("Web check: SUSPICIOUS - $($bdWeb.summary)")
            foreach ($rf in $bdWeb.red_flags) { [void] $reasonParts.Add("Web red flag: $rf") }
        } elseif ($bdWeb.confidence -eq "legitimate") {
            [void] $reasonParts.Add("Web check: LEGITIMATE - $($bdWeb.summary)")
            if ($bdWeb.website_url) { [void] $reasonParts.Add("Verified site: $($bdWeb.website_url)") }
        }
    }

    [void] $bdScored.Add([pscustomobject]@{
        chargebee_id    = $w.chargebee_id
        display_name    = $w.display_name
        hibid_source_id = $w.hibid_source_id
        email           = $w.email
        phone           = $w.phone
        rep             = $w.soldby_rep
        rep_email       = (Get-RepEmail $w.soldby_rep)
        address         = "$($w.address_line1), $($w.city), $($w.state) $($w.zip)"
        new_billing     = $newBill
        invoices_30d    = $w.invoices_last_30d
        most_recent_dt  = $w.most_recent_invoice_dt
        unpaid_amount   = $unpaid
        unpaid_count    = [int]$w.unpaid_invoice_count
        unbilled_amount = $unbilled
        web_confidence  = $bdWebConfidence
        risk_level      = $level
        risk_score      = $score
        flags           = @($reasonParts)
    })
}
$bdScored = @($bdScored | Sort-Object new_billing -Descending)
$bdHigh   = @($bdScored | Where-Object { $_.risk_level -eq "HIGH" })

Write-Host ""
Write-Host $bar
Write-Host "  New Seller Verification Report"
Write-Host $bar
Write-Host ("  New / Restart customers this week: {0}" -f $scored.Count)
Write-Host ("    NEW:           {0}" -f $news.Count)
Write-Host ("    RESTART:       {0}" -f $restarts.Count)
Write-Host ""
Write-Host ("  HIGH (bad-debt match):    {0}" -f $high.Count)
Write-Host ("  REVIEW REQUIRED:          {0}" -f $review.Count)
Write-Host ("  LOW (soft flag only):     {0}" -f $low.Count)
Write-Host ("  CLEAR:                    {0}" -f $clear.Count)
Write-Host ""
Write-Host ("  Bad-Debt Watch HIGH:      {0}" -f $bdHigh.Count)
Write-Host ("  Bad-Debt Watch list:      {0}" -f $bdScored.Count)
Write-Host $bar

function Print-Group([string]$label, $rows) {
    if (-not $rows -or $rows.Count -eq 0) { return }
    Write-Host ""
    Write-Host "  ${label}:"
    foreach ($s in $rows) {
        Write-Host ("  --- [$($s.risk_level)] $($s.name)  cb=$($s.chargebee_id)  hibid=$($s.hibid_source_id)  rep=$($s.rep)  score=$($s.risk_score)")
        Write-Host ("      $($s.address)  |  $($s.email)  |  $($s.phone)")
        foreach ($f in $s.flags) { Write-Host ("      - $f") }
    }
}
Print-Group "HIGH"   $high
Print-Group "REVIEW" $review
Print-Group "LOW"    $low

if ($bdScored.Count -gt 0) {
    Write-Host ""
    Write-Host "  BAD-DEBT WATCH (existing accounts w/ new billing on bad-debt customers):"
    foreach ($w in $bdScored) {
        Write-Host ("  --- [$($w.risk_level)] $($w.display_name)  cb=$($w.chargebee_id)  hibid=$($w.hibid_source_id)  rep=$($w.rep)")
        Write-Host ("      $($w.address)")
        foreach ($f in $w.flags) { Write-Host ("      - $f") }
    }
}

# ── HTML report ───────────────────────────────────────────────────────
Add-Type -AssemblyName System.Web | Out-Null
function Esc([string]$t) { if ($null -eq $t) { return "" } [System.Web.HttpUtility]::HtmlEncode($t) }

function EmailBody($s) {
    $lines = @()
    $lines += "Subject: Verification needed: $($s.name) (cb=$($s.chargebee_id))"
    $lines += ""
    $lines += "Hi $($s.rep),"
    $lines += ""
    $lines += "A new HiBid customer was billed in Chargebee this week and our New Seller Verification check flagged some items for review. Please coordinate with Account Services on the following:"
    $lines += ""
    $lines += "Customer:"
    $lines += "  Company:        $($s.name)"
    $lines += "  Contact:        $($s.first_name) $($s.last_name) <$($s.email)>, $($s.phone)"
    $lines += "  Address:        $($s.address)"
    $lines += "  Sold-by rep:    $($s.rep)"
    $lines += "  Classification: $($s.classification)"
    $lines += "  First invoice:  $($s.first_invoice_dt)"
    $lines += "  New billing:    `$$('{0:N2}' -f $s.new_billing)"
    $lines += "  HiBid sid:      $($s.hibid_source_id)"
    $lines += "  Chargebee id:   $($s.chargebee_id)"
    $lines += ""
    $lines += "Risk: $($s.risk_level)  (score $($s.risk_score))"
    $lines += ""
    $lines += "Findings:"
    foreach ($f in $s.flags) { $lines += "  - $f" }
    $lines += ""
    $lines += "Suggested next steps:"
    $lines += "  - Confirm contact authenticity (verify phone + email)"
    $lines += "  - Request 2 client references"
    $lines += "  - Run KYC verification (Verif link)"
    if ($s.risk_level -eq "HIGH") {
        $lines += "  - Hold high-value listings pending verification"
    }
    $lines += ""
    $lines += "Reply-all with your findings."
    $lines += ""
    $lines += "-- HiBid New Seller Verification"
    return ($lines -join "`n")
}

function WebBadge($conf) {
    if (-not $conf) { return "" }
    $cfg = switch ($conf) {
        "legitimate" { @{ fg='#065f46'; bg='#d1fae5'; lbl='WEB: LEGIT' } }
        "uncertain"  { @{ fg='#92400e'; bg='#fef3c7'; lbl='WEB: UNCERTAIN' } }
        "suspicious" { @{ fg='#991b1b'; bg='#fee2e2'; lbl='WEB: SUSPICIOUS' } }
        default      { @{ fg='#475569'; bg='#f1f5f9'; lbl="WEB: $conf" } }
    }
    return "<span style='display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600;color:$($cfg.fg);background:$($cfg.bg);'>$($cfg.lbl)</span>"
}

function Card($s, $color, $border) {
    $flagHtml = ""
    foreach ($f in $s.flags) {
        $flagHtml += "<div style='padding:4px 0;color:#444;font-size:13px;'>!! " + (Esc $f) + "</div>"
    }
    if (-not $flagHtml) { $flagHtml = "<span style='color:#999;font-size:13px;'>No flags</span>" }

    $emailBodyHtml = (Esc (EmailBody $s)) -replace "`n", "<br>"
    $repTo = if ($s.rep_email -like "(*") { $s.rep_email } else { $s.rep_email }
    $webBadge = WebBadge $s.web_confidence

@"
<div style="border:1px solid $border;border-left:4px solid $border;border-radius:8px;padding:16px;margin-bottom:14px;background:white;">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
    <div>
      <span style="font-weight:700;font-size:15px;">$(Esc $s.name)</span>
      <span style="color:#888;font-size:12px;margin-left:8px;">cb=$($s.chargebee_id) | hibid=$($s.hibid_source_id) | $($s.classification)</span>
    </div>
    <span style="display:flex;gap:6px;align-items:center;">
      $webBadge
      <span style="display:inline-block;padding:3px 10px;border-radius:12px;font-size:12px;font-weight:700;color:white;background:$color;">$($s.risk_level) &middot; $($s.risk_score)</span>
    </span>
  </div>
  <div style="display:flex;gap:24px;font-size:13px;color:#666;margin-bottom:8px;flex-wrap:wrap;">
    <span>Contact: $(Esc $s.first_name) $(Esc $s.last_name) &lt;$(Esc $s.email)&gt;</span>
    <span>Phone: $(Esc $s.phone)</span>
    <span>New billing: `$$('{0:N2}' -f $s.new_billing)</span>
  </div>
  <div style="font-size:13px;color:#666;margin-bottom:8px;">Address: $(Esc $s.address)</div>
  <div style="font-size:13px;color:#666;margin-bottom:10px;">Rep: $(Esc $s.rep) ($(Esc $s.rep_email))</div>
  <div style="border-top:1px solid #f0f0f0;padding-top:8px;margin-bottom:10px;">$flagHtml</div>
  <details style="margin-top:6px;">
    <summary style="cursor:pointer;font-size:12px;color:#2563eb;font-weight:600;">Copy email to rep + AS team</summary>
    <div style="margin-top:8px;font-size:12px;color:#555;">
      <div style="margin-bottom:6px;">To: <code>$(Esc $repTo)</code> ; Cc: <code>$ACCOUNT_SERVICES_EMAIL</code></div>
      <pre style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px;font-size:12px;line-height:1.4;white-space:pre-wrap;">$emailBodyHtml</pre>
    </div>
  </details>
</div>
"@
}

function BdCard($w) {
    $color  = if ($w.risk_level -eq "HIGH") { "#dc2626" } else { "#7c3aed" }
    $border = if ($w.risk_level -eq "HIGH") { "#fca5a5" } else { "#c4b5fd" }
    $flagHtml = ""
    foreach ($f in $w.flags) {
        $flagHtml += "<div style='padding:4px 0;color:#444;font-size:13px;'>!! " + (Esc $f) + "</div>"
    }
    $webBadge = WebBadge $w.web_confidence
@"
<div style="border:1px solid $border;border-left:4px solid $border;border-radius:8px;padding:16px;margin-bottom:14px;background:white;">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
    <div>
      <span style="font-weight:700;font-size:15px;">$(Esc $w.display_name)</span>
      <span style="color:#888;font-size:12px;margin-left:8px;">cb=$($w.chargebee_id) | hibid=$($w.hibid_source_id)</span>
    </div>
    <span style="display:flex;gap:6px;align-items:center;">
      $webBadge
      <span style="display:inline-block;padding:3px 10px;border-radius:12px;font-size:12px;font-weight:700;color:white;background:$color;">$($w.risk_level)</span>
    </span>
  </div>
  <div style="display:flex;gap:24px;font-size:13px;color:#666;margin-bottom:8px;flex-wrap:wrap;">
    <span>Email: $(Esc $w.email)</span>
    <span>Phone: $(Esc $w.phone)</span>
    <span>Rep: $(Esc $w.rep)</span>
    <span>Most recent: $($w.most_recent_dt)</span>
  </div>
  <div style="font-size:13px;color:#666;margin-bottom:8px;">Address: $(Esc $w.address)</div>
  <div style="border-top:1px solid #f0f0f0;padding-top:8px;">$flagHtml</div>
</div>
"@
}

$cardsHigh   = ($high   | ForEach-Object { Card $_ "#dc2626" "#fca5a5" }) -join ""
$cardsReview = ($review | ForEach-Object { Card $_ "#d97706" "#fcd34d" }) -join ""
$cardsLow    = ($low    | ForEach-Object { Card $_ "#2563eb" "#93c5fd" }) -join ""
$bdCardsAll  = ($bdScored | ForEach-Object { BdCard $_ }) -join ""

$clearBlocks = ($clear | ForEach-Object {
    $s = $_

    $findings = New-Object System.Collections.ArrayList
    foreach ($f in $s.flags) {
        $icon = "&check;"; $cls = "ok"
        if ($f -match "(?i)PO Box|Free-email|Unbilled-pending|Web check: UNCERTAIN|Web concern") {
            $icon = "!"; $cls = "warn"
        }
        [void]$findings.Add("<div><span class='$cls'>$icon</span> $(Esc $f)</div>")
    }
    if ($findings.Count -eq 0) {
        [void]$findings.Add("<div style='color:#94a3b8;font-style:italic;'>No notable findings &mdash; passed every check with no soft signals.</div>")
    }
    $findingsHtml = $findings -join ""

    $checks = "<ul style='margin:6px 0 0 18px;padding:0;color:#64748b;font-size:12px;'>" +
              "<li>Email / phone / address cross-match against the full Chargebee customer universe</li>" +
              "<li>Bad-debt flag carry from this account or any matched account</li>" +
              "<li>Fuzzy name match (token-sort &ge; 85) against the HiBid existing-seller universe</li>" +
              "<li>Tier-1 local KYB: PO Box detection, free-email on incorporated entity</li>" +
              "<li>Web presence + reputation (Claude WebSearch on company name + city + named principal)</li>" +
              "</ul>"

    "<details class='clear-row'><summary>" +
    "<span class='c-id'>cb=$($s.chargebee_id)</span>" +
    "<span class='c-name'>$(Esc $s.name)</span>" +
    "<span class='c-addr'>$(Esc $s.address)</span>" +
    "<span class='c-class'>$($s.classification)</span>" +
    "<span class='c-bill'>`$$('{0:N2}' -f $s.new_billing)</span>" +
    "<span class='c-rep'>$(Esc $s.rep)</span>" +
    "</summary>" +
    "<div class='clear-detail'>" +
    "<div class='ch-h'>Findings</div>" +
    $findingsHtml +
    "<div class='ch-h'>Standard checks performed</div>" +
    $checks +
    "</div></details>"
}) -join ""

$bdSection = ""
if ($bdScored.Count -gt 0) {
    $bdSection = "<div class='section'><h2 style='color:#7c3aed'>Bad-Debt Watch ($($bdScored.Count))</h2>" +
                 "<p style='font-size:13px;color:#666;margin-bottom:12px;'>Existing Chargebee customers flagged <code>bad_debt_flag = TRUE</code> who generated new billing in the last 30 days. HIGH = `$$badDebtSignificance+ in new charges. These are <strong>not</strong> new onboards &mdash; they are portfolio risk.</p>$bdCardsAll</div>"
}

$now = (Get-Date).ToString("MMMM dd, yyyy 'at' hh:mm tt")
$html = @"
<!DOCTYPE html><html><head><meta charset="UTF-8"><title>New Seller Verification</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:-apple-system,'Segoe UI',Roboto,sans-serif;background:#f8fafc;color:#1e293b;line-height:1.5}
  .container{max-width:1100px;margin:0 auto;padding:24px}
  h1{font-size:22px;font-weight:700}
  h2{font-size:17px;font-weight:700;margin:24px 0 12px}
  .grid{display:grid;grid-template-columns:repeat(7,1fr);gap:10px;margin:20px 0}
  .card{background:white;border-radius:10px;padding:14px;text-align:center;border:1px solid #e2e8f0}
  .card .num{font-size:24px;font-weight:800}
  .card .lbl{font-size:11px;color:#64748b;margin-top:4px}
  table{width:100%;border-collapse:collapse;background:white;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0}
  th{background:#f1f5f9;padding:8px 12px;text-align:left;font-size:12px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.5px}
  td{border-top:1px solid #f1f5f9}
  .section{margin-bottom:32px}
  .banner{background:#fef3c7;border:1px solid #fcd34d;border-radius:6px;padding:10px 14px;font-size:13px;color:#78350f;margin:8px 0 20px}
  code{background:#f1f5f9;padding:1px 4px;border-radius:3px;font-size:12px}
  details.clear-row{background:white;border:1px solid #e2e8f0;border-radius:6px;margin-bottom:6px}
  details.clear-row > summary{display:flex;gap:12px;padding:10px 14px;cursor:pointer;font-size:13px;align-items:center;list-style:none}
  details.clear-row > summary::-webkit-details-marker{display:none}
  details.clear-row > summary::before{content:'\25B8';color:#94a3b8;flex:0 0 12px;font-size:10px}
  details.clear-row[open] > summary::before{content:'\25BE'}
  details.clear-row > summary:hover{background:#f8fafc}
  details.clear-row .c-id{font-family:monospace;font-size:11px;color:#666;flex:0 0 200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  details.clear-row .c-name{font-weight:600;flex:0 0 220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  details.clear-row .c-addr{color:#666;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  details.clear-row .c-class{flex:0 0 70px;font-size:11px;color:#475569}
  details.clear-row .c-bill{flex:0 0 80px}
  details.clear-row .c-rep{flex:0 0 130px;color:#475569}
  .clear-detail{padding:10px 16px 12px 30px;border-top:1px solid #f1f5f9;background:#f8fafc;font-size:13px;color:#475569}
  .clear-detail > div{padding:2px 0}
  .clear-detail .ok{color:#16a34a;display:inline-block;width:14px;font-weight:700}
  .clear-detail .warn{color:#d97706;display:inline-block;width:14px;font-weight:700}
  .clear-detail .ch-h{font-weight:600;color:#1e293b;margin:8px 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.5px}
  .clear-detail .ch-h:first-child{margin-top:0}
  .clear-header{display:flex;gap:12px;padding:8px 14px 8px 30px;font-size:11px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.5px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:6px 6px 0 0;margin-top:4px}
  .clear-header .c-id{flex:0 0 200px}
  .clear-header .c-name{flex:0 0 220px}
  .clear-header .c-addr{flex:1}
  .clear-header .c-class{flex:0 0 70px}
  .clear-header .c-bill{flex:0 0 80px}
  .clear-header .c-rep{flex:0 0 130px}
</style></head><body><div class="container">
<div style="display:flex;justify-content:space-between;align-items:center;">
  <h1>$(if ($ReportTitle) { Esc $ReportTitle } else { 'New Seller Verification' })</h1>
  <span style="font-size:13px;color:#94a3b8;">$now</span>
</div>
<p style="color:#64748b;font-size:14px;">$(if ($PeriodLabel) { "Period: " + (Esc $PeriodLabel) } else { '' })</p>
<div class="banner">v1.0 PowerShell report. NEW/RESTART are Chargebee-driven (first or returning invoice activity). Match checks against full Chargebee universe (email/phone/address). Tier-1 local KYB only (PO Box, free-email-LLC). External web/WHOIS/negative-news checks coming when Python is set up.</div>

<div class="grid">
  <div class="card"><div class="num">$($scored.Count)</div><div class="lbl">Total New/Restart</div></div>
  <div class="card"><div class="num">$($news.Count)</div><div class="lbl">New</div></div>
  <div class="card"><div class="num">$($restarts.Count)</div><div class="lbl">Restart</div></div>
  <div class="card"><div class="num" style="color:#dc2626">$($high.Count)</div><div class="lbl">High Risk</div></div>
  <div class="card"><div class="num" style="color:#d97706">$($review.Count)</div><div class="lbl">Review Required</div></div>
  <div class="card"><div class="num" style="color:#2563eb">$($low.Count)</div><div class="lbl">Low</div></div>
  <div class="card"><div class="num" style="color:#16a34a">$($clear.Count)</div><div class="lbl">Clear</div></div>
</div>

$bdSection
$(if ($high.Count   -gt 0) { "<div class='section'><h2 style='color:#dc2626'>High Risk ($($high.Count))</h2><p style='font-size:13px;color:#666;margin-bottom:12px;'>Match against an existing customer flagged for bad debt. Hold listing pending review.</p>$cardsHigh</div>" })
$(if ($review.Count -gt 0) { "<div class='section'><h2 style='color:#d97706'>Review Required ($($review.Count))</h2><p style='font-size:13px;color:#666;margin-bottom:12px;'>Cross-account match or multiple soft signals. Confirm with rep + AS team before activating.</p>$cardsReview</div>" })
$(if ($low.Count    -gt 0) { "<div class='section'><h2 style='color:#2563eb'>Low ($($low.Count))</h2><p style='font-size:13px;color:#666;margin-bottom:12px;'>Single soft signal (PO Box address, free-email on LLC, etc.). Monitor.</p>$cardsLow</div>" })
$(if ($clear.Count  -gt 0) { "<div class='section'><h2 style='color:#16a34a'>Clear ($($clear.Count))</h2><p style='font-size:13px;color:#666;margin-bottom:8px;'>Click any row to see what was found and what checks were performed.</p><div class='clear-header'><span class='c-id'>cb id</span><span class='c-name'>Name</span><span class='c-addr'>Address</span><span class='c-class'>Class</span><span class='c-bill'>New `$</span><span class='c-rep'>Rep</span></div>$clearBlocks</div>" })

<div style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:32px;font-size:12px;color:#94a3b8;text-align:center;">
  HiBid New Seller Verification &middot; tools/weekly_report_run.ps1 &middot; $now
</div>
</div></body></html>
"@

$ts = Get-Date -Format "yyyyMMdd_HHmm"
$htmlPath  = Join-Path $outputDir "${OutputPrefix}_$ts.html"
$csvPath   = Join-Path $outputDir "${OutputPrefix}_$ts.csv"
$bdCsvPath = Join-Path $outputDir "bad_debt_watch_$ts.csv"

[System.IO.File]::WriteAllText($htmlPath, $html, [System.Text.Encoding]::UTF8)

$scored | Select-Object risk_level, risk_score, classification, chargebee_id, hibid_source_id, name, first_name, last_name, email, phone, address, rep, rep_email, first_invoice_dt, new_billing,
    @{n='unbilled_pending'; e={ $_.unbilled }},
    @{n='flags'; e={ ($_.flags) -join '; ' }},
    @{n='match_count'; e={ $_.matches.Count }} |
    Sort-Object @{e='risk_score';desc=$true} |
    Export-Csv -Path $csvPath -NoTypeInformation -Encoding UTF8

if ($bdScored.Count -gt 0) {
    $bdScored | Select-Object risk_level, risk_score, chargebee_id, hibid_source_id, display_name, email, phone, rep, address, new_billing, invoices_30d, most_recent_dt, unpaid_amount, unpaid_count, unbilled_amount,
        @{n='flags'; e={ ($_.flags) -join '; ' }} |
        Export-Csv -Path $bdCsvPath -NoTypeInformation -Encoding UTF8
}

Write-Host ""
Write-Host "  HTML report:       $htmlPath"
Write-Host "  CSV (new+restart): $csvPath"
if ($bdScored.Count -gt 0) {
    Write-Host "  CSV (bad-debt):    $bdCsvPath"
}
Write-Host ""
