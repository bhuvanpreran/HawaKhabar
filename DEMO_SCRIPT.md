# Hawa Khabar demo video script

Target length: 2:45 (hard limit 3:00). Narration: about 360 words, read at a calm pace (about 140 words a minute) with short pauses.

App: https://6t78nmqqpi.execute-api.ap-southeast-2.amazonaws.com/
Admin: same URL ending `#admin`

## The story in one paragraph

Asha lives in Noida. She drives a 2017 diesel Creta (BS-IV), her daughter is in class 4, she works in Gurugram, and her father has asthma. Ravi lives in Delhi and drives a 2022 petrol car (BS-VI). Today Stage II is on, so Asha can drive. First the air forecast turns bad and Asha gets a heads-up that Stage III may be coming. Then we replay the real 6 Nov 2026 Stage III order: Asha gets an alert, Ravi gets nothing. Then the real 17 Nov order: Stage III lifted, the Creta can be driven again. Then the Ask assistant, and a short look at how it runs on AWS.

## Admin button order (this is how the backend works; do not change it)

1. **Reset demo** first, so Stage II is on.
2. **Send a heads-up (simulated bad-air forecast)**. Only works while Stage II is on, because it warns about Stage III. Must come before the Stage III replay.
3. **Replay: Stage III switched on (6 Nov order)**.
4. **Replay: Stage III lifted (17 Nov order)**. Only produces an alert if Stage III was on, so it must come after step 3.

Each replay takes about 20 seconds before the alert shows under "Your alerts" on Asha's Today screen. Alerts always appear there for the signed-in user. An email only arrives if Asha's profile uses a real, confirmed address.

## Recording checklist (do all of this before pressing record)

1. Close every other browser tab and turn off notifications (macOS Focus mode on).
2. Tab A, normal window: open the app, go to the **You** tab and sign in as Asha. Confirm Today says "Your day, Asha".
3. Tab B, same window: open the app URL ending `#admin`, type the passcode and keep it unlocked. Do not show the passcode on camera.
4. In Tab B press **Reset demo**. Back in Tab A, reload and confirm the starting state: hero shows **Stage II**, the Creta row says "Yes, carry your PUC", and "Your alerts" is empty.
5. Make sure Ravi exists as a subscriber (Delhi, 2022 petrol car). If Reset demo does not set him up, sign him up once from a private window before recording.
6. Private window (signed out) for shots 2 and 3: open the app so the signed-out Today screen and the setup step can be recorded cleanly. Record these as a separate clip and cut them in.
7. Set browser zoom (Cmd and +) so the phone-width column fills most of the frame height. Use the same zoom in every window.
8. Only if Asha's profile uses a real, confirmed email address: have that inbox open in Tab C so an email can be shown arriving. Otherwise skip the inbox; "Your alerts" on Today is enough.
9. Record the screen at 1080p or higher. Record narration separately if possible and lay it over the screen recording; it is easier to keep under 3:00.

## Shot list

