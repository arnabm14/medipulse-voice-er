# MediPulse Voice ER - Multilingual Emergency & Lab Voice Triage Agent

Built for **Track 1 (The Voice AI Agent)** of the **Twilio Voice AI Hackathon** (`twilio.devpost.com`).

MediPulse Voice ER is a real-time, multilingual voice symptom triage and blood-test lab explainer powered by **Twilio ConversationRelay**, **Cloudflare Workers WebSockets**, a **deterministic clinical red-flag safety engine**, and **Gemini 2.5 Flash**.

## Live Endpoints

- **Live Voice Console & ConversationRelay Wire Simulator:** https://medipulse-voice.pages.dev/
- **Twilio Voice TwiML Webhook (`POST` / `GET`):** `https://medipulse-voice-api.arnavm014.workers.dev/twiml`
- **Twilio ConversationRelay WebSocket:** `wss://medipulse-voice-api.arnavm014.workers.dev/ws`
- **Health Check:** `https://medipulse-voice-api.arnavm014.workers.dev/api/health`

## Why MediPulse Voice ER?

Hundreds of millions of patients and elderly parents receive intimidating blood-test panels (HbA1c, CBC, Lipid, TSH) or experience sudden late-night symptoms without knowing whether they need an immediate ambulance (`108` / `112` / `911`) or a routine morning clinic visit. Elders struggle with tiny mobile apps - they pick up the phone and call.

## Key Twilio ConversationRelay Features Implemented

1. **Native `<Connect><ConversationRelay>` TwiML (`POST /twiml`):** Configures Deepgram STT, Google Chirp3 HD multilingual TTS (`en-IN`, `hi-IN`, `bn-IN`, `es-US`), `dtmfDetection="true"`, and `interruptible="true"`.
2. **Real-Time Barge-In Interruption (`interrupt` frame):** Immediately aborts in-flight LLM generation when a caller interrupts with urgent symptoms (e.g. chest pain + sweating), switches priority to emergency instructions, and logs the interruption in the live ER SBAR Handoff Card.
3. **Mid-Call Dynamic Language Switching (`language` control frame):** Switch naturally mid-call between English, Hindi, Bengali, and Spanish by voice or by pressing `9` on the phone keypad.
4. **DTMF Keypad Navigation (`dtmf` frame):** `0` Emergency Triage, `1` HbA1c/Sugar, `2` Heart/LDL, `3` CBC/Hemoglobin, `4` Thyroid TSH, `9` Cycle Language.
5. **Code-Enforced Deterministic Red-Flag Safety Engine (`worker/src/triage_engine.mjs`):** Evaluates cardiac, stroke FAST, severe breathing distress, anaphylaxis, and panic lab values (`Hemoglobin < 7.0 g/dL`, `Potassium >= 6.0` or `<= 2.8`) **before** any LLM call so emergency advice is instant, zero-hallucination, and never diagnoses or prescribes.

## Connecting Your Twilio Phone Number (30 Seconds)

1. Claim the free `$25` hackathon credit on Devpost and acquire a Twilio Voice number.
2. In the Twilio Console -> Phone Numbers -> Manage -> Active Numbers -> Voice Configuration -> **A call comes in (Webhook HTTP POST)**:
   ```text
   https://medipulse-voice-api.arnavm014.workers.dev/twiml
   ```
3. Dial the number from any phone to talk to MediPulse Voice ER live.

## Tests

```shell
node --test "worker/tests/triage.test.mjs"
```
