"""
HTML report generator for the weekly seller review.
Produces a self-contained HTML file you can open in any browser.
"""

from datetime import datetime
import html


def fmt_date(dt_int):
    if not dt_int:
        return "N/A"
    s = str(dt_int)
    if len(s) != 8:
        return s
    return f"{s[4:6]}/{s[6:8]}/{s[0:4]}"


def esc(text):
    return html.escape(str(text)) if text else ""


def generate_report(scored_sellers, all_checks, output_path, from_dt, to_dt):
    high = [s for s in scored_sellers if s["risk_level"] == "HIGH"]
    med = [s for s in scored_sellers if s["risk_level"] == "MEDIUM"]
    low = [s for s in scored_sellers if s["risk_level"] == "LOW"]
    clean = [s for s in scored_sellers if s["risk_level"] == "CLEAN"]
    total = len(scored_sellers)

    now = datetime.now().strftime("%B %d, %Y at %I:%M %p")

    def seller_card(seller, color, border_color):
        flags_html = ""
        for flag in seller.get("flags", []):
            flags_html += f'<div style="padding:4px 0;color:#555;font-size:13px;">⚠️ {esc(flag)}</div>'

        web_badge = ""
        wc = seller.get("web_confidence")
        if wc:
            wc_colors = {
                "legitimate": ("#065f46", "#d1fae5"),
                "uncertain": ("#92400e", "#fef3c7"),
                "suspicious": ("#991b1b", "#fee2e2"),
            }
            fg, bg = wc_colors.get(wc, ("#555", "#f0f0f0"))
            web_badge = (
                f'<span style="display:inline-block;padding:2px 8px;'
                f'border-radius:4px;font-size:11px;font-weight:600;'
                f'color:{fg};background:{bg};">Web: {wc.upper()}</span>'
            )

        return f"""
        <div style="border:1px solid {border_color};border-left:4px solid {border_color};
                    border-radius:8px;padding:16px;margin-bottom:12px;background:white;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <div>
                    <span style="font-weight:700;font-size:15px;">{esc(seller.get('name',''))}</span>
                    <span style="color:#888;font-size:12px;margin-left:8px;">
                        #{seller['source_id']}
                    </span>
                </div>
                <div style="display:flex;gap:8px;align-items:center;">
                    {web_badge}
                    <span style="display:inline-block;padding:3px 10px;border-radius:12px;
                                 font-size:12px;font-weight:700;color:white;background:{color};">
                        Score: {seller['risk_score']}
                    </span>
                </div>
            </div>
            <div style="display:flex;gap:24px;font-size:13px;color:#666;margin-bottom:8px;flex-wrap:wrap;">
                <span>📍 {esc(seller.get('city_name','Unknown'))}, {esc(seller.get('state_name',''))}</span>
                <span>📅 Onboarded: {fmt_date(seller.get('onboarded_dt'))}</span>
                <span>👤 Rep: {esc(seller.get('soldby_rep','N/A'))}</span>
                <span>🏷️ Auctions: {seller.get('auction_count', 0)}</span>
            </div>
            <div style="border-top:1px solid #f0f0f0;padding-top:8px;">
                {flags_html if flags_html else '<span style="color:#999;font-size:13px;">No flags</span>'}
            </div>
        </div>
        """

    high_cards = "".join(seller_card(s, "#dc2626", "#fca5a5") for s in high)
    med_cards = "".join(seller_card(s, "#d97706", "#fcd34d") for s in med)
    low_cards = "".join(seller_card(s, "#2563eb", "#93c5fd") for s in low)

    clean_rows = ""
    for s in clean:
        clean_rows += f"""
        <tr>
            <td style="padding:6px 12px;font-size:13px;">{s['source_id']}</td>
            <td style="padding:6px 12px;font-size:13px;">{esc(s.get('name',''))}</td>
            <td style="padding:6px 12px;font-size:13px;color:#666;">
                {esc(s.get('city_name',''))}, {esc(s.get('state_name',''))}
            </td>
            <td style="padding:6px 12px;font-size:13px;">{fmt_date(s.get('onboarded_dt'))}</td>
            <td style="padding:6px 12px;font-size:13px;">{esc(s.get('soldby_rep',''))}</td>
        </tr>"""

    high_section = "" if not high else f"""
    <div class="section">
        <h2 style="color:#dc2626;">🔴 High Risk ({len(high)})</h2>
        <p style="font-size:13px;color:#666;margin-bottom:12px;">
            These sellers require immediate review. Do not activate until investigated.
        </p>
        {high_cards}
    </div>
    """

    med_section = "" if not med else f"""
    <div class="section">
        <h2 style="color:#d97706;">🟡 Medium Risk ({len(med)})</h2>
        <p style="font-size:13px;color:#666;margin-bottom:12px;">
            Flagged for one or more signals. Review before full activation.
        </p>
        {med_cards}
    </div>
    """

    low_section = "" if not low else f"""
    <div class="section">
        <h2 style="color:#2563eb;">🔵 Low Risk ({len(low)})</h2>
        <p style="font-size:13px;color:#666;margin-bottom:12px;">
            Minor flags. Monitor but likely safe to proceed.
        </p>
        {low_cards}
    </div>
    """

    clean_section = "" if not clean else f"""
    <div class="section">
        <h2 style="color:#16a34a;">🟢 Clean ({len(clean)})</h2>
        <p style="font-size:13px;color:#666;margin-bottom:12px;">
            No fraud signals detected. Standard onboarding can proceed.
        </p>
        <table>
            <thead>
                <tr>
                    <th>ID</th><th>Name</th><th>Location</th>
                    <th>Onboarded</th><th>Sales Rep</th>
                </tr>
            </thead>
            <tbody>{clean_rows}</tbody>
        </table>
    </div>
    """

    report_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>New Seller Verification — {fmt_date(from_dt)} to {fmt_date(to_dt)}</title>