| # | Time | On screen | Action | Narration |
|---|------|-----------|--------|-----------|
| 1 | 0:00-0:15 | Black title card: "Delhi's pollution rules change overnight." Then fade to the signed-out Today screen. | None. Hold the card for about 5 seconds. | "Every winter, Delhi's air gets so bad the government issues emergency rules, often overnight. Your car is suddenly banned, school goes online, and you find out from a fine or a locked school gate." |
| 2 | 0:15-0:28 | Private window, signed-out Today: colored "Stage II" hero with the 4-step ladder (Poor air, Very poor, Severe, Emergency). | Move the cursor along the ladder. Click "What do the stages mean?", let the "How this works" explainer show for 2 seconds, close it. | "This is Hawa Khabar, which means air news. These rules are called GRAP: four stages, from poor air to emergency. Today Stage Two is on. But what does that mean for you?" |
| 3 | 0:28-0:40 | Private window: the one-sentence box, then setup step 2 on the You tab. | Type (or paste): "I live in Noida, drive a 2017 diesel Creta, my daughter is in class 4, I work in Gurugram and my father has asthma." Click "Next: check my details". Show the "Here's what we understood" chips. Hover "Save and start alerts" (no need to submit on camera). | "Asha types one sentence about her life. The app understands it, shows what it heard, and she saves her email." |
| 4 | 0:40-0:52 | Tab A, signed in: "Your day, Asha" with four rows. | Move down the rows slowly. Tap the Creta row, show the rules and "See the official wording", then go back. | "Now the screen speaks to her day, not to a rulebook. She can drive, with her pollution certificate. School is open. Tap any row to see the exact rule and the official wording." |
| 5 | 0:52-1:04 | Tab B (Admin), then Tab A (Today). Stage II must still be on. | In Tab B click **Send a heads-up (simulated bad-air forecast)**. Switch to Tab A, cut the wait, show the heads-up under "Your alerts". | "The air forecast turns bad. Before any order, Asha gets a heads-up: Stage Three may be coming, plan ahead." |
| 6 | 1:04-1:32 | Tab B, then Tab A. | Click **Replay: Stage III switched on (6 Nov order)**. Switch to Tab A. Wait for the new alert under "Your alerts" (about 20 seconds; cut the wait). Show the alert text and the Stage III hero. If the Admin result lists who was alerted and who was skipped, cut back to it for 3 seconds to show Ravi skipped. Optional: show the email in Tab C. | "Then, on the sixth of November, the government really did switch on Stage Three. We replay that real order. Asha gets an alert: her Creta can't be driven in Noida or Gurugram, class four goes hybrid, and her office may go half work from home. Ravi, in Delhi with a newer petrol car, gets nothing. His day didn't change, so we stay quiet." |
| 7 | 1:32-1:42 | Tab B, then Tab A. | Click **Replay: Stage III lifted (17 Nov order)**. Switch to Tab A, cut the wait, show the new alert and the hero back on Stage II. | "On the seventeenth, Stage Three was lifted. Asha hears: your Creta can be driven again. Stage Two is still on." |
| 8 | 1:42-2:02 | Tab A, **Ask** tab. | Type "What if Stage IV comes?" and send. Hold on the green ticks ("Checked the stage", "Ran a what-if (Stage IV)", "Looked up the official rules"), the bold one-line verdict, and the rule chips. Then type "I sold the Creta and bought a Nexon EV", send, and show the profile update confirmation. | "She can also just ask. What if Stage Four comes? The assistant checks the stage, runs a what-if, looks up the official rules, then answers in one line. Tell it you sold the Creta for an electric car, and her profile updates." |
| 9 | 2:02-2:10 | Tab A, **Air** tab, then **Updates** tab. | Show the 48-hour forecast bars and stage lines for 4 seconds. Tap Updates, scroll the three orders. | "The Air tab shows the next forty-eight hours. Updates lists every real order, read straight from the official documents." |
| 10 | 2:10-2:35 | Architecture diagram from the design doc (https://claude.ai/artifact/XKB34QorT5XQy1rueJzBYD), optionally a 3-second flash of the AWS console Lambda list. | Pan slowly across the diagram, left to right, in the order of the narration. | "Under the hood, it runs on AWS. Uploading an order to S3 triggers Lambda. A Bedrock vision model reads the scanned pages. Then plain code matches the rules, so nothing is invented. DynamoDB stores state, SNS sends the emails, EventBridge checks the air every fifteen minutes, and it's all deployed with SAM." |
| 11 | 2:35-2:45 | Tab A, Today screen for Asha. Then end card: "Hawa Khabar" and the app URL. | None. | "Hawa Khabar. Clear answers about Delhi's air rules, and a message only when your day changes." |

## Fallback notes

- **Replay takes longer than 20 seconds:** keep recording, but cut the waiting in the edit. Cut straight from the button click to the alert appearing. Do not narrate over a spinner.
- **Heads-up does nothing:** Stage II is probably not on. Press **Reset demo**, reload Tab A, confirm Stage II, and press the heads-up again.
- **Replay does not land after 60 seconds:** press **Reset demo**, reload Tab A, confirm Stage II, and record shots 5 to 7 again in the same order (heads-up, Stage III on, Stage III lifted). Rerecording is quicker than explaining a failure.
- **"Stage III lifted" sends nothing:** Stage III was not on. Run the Stage III replay first.
- **Ask answer is slow:** cut from pressing send to the finished answer. If the answer is long, hold only on the first line and the green ticks.
- **Running long:** shorten shot 9 first (Air only, skip Updates), then the explainer in shot 2. Never cut the Ravi line in shot 6: it shows the app stays quiet when nothing changes.
- **After recording:** press **Reset demo** so the Nexon change from shot 8 does not stay in Asha's profile.

## What each judging area sees

- Idea and impact: shot 1 (the problem) and shot 6 (only Asha hears, Ravi does not).
- Built on AWS: shot 10.
- Design and usability: shots 2 to 4 (plain words, one sentence to set up) and shot 8.
- Execution: shots 5 to 7 run the heads-up and replay the real 6 Nov and 17 Nov orders on the live app.
