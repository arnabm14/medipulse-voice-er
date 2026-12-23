import {
  LANGUAGES,
  cleanForSpokenVoice,
  createCallSession,
  evaluateClinicalTurn,
  handleDtmfDigit,
  buildSbar,
} from "./triage_engine.mjs";

const RECENT_SESSIONS = new Map();

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function json(request, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request),
    },
  });
}

function saveSessionSnapshot(session, sbar) {
  RECENT_SESSIONS.set(session.callSid, {
    callSid: session.callSid,
    from: session.from,
    language: session.language,
    triageLevel: session.triageLevel,
    interruptCount: session.interruptCount,
    biomarkers: session.biomarkers,
    redFlags: session.redFlags,
    sbar,
    updatedAt: new Date().toISOString(),
  });
  if (RECENT_SESSIONS.size > 30) {
    const oldest = RECENT_SESSIONS.keys().next().value;
    RECENT_SESSIONS.delete(oldest);
  }
}

async function generateSpokenReplyGemini(env, session, userText, triageResult) {
  if (!env.GEMINI_API_KEY) {
    return { text: triageResult.spokenReply, model: "deterministic-clinical-engine" };
  }
  const langMeta = LANGUAGES[session.language] || LANGUAGES["en-IN"];
  const sys = `You are MediPulse Voice ER, a calm, empathetic voice medical triage and lab-report explainer speaking over a live Twilio phone call.
STRICT VOICE & SAFETY RULES:
- Respond in ${langMeta.label} (${langMeta.code}).
- Keep every spoken reply to 2 to 3 crisp, warm sentences (under 55 words) suitable for phone TTS.
- Plain spoken sentences ONLY: zero markdown, zero bullet points, zero asterisks, zero em dashes. Write lab numbers as clear digits like 8.4 percent instead of awkward phonetic spellings.
- NEVER diagnose a disease and NEVER prescribe or change medication doses.
- Ground lab explanations strictly in this deterministic clinical check: ${JSON.stringify({
    triageLevel: session.triageLevel,
    biomarkers: session.biomarkers,
    redFlags: session.redFlags,
    fallback: triageResult.spokenReply,
  })}.
- Always end non-emergency lab explanations with one gentle safety check or question for their doctor.`;

  const contents = [
    ...session.history.slice(-6).map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.text }],
    })),
    { role: "user", parts: [{ text: userText }] },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents,
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 160,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      }
    );
    if (!res.ok) {
      return { text: triageResult.spokenReply, model: "deterministic-fallback" };
    }
    const data = await res.json();
    const out = cleanForSpokenVoice(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
    if (!out || out.length < 12) {
      return { text: triageResult.spokenReply, model: "deterministic-fallback" };
    }
    return { text: out, model: "gemini-2.5-flash" };
  } catch {
    return { text: triageResult.spokenReply, model: "deterministic-fallback" };
  } finally {
    clearTimeout(timer);
  }
}

function sendConversationRelayText(ws, fullText, extraMeta = null) {
  const words = cleanForSpokenVoice(fullText).split(/\s+/).filter(Boolean);
  const chunkSize = 7;
  for (let i = 0; i < words.length; i += chunkSize) {
    const isLast = i + chunkSize >= words.length;
    const token = words.slice(i, i + chunkSize).join(" ") + (isLast ? "" : " ");
    ws.send(JSON.stringify({ type: "text", token, last: isLast }));
  }
  if (extraMeta) {
    ws.send(JSON.stringify({ type: "medipulse_telemetry", ...extraMeta }));
  }
}

