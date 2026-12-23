# Devpost Submission Pack - Twilio Voice AI Hackathon ($30,000 USD Cash, Due Jan 25, 2027)

## Submission Fields (Ready for https://twilio.devpost.com/)

- **Track:** Track 1 - The Voice AI Agent ($7,500 1st / $3,000 2nd / 6x $1,500 Honorable Mentions)
- **Project Title:** MediPulse Voice ER - Multilingual Emergency & Lab Voice Triage on Twilio ConversationRelay
- **Tagline:** Sub-second Twilio ConversationRelay voice agent with deterministic red-flag barge-in safety, mid-call EN/HI/BN/ES switching, and live ER SBAR handoff.
- **Live Voice Console URL:** https://medipulse-voice.pages.dev/
- **Twilio TwiML Webhook URL:** https://medipulse-voice-api.arnavm014.workers.dev/twiml
- **Public Open-Source Repository:** https://github.com/arnabm14/medipulse-voice-er
- **License:** MIT

## 2-Minute Final Setup for Live Dialable Phone Number (Before Submitting on Jan 25)
1. Redeem the free $25 Twilio promo credit from the Devpost Resources page in your Twilio Console.
2. Buy 1 US Twilio Voice number ($1.15/mo covered by the free $25 credit).
3. Paste `https://medipulse-voice-api.arnavm014.workers.dev/twiml` (HTTP POST) as the Voice webhook.
4. Record a < 3-minute live phone call showing: (a) asking about an HbA1c 8.4% lab value in Hindi (live `language` switch), (b) interrupting mid-sentence with chest pain + left arm pain (live `interrupt` barge-in -> immediate 108/112/911 escalation + live ER SBAR card updating on screen!), and (c) DTMF keypad `3` + critical `Hemoglobin 6.4`.
