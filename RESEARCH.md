# GRAP Watch: research findings (20 Dec 2026)

Fact-checked web research: 25 sources, 25 claims checked with 3 votes each, 21 confirmed, 4 refuted.
Verified: parts 1-3. Parts 4-5 (AWS limits, existing apps, fines) produced no verified claims; see "Unverified" below.

## 1. GRAP rules

- **Schedule in force:** "Revised GRAP for NCR, September 2026", dated 29.09.2026. Replaces the 21.11.2025 and 13.12.2024 schedules. It is the third revision in three winters, so measures must never be hardcoded without a schedule version.
  Source: https://caqm.nic.in/landingpage/pages/grap/grap-schedule
- **Stage bands (Delhi AQI):** I = 201-300 (Poor), II = 301-400 (Very Poor), III = 401-450 (Severe), IV = >450 (Severe+).
- **Stages are cumulative.** Invoking III adds to I+II. Revoking a stage keeps the lower ones. **Revoking Stage IV leaves Stage III (and its car restrictions) in force** unless Stage III is revoked separately.
  Sources: Stage III order 13.12.2025 ("in addition to the Stage-I and II actions already in force"); revocation order 17.11.2026.
- **Action counts:** 25 / 8 / 10 / 5 under Stages I-IV. DG-set rules and inter-state bus restrictions moved to Stage I.
- **Car restriction (BS-III petrol / BS-IV diesel LMVs):** extended to Sonipat, alongside Gurugram, Faridabad, Ghaziabad, Gautam Budh Nagar. Stage III also restricts BS-IV-and-below diesel LCV/MGV goods vehicles registered outside Delhi.
  Caveat: comes from an All India Radio summary. The schedule PDF itself could not be opened by the research agents. **Read the real schedule before encoding rules.**
- **Supreme Court, Dec 2024:** directed Stage III above AQI 350 and Stage IV above 400. Unknown if still binding under the 2025/2026 schedules; recent CAQM order titles use 401-450 / >450.

## 2. CAQM orders as data

- **Orders don't list measures.** They invoke "all actions under Stage-X of the extant schedule of GRAP" by reference. At most they amend single action points. Measures (car bans, construction, schools) come from the schedule, not orders.
- **PDFs are hybrid scans.** Order pages 1-8 are 200-DPI JPEG scans with a garbled hidden OCR layer (e.g. "AQI:3O1-4OO"). Order number suffix is handwritten. Schedule pages are born-digital text. Orders are 3-6 MB; schedules 0.5-0.9 MB.
- **Labels are unreliable.** 02.11.2026 subject line called Stage II "Poor" while the body said "Very Poor". Key on stage number, not category words or titles.
- **caqm.nic.in can't be scraped with a plain GET.** Angular SPA; its API needs an encrypted payload. A PDF downloads fine once its GUID URL is known. **So orders get into the system by admin upload to S3.**
- **Decisions use observed AQI + IMD/IITM forecasts, within the day.** 13.12.2025: Stage III at 10 AM when hourly AQI hit 401; Stage IV the same evening at ~441-448 (pre-emptive, below 450). Revocation is discretionary (Stage III revoked 26.11.2025 citing forecasts and disruption).
- **Not every order is a stage change.** 30.10.2026 was a "precautionary measures" order.

### Real order timeline (test fixtures and demo material)

| Date | Event |
|---|---|
| 14.10.2025 | Stage I |
| 19.10.2025 | Stage II |
| 11.11.2025 | Stage III (Dec 2024 schedule) |
| 21.11.2025 | Nov 2025 schedule issued |
| 26.11.2025 | Stage III revoked (AQI 327) |
| 13.12.2025 | Stage III 10 AM (AQI 401), Stage IV same evening |
| 24.12.2025 | Stage IV revoked |
| 21.10.2026 | Stage I |
| 30.10.2026 | Precautionary order (not a stage change) |
| 02.11.2026 | Stage II (AQI 324) |
| 06.11.2026 | Stage III |
| 17.11.2026 | Stage III revoked |
| 20.12.2026 | Stage II still in force; Delhi AQI 307 at 17:00 |

Sample order PDF: https://caqm.nic.in/FileUploadDomain/WebsiteDocument/GRAP/GRAP%20Orders/011a2816-839f-43e5-99df-e5a4019b6bb2.pdf (02.11.2026, Stage II)

## 3. Schools

- **School rules come from separate state/UT education circulars, not CAQM orders.** They change within hours.
- Delhi DoE, 13.12.2025: circular 1053 (Stage III) = hybrid up to Class V. Circular 1054 (after Stage IV) reportedly hybrid up to IX and XI. Circular 1056 (15.12.2025) = Nursery-V online only.
- Haryana and UP districts (Gurugram, Noida, etc.) issue their own orders. Not researched.
  Source: https://www.edudel.nic.in/upload/upload_2025_26/1053_dt_13122025.pdf

## 4. Air quality data

- **Official AQI for GRAP:** CPCB daily bulletin, 24-hour average at 4 PM over ~38-40 Delhi stations. CAQM also uses an hourly-updated Delhi figure during the day.
- **Open-Meteo:** for Delhi uses CAMS Global, ~45 km grid, 3-hourly, updates every 12 h. Real values ~5 days out. No key; free under 10k calls/day; attribution required. **One grid cell ≈ all of Delhi, so it can't reproduce CPCB's station average.**
- **Official forecast (AQEWS / AIRWISE-Delhi, IITM):** ~85% accurate for "very poor or worse" (>300) on Day 1, but caught only 5 of 14 "severe" days in 2024-25. No API.
- **Conclusion:** nothing can reliably predict Stage III/IV. A forecast can flag "risk of escalation", labelled as an estimate. Never promise a stage prediction.

## 5. Unverified (check before using in pitch or code)

- Bedrock Converse document limits, scanned-PDF handling, model access for new accounts, Claude availability in ap-south-1 via cross-region inference.
  Starting points: https://docs.aws.amazon.com/bedrock/latest/userguide/inference-api-restrictions.html, https://aws.amazon.com/blogs/machine-learning/access-anthropic-claude-models-in-india-on-amazon-bedrock-with-global-cross-region-inference
- SNS SMS to India needs sender-ID / DLT registration: https://docs.aws.amazon.com/sms-voice/latest/userguide/registrations-sms-senderid-india.html. Plan for email only.
- India NAQI PM2.5/PM10 breakpoints, data.gov.in CPCB API, OpenAQ.
- Existing GRAP alert apps (Sameer, AQI.in, IQAir, bots).
- Fines and challan numbers. Unverified leads: Delhi traffic police ~Rs 1 crore fines after GRAP-3 (The Federal); Rs 84 crore PUC fines Oct 14-Nov 18 (Tribune). MV Act section and fine amount not confirmed.

## Refuted claims (don't use)

- "CAQM only acts after observed AQI crosses the threshold." False: Stage IV on 13.12.2025 came at ~441-448.
- "Hardcoded rules should come from the Nov 2025 schedule." False: the Sept 2026 schedule supersedes it.
- "The CPCB bulletin embeds a parseable 3-day IITM forecast." Refuted.