<style>
  * {{ margin:0; padding:0; box-sizing:border-box; }}
  body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
         background: #f8fafc; color: #1e293b; line-height: 1.5; }}
  .container {{ max-width: 1000px; margin: 0 auto; padding: 24px; }}
  h1 {{ font-size: 22px; font-weight: 700; }}
  h2 {{ font-size: 17px; font-weight: 700; margin: 24px 0 12px; }}
  .summary-grid {{ display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin: 20px 0; }}
  .summary-card {{ background: white; border-radius: 10px; padding: 16px; text-align: center;
                   border: 1px solid #e2e8f0; }}
  .summary-card .num {{ font-size: 28px; font-weight: 800; }}
  .summary-card .label {{ font-size: 12px; color: #64748b; margin-top: 4px; }}
  table {{ width: 100%; border-collapse: collapse; background: white; border-radius: 8px;
           overflow: hidden; border: 1px solid #e2e8f0; }}
  th {{ background: #f1f5f9; padding: 8px 12px; text-align: left; font-size: 12px;
       font-weight: 600; color: #475569; text-transform: uppercase; letter-spacing: 0.5px; }}
  tr:hover {{ background: #f8fafc; }}
  td {{ border-top: 1px solid #f1f5f9; }}
  .section {{ margin-bottom: 32px; }}
</style>
</head>
<body>
<div class="container">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
        <h1>🔍 New Seller Verification</h1>
        <span style="font-size:13px;color:#94a3b8;">{now}</span>
    </div>
    <p style="color:#64748b;font-size:14px;margin-bottom:20px;">
        Period: {fmt_date(from_dt)} → {fmt_date(to_dt)}
    </p>

    <div class="summary-grid">
        <div class="summary-card">
            <div class="num" style="color:#1e293b;">{total}</div>
            <div class="label">Total New</div>
        </div>
        <div class="summary-card">
            <div class="num" style="color:#dc2626;">{len(high)}</div>
            <div class="label">High Risk</div>
        </div>
        <div class="summary-card">
            <div class="num" style="color:#d97706;">{len(med)}</div>
            <div class="label">Medium Risk</div>
        </div>
        <div class="summary-card">
            <div class="num" style="color:#2563eb;">{len(low)}</div>
            <div class="label">Low Risk</div>
        </div>
        <div class="summary-card">
            <div class="num" style="color:#16a34a;">{len(clean)}</div>
            <div class="label">Clean</div>
        </div>
    </div>

    {high_section}
    {med_section}
    {low_section}
    {clean_section}

    <div style="border-top:1px solid #e2e8f0;padding-top:16px;margin-top:32px;
                font-size:12px;color:#94a3b8;text-align:center;">
        HiBid New Seller Verification &middot; {now}
    </div>
</div>
</body>
</html>"""

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(report_html)

    return output_path
