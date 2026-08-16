# Smith.ai — vendor call notes

- **Date discussed:** 2026-05-15  
- **Follow-up meeting:** Tuesday, **2026-05-20**, **3:00 PM ET**  
- **Attendees / next steps:** Nathan & John (internal architecture); **Erin** to send recap bullets  
- **Granola transcript:** https://notes.granola.ai/t/e2423e9f-f216-499f-99c2-795faf65163c

---

## Service overview & capabilities

- Live agent service starting at **$9/call** for ~**120** monthly calls (**~$900/month** base).
- **AI + live agent** hybrid: **$4.90/call** (**$1.90** AI + **$3** live backup).
- **95% answer rate** by third ring (guarantee).
- **US-based** agents (majority); small **bilingual Mexico** team.
- **Native HubSpot integration**
  - Creates contacts automatically.
  - Logs call summaries as activities.
  - Captures lead qualification data.
- **Call recordings:** included; **free first 30 days**, then **$0.25/call**.
- **Month-to-month**; instructions updatable anytime.

## Proposed implementation strategy

- **Hunt group** with Smith.ai as **overflow**
  - Sales reps’ phones ring first.
  - If no answer by **third ring**, Smith.ai picks up.
  - **Only pay** for calls actually **answered by Smith.ai**.
- **Lead qualification**
  1. Capture basics: name, company, industry, sales volume.
  2. Route **high-value** leads differently than small prospects.
  3. Direct to **free trial** signup or **schedule** sales consultation.
  4. **Round-robin** auto-distribute to reps in HubSpot.
- **Avoid** pushing callers to forms — Smith.ai fills intake directly.
- **Performance cited:** ~**20–25%** call-to-customer conversion; many calls **→ voicemail** today (pain point; live answer as uplift).

## Next steps

- **Nathan & John** — discuss internal **system architecture** decisions.
- **Erin** — send **recap** with discussion bullet points.
- Smith.ai team available for questions before **2026-05-20** follow-up.
