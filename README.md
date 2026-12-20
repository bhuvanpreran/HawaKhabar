# Hawa Khabar (हवा ख़बर, "air news")

Every winter, Delhi NCR's air quality commission (CAQM) switches pollution restrictions on and off in four stages under GRAP, the Graded Response Action Plan. The orders are scanned PDFs that only say "invoke Stage X". What that stage actually means for you is in a separate schedule (revision 29.09.2026): which cars are off the road, which classes go hybrid, who may work from home. Most people find out from a news headline that doesn't say whether it applies to them. Hawa Khabar reads each order, checks it against each person's profile (car fuel, year and emission norm, home and work district, children's class, health conditions), and emails only the people whose day actually changes, quoting the exact rule. It also warns early when the forecast or measured air suggests a higher stage is coming. A chat assistant answers questions and can update your profile.

Formerly GRAP Watch. Built for AWS Winter Hacks (WeMakeDevs).

**Live app:** https://6t78nmqqpi.execute-api.ap-southeast-2.amazonaws.com/

## How it works

1. You describe yourself in one sentence ("I drive a 2017 diesel Creta from Noida to Gurugram, my son is in class 4") or fill a short form. A model turns the sentence into a profile; you check it and add an email.
2. An admin uploads a new CAQM order PDF. The upload lands in S3 and triggers the `onOrder` Lambda.
3. `onOrder` pulls the JPEG page scans straight out of the PDF bytes (no rendering) and a vision model reads them: action (invoke, revoke, other), stage, stages in force after, date, and the operative sentence.
4. Plain code (`src/match.mjs`) matches the stages in force against every profile using `src/rules.json`, which holds each rule with its verbatim clause from the schedule. It compares the result with what applied before.
5. Only people whose restrictions changed get an email through SNS, listing what is new, what is lifted, and the official wording of each rule.
6. Every 15 minutes `aqiTick` checks the air forecast (and CPCB station readings, if a key is set). If a higher stage looks likely, it sends a heads-up to the people that stage would affect.

## Architecture

```
 Browser ──> API Gateway (HTTP API) ──> Lambda api ──> DynamoDB (one table)
                                          │   │
                                          │   └──> Bedrock (profile parsing, chat agent)
                                          └──> SNS subscribe / sign-in link email

 Admin upload ──> S3 orders/ ──> Lambda onOrder ──> Bedrock (read scanned order)
                                       │
                                       ├──> match.mjs + rules.json (plain code)
                                       └──> SNS topic ──filter policy per user──> email

 EventBridge Scheduler (15 min) ──> Lambda aqiTick ──> Open-Meteo forecast, CPCB feed
                                          └──> SNS heads-up email

 SSM Parameter Store: admin passcode, data.gov.in key
```

## AWS services

| Service | Use |
|---|---|
| AWS Lambda | Three functions: `api` (page and JSON routes), `onOrder` (reads an uploaded order, sends alerts), `aqiTick` (air monitor) |
| Amazon API Gateway (HTTP API) | Serves the single-page app and the JSON API |
| Amazon S3 | Stores order PDFs; an upload under `orders/` triggers `onOrder` |
| Amazon DynamoDB | One table: profiles, orders, current stage, latest air reading, sent alerts |
| Amazon EventBridge Scheduler | Runs `aqiTick` every 15 minutes |
| Amazon SNS | Email alerts; each subscription has a filter policy so a user only gets their own messages |
| AWS Systems Manager Parameter Store | Admin passcode (`/hawakhabar/admin-key`), optional data.gov.in key (`/hawakhabar/datagov-key`) |
| Amazon Bedrock | Reads scanned orders, parses profiles, writes the email greeting, runs the chat agent |
| AWS SAM | Deployment (stack `hawakhabar`, region ap-southeast-2) |

## A note on Bedrock

This account's token quota for Claude and Nova on the Bedrock Converse API is 0. So the app calls Bedrock's OpenAI-compatible "mantle" endpoint in us-east-1 (`src/bedrock.mjs`, SigV4-signed) with open models:

- **Qwen3-VL 235B** reads the scanned order pages.
- **Mistral Large 3** parses the one-sentence profile and writes the email greeting.
- **Kimi K2.5** runs the chat agent. It got 5 of 5 on a set of checked questions; Mistral and Qwen each got one wrong.

Matching is plain code, not a model, so it cannot invent a restriction. The facts and verbatim clauses in every email come from code; the model only writes the greeting. If Bedrock is down, emails go out from the code template alone.

The chat agent has eight tools: `get_grap_status`, `get_air_quality`, `check_my_situation`, `what_if_stage`, `search_rules` (keyword search over the full schedule text), `list_orders`, `update_my_profile`, `set_alerts`. Guards: the current stage, air quality and the user's situation are loaded before the first turn; an answer citing a rule id that doesn't exist forces one retry, then a refusal; laws outside the schedule (fines, firecracker bans) are never stated from memory.

## Privacy

There are no passwords. Each user gets a private key: an id derived from their email plus a random token. Lose it and "Email me my link" sends a sign-in link to the address on file. Admin routes (uploading orders, demo controls) need the passcode stored in SSM.

## Repo layout

```
src/            Lambda code
  handlers.mjs  api, onOrder, aqiTick
  match.mjs     profile x stages -> impacts (plain code)
  rules.json    rules with verbatim clauses, schedule rev. 29.09.2026
  schedule.txt  full schedule text, searched by the agent
  orders.mjs    order extraction (vision model)
  pdfimages.mjs JPEG page scans out of PDF bytes
  agent.mjs     chat agent and tools
  bedrock.mjs   Bedrock mantle client
  aqi.mjs       Open-Meteo estimate and India AQI breakpoints
  cpcb.mjs      CPCB station readings via data.gov.in
  profile.mjs   one-sentence profile parsing
  advice.mjs    email text
  web/index.html the app
template.yaml   SAM template
test/           unit tests
orders/         the real CAQM PDFs used for testing
RESEARCH.md     verified research with sources
```

## Run tests

```
node test/match.test.mjs
node test/cpcb.test.mjs
```

## Deploy

```
sam build && sam deploy --stack-name hawakhabar --resolve-s3 --capabilities CAPABILITY_IAM --region ap-southeast-2
aws ssm put-parameter --name /hawakhabar/admin-key --type SecureString --value <passcode>
# optional, for live CPCB station readings:
aws ssm put-parameter --name /hawakhabar/datagov-key --type SecureString --value <data.gov.in key>
```

## Tested end to end

On AWS, with the three real CAQM orders in `orders/` (2 Nov 2026 Stage II; 6 Nov 2026 Stage III at AQI 382; 17 Nov 2026 revocation at AQI 204):

- A 2017 diesel Creta owner living in Noida and working in Gurugram got the Stage III alert (car restricted, class 4 goes hybrid, possible 50% work from home) and a "can be driven again" email on revocation.
- A 2022 petrol BS-VI owner in Delhi got nothing, because nothing changed for them.

## Limits

- Live CPCB station readings switch on only after a data.gov.in API key is stored. Until then the air quality number is an Open-Meteo estimate on a grid of about 45 km, and the app says so.
- Email only. SMS to India needs DLT registration.
- School rules are finally set by state education circulars, which can differ from the schedule.
- Not legal advice. Check the official order on caqm.nic.in.
