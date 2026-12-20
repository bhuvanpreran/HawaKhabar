# Hawa Khabar (हवा ख़बर, "air news")

Personal alerts for Delhi NCR's winter pollution rules.

Live app: https://6t78nmqqpi.execute-api.ap-southeast-2.amazonaws.com/

## The problem

Delhi's winter brings smog and GRAP, the Graded Response Action Plan. The air quality commission (CAQM) switches restrictions on and off in four stages. Each order is a scanned PDF that says only "invoke Stage X"; what a stage means is in a separate schedule (revision 29.09.2026). Whether your car is off the road depends on its fuel, emission norm and the districts you drive in. People find out from headlines that can't answer "does this apply to me?"

## What it does

You describe yourself in one sentence ("2017 diesel Creta, live in Noida, work in Gurugram, son in class 4") and give an email. When CAQM issues an order, Hawa Khabar reads it, works out what changes for you, and emails you only if something does. The email says what is new and what is lifted, and quotes the rule. If the air suggests a higher stage is coming, you get a heads-up first. A chat assistant answers questions and can update your profile.

## Built on AWS

An admin uploads an order PDF to **S3**, which triggers a **Lambda** (three in all: API, order processing, air monitor). **API Gateway HTTP API** serves the page and JSON. **DynamoDB** (one table) holds profiles, orders and sent alerts. **EventBridge Scheduler** runs the air monitor every 15 minutes. **SNS** sends email, with a per-user filter policy so people only get their own messages. **SSM Parameter Store** keeps the admin passcode and data.gov.in key. Deployed with **AWS SAM** in ap-southeast-2.

**Amazon Bedrock**: our account's Claude and Nova quota on the Converse API is 0, so we use Bedrock's OpenAI-compatible endpoint with open models. Qwen3-VL 235B reads the scanned order pages (JPEG scans pulled straight out of the PDF bytes). Mistral Large 3 parses profiles and writes the email greeting. Kimi K2.5 runs the chat agent; it got 5 of 5 on our checked questions, where Mistral and Qwen each got one wrong.

## Designed so it can't make up a rule

Matching a profile to the rules is plain code, not a model. Every fact and quoted clause in an email comes from code; the model only writes the greeting. The chat agent gets the current stage, air reading and your situation before it answers, can search the full schedule text, and is forced to retry, then refuse, if it cites a rule number that doesn't exist. It won't state fines or firecracker bans from memory, because those aren't in the schedule.

## Design and usability

Our users are not technical. Sign-up is one sentence (or a short form), checked before saving, with no password. The app and the emails explain each rule in everyday words, with the official clause underneath for anyone who wants it. On a new device, "Email me my link" signs you in.

## Does it work

Tested end to end on AWS with this winter's three real CAQM orders: Stage II (2 Nov 2026), Stage III (6 Nov, at AQI 382) and its revocation (17 Nov, AQI 204). The Noida diesel Creta owner who works in Gurugram got the Stage III alert (car restricted, class 4 hybrid, possible 50% work from home) and a "can be driven again" email on revocation. A 2022 petrol BS-VI owner in Delhi got nothing. Unit tests cover matching and the CPCB parser.

## Honest limits

- Until a data.gov.in key is stored, the air number is an Open-Meteo estimate on a ~45 km grid, labelled as an estimate. With the key, it uses live CPCB station readings.
- Email only: SMS in India needs DLT registration.
- School rules are finally set by state circulars.
- Not legal advice.