function handleConversationRelaySocket(ws, env) {
  ws.accept();
  const session = createCallSession();
  let activeGenerationId = 0;

  ws.addEventListener("message", async (event) => {
    const t0 = Date.now();
    let msg = null;
    try {
      msg = JSON.parse(String(event.data || "{}"));
    } catch {
      ws.send(JSON.stringify({ type: "text", token: "Sorry, I did not catch that clearly. Please repeat your question.", last: true }));
      return;
    }

    if (msg.type === "setup") {
      session.callSid = msg.callSid || session.callSid;
      session.from = msg.from || session.from;
      const sbar = buildSbar(session, "Call connected via Twilio ConversationRelay", { setup: true });
      saveSessionSnapshot(session, sbar);
      ws.send(JSON.stringify({
        type: "medipulse_telemetry",
        event: "setup_ack",
        callSid: session.callSid,
        triageLevel: session.triageLevel,
        language: session.language,
        latencyMs: Date.now() - t0,
        sbar,
      }));
      return;
    }

    if (msg.type === "interrupt") {
      activeGenerationId += 1;
      session.interruptCount += 1;
      const sbar = buildSbar(
        session,
        `Caller interrupted assistant mid-sentence (${String(msg.utteranceUntilInterrupt || "").slice(0, 80)})`,
        { interrupt: true, durationUntilInterruptMs: msg.durationUntilInterruptMs || 0 }
      );
      saveSessionSnapshot(session, sbar);
      ws.send(JSON.stringify({
        type: "medipulse_telemetry",
        event: "interrupt_handled",
        callSid: session.callSid,
        interruptCount: session.interruptCount,
        latencyMs: Date.now() - t0,
        sbar,
      }));
      return;
    }

    if (msg.type === "dtmf") {
      const digit = String(msg.digit || "");
      const res = handleDtmfDigit(session, digit);
      saveSessionSnapshot(session, res.sbar);
      if (res.languageChanged) {
        ws.send(JSON.stringify({
          type: "language",
          ttsLanguage: res.language,
          transcriptionLanguage: res.language,
        }));
      }
      sendConversationRelayText(ws, res.spokenReply, {
        event: "dtmf_handled",
        digit,
        model: "deterministic-dtmf",
        latencyMs: Date.now() - t0,
        language: res.language,
        triageLevel: session.triageLevel,
        sbar: res.sbar,
      });
      return;
    }

    if (msg.type === "prompt") {
      const voicePrompt = String(msg.voicePrompt || "").trim();
      if (!voicePrompt) return;
      const genId = ++activeGenerationId;
      const triage = evaluateClinicalTurn(session, voicePrompt, {
        lang: msg.lang || session.language,
        last: msg.last !== false,
      });

      if (triage.languageChanged) {
        ws.send(JSON.stringify({
          type: "language",
          ttsLanguage: triage.language,
          transcriptionLanguage: triage.language,
        }));
      }

      let finalReply = triage.spokenReply;
      let modelUsed = "deterministic-red-flag-guard";
      if (!triage.deterministicOverride) {
        const llm = await generateSpokenReplyGemini(env, session, voicePrompt, triage);
        finalReply = llm.text;
        modelUsed = llm.model;
      }

      // If caller interrupted while Gemini was generating, drop stale output cleanly.
      if (genId !== activeGenerationId) {
        return;
      }

      session.history.push({ role: "user", text: voicePrompt });
      session.history.push({ role: "assistant", text: finalReply });
      saveSessionSnapshot(session, triage.sbar);

      sendConversationRelayText(ws, finalReply, {
        event: "prompt_answered",
        model: modelUsed,
        deterministicOverride: triage.deterministicOverride,
        latencyMs: Date.now() - t0,
        language: session.language,
        triageLevel: session.triageLevel,
        sbar: triage.sbar,
      });
      return;
    }

    if (msg.type === "error") {
      ws.send(JSON.stringify({
        type: "medipulse_telemetry",
        event: "client_error_logged",
        description: String(msg.description || "Unknown ConversationRelay error"),
      }));
    }
  });
}

function buildConversationRelayTwiml(wsHost) {
  const greeting = "Namaste, you have reached MediPulse Voice E R, an educational symptom and lab triage guide. Press 0 anytime for emergency guidance, 1 for blood sugar, 2 for heart and cholesterol, 3 for hemoglobin, 4 for thyroid, 9 to switch language, or simply tell me what is happening.";
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay
      url="wss://${wsHost}/ws"
      welcomeGreeting="${greeting}"
      dtmfDetection="true"
      interruptible="true"
      transcriptionProvider="deepgram"
      ttsProvider="Google"
      voice="en-IN-Chirp3-HD-Aoede"
      language="en-IN"
    >
      <Language code="hi-IN" ttsProvider="Google" voice="hi-IN-Chirp3-HD-Aoede" />
      <Language code="bn-IN" ttsProvider="Google" voice="bn-IN-Chirp3-HD-Aoede" />
      <Language code="es-US" ttsProvider="Google" voice="es-US-Chirp3-HD-Aoede" />
    </ConversationRelay>
  </Connect>
</Response>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (path === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return json(request, {
          ok: false,
          error: "Expected WebSocket Upgrade for Twilio ConversationRelay (/ws).",
        }, 426);
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      handleConversationRelaySocket(server, env);
      return new Response(null, { status: 101, webSocket: client });
    }

    if (path === "/twiml") {
      const wsHost = env.PUBLIC_WS_HOST || url.host;
      return new Response(buildConversationRelayTwiml(wsHost), {
        status: 200,
        headers: {
          "Content-Type": "text/xml; charset=utf-8",
          ...corsHeaders(request),
        },
      });
    }

    if (path === "/api/health") {
      return json(request, {
        ok: true,
        service: "medipulse-voice-api",
        protocol: "Twilio ConversationRelay WebSocket",
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
        languages: Object.keys(LANGUAGES),
        twimlUrl: `https://${env.PUBLIC_WS_HOST || url.host}/twiml`,
        wsUrl: `wss://${env.PUBLIC_WS_HOST || url.host}/ws`,
      });
    }

    if (path === "/api/sessions") {
      return json(request, {
        ok: true,
        sessions: Array.from(RECENT_SESSIONS.values()).reverse().slice(0, 10),
      });
    }

    if (request.method === "POST" && path === "/api/triage/simulate") {
      let body = {};
      try {
        body = await request.json();
      } catch {
        return json(request, { ok: false, error: "Invalid JSON body." }, 400);
      }
      const text = String(body.text || "").trim();
      if (!text) {
        return json(request, { ok: false, error: "Provide text to evaluate." }, 400);
      }
      const session = createCallSession(body.callSid || undefined, "rest-simulate");
      if (body.language && LANGUAGES[body.language]) {
        session.language = body.language;
      }
      const triage = evaluateClinicalTurn(session, text, { source: "rest" });
      let reply = triage.spokenReply;
      let model = "deterministic-red-flag-guard";
      if (!triage.deterministicOverride) {
        const llm = await generateSpokenReplyGemini(env, session, text, triage);
        reply = llm.text;
        model = llm.model;
      }
      saveSessionSnapshot(session, triage.sbar);
      return json(request, {
        ok: true,
        model,
        deterministicOverride: triage.deterministicOverride,
        language: triage.language,
        triageLevel: triage.triageLevel,
        spokenReply: reply,
        sbar: triage.sbar,
      });
    }

    return json(request, { ok: false, error: "Not found" }, 404);
  },
};
