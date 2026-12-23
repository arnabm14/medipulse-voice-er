const API_BASE = "https://medipulse-voice-api.arnavm014.workers.dev";
const WS_URL = "wss://medipulse-voice-api.arnavm014.workers.dev/ws";

let ws = null;
let callSid = "";
let activeStreamBubble = null;
let lastSpokenText = "";
let speakEnabled = true;
let speechRecognition = null;
let latestSbar = null;

function $(sel) {
  return document.querySelector(sel);
}

function logWire(dir, payload) {
  const pre = $("#wire-log");
  if (!pre) return;
  const ts = new Date().toISOString().slice(11, 23);
  const line = `[${ts}] ${dir} ${JSON.stringify(payload)}`;
  pre.textContent = `${line}\n${pre.textContent}`.slice(0, 6000);
}

function addBubble(kind, text) {
  const box = $("#transcript-box");
  const div = document.createElement("div");
  div.className = `bubble ${kind}`;
  div.textContent = text;
  box.append(div);
  box.scrollTop = box.scrollHeight;
  return div;
}

function speakOut(text, langCode) {
  if (!speakEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = langCode || "en-IN";
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
  } catch {}
}

function updateSbar(sbar, meta = {}) {
  if (!sbar) return;
  latestSbar = sbar;
  const badge = $("#triage-badge");
  const labels = {
    EMERGENCY_RED_FLAG: "Emergency Red-Flag",
    URGENT_SAME_DAY: "Urgent Same-Day",
    ROUTINE_CLINIC: "Routine Clinic",
  };
  badge.textContent = labels[sbar.triageLevel] || "Routine Clinic";
  badge.className = "triage-badge";
  if (sbar.triageLevel === "EMERGENCY_RED_FLAG") badge.classList.add("emergency");
  else if (sbar.triageLevel === "URGENT_SAME_DAY") badge.classList.add("urgent");

  $("#sbar-callsid").textContent = `${sbar.callSid} | Lang: ${sbar.language} | Interrupts: ${sbar.interruptionsHandled}`;
  $("#sbar-situation").textContent = sbar.situation;
  $("#sbar-background").textContent = sbar.background;
  $("#sbar-assessment").textContent = sbar.assessment;
  $("#sbar-recommendation").textContent = sbar.recommendation;
  if (meta.latencyMs !== undefined) {
    $("#latency-pill").textContent = `Last Turn: ${meta.latencyMs} ms (${meta.model || "relay"})`;
  }
}

function setCallStatus(msg) {
  $("#call-status").textContent = msg;
}

function connectRelay() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    return Promise.resolve(ws);
  }
  return new Promise((resolve, reject) => {
    callSid = `CA${Date.now().toString(36).toUpperCase()}`;
    setCallStatus("Connecting live Twilio ConversationRelay WebSocket...");
    ws = new WebSocket(WS_URL);

    ws.addEventListener("open", () => {
      const setupFrame = {
        type: "setup",
        sessionId: `VX-${callSid}`,
        callSid,
        from: "+919800000000",
        to: "+15550199",
        direction: "inbound",
      };
      ws.send(JSON.stringify(setupFrame));
      logWire("OUT ->", setupFrame);
      setCallStatus(`Connected live (${callSid}). Speak, type, press DTMF, or trigger an interrupt.`);
      addBubble("system", `Connected to ${WS_URL} (${callSid}). Twilio ConversationRelay wire protocol active.`);
      resolve(ws);
    });

    ws.addEventListener("message", (event) => {
      let frame = null;
      try {
        frame = JSON.parse(event.data);
      } catch {
        return;
      }
      logWire("IN  <-", frame);

      if (frame.type === "language") {
        addBubble("system", `ConversationRelay switched STT/TTS locale live to ${frame.ttsLanguage}.`);
        return;
      }

      if (frame.type === "text") {
        if (!activeStreamBubble) {
          activeStreamBubble = addBubble("agent", "");
          lastSpokenText = "";
        }
        activeStreamBubble.textContent += frame.token;
        lastSpokenText += frame.token;
        $("#transcript-box").scrollTop = $("#transcript-box").scrollHeight;
        if (frame.last) {
          const spoken = lastSpokenText.trim();
          activeStreamBubble = null;
          speakOut(spoken, latestSbar?.language || "en-IN");
        }
        return;
      }

      if (frame.type === "medipulse_telemetry") {
        updateSbar(frame.sbar, frame);
      }
    });

    ws.addEventListener("close", () => {
      setCallStatus("Call ended. Click Start Live Call to reconnect.");
      ws = null;
    });

    ws.addEventListener("error", () => {
      setCallStatus("WebSocket connection failed. Check network or retry.");
      reject(new Error("WebSocket error"));
    });
  });
}

async function sendPrompt(text) {
  const clean = String(text || "").trim();
  if (!clean) return;
  await connectRelay();
  addBubble("caller", clean);
  const frame = {
    type: "prompt",
    voicePrompt: clean,
    lang: latestSbar?.language || "en-IN",
    last: true,
  };
  ws.send(JSON.stringify(frame));
  logWire("OUT ->", frame);
}

async function sendInterrupt(urgentFollowup = "") {
  await connectRelay();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  activeStreamBubble = null;
  const interruptFrame = {
    type: "interrupt",
    utteranceUntilInterrupt: (lastSpokenText || "Reading routine lab summary").slice(0, 60),
    durationUntilInterruptMs: 840,
  };
  ws.send(JSON.stringify(interruptFrame));
  logWire("OUT ->", interruptFrame);
  addBubble("system", "Barge-in interrupt sent! TTS halted immediately.");
  if (urgentFollowup) {
    await sendPrompt(urgentFollowup);
  }
}

async function sendDtmf(digit) {
  await connectRelay();
  addBubble("caller", `[DTMF Keypad: ${digit}]`);
  const frame = { type: "dtmf", digit: String(digit) };
  ws.send(JSON.stringify(frame));
  logWire("OUT ->", frame);
}

function startMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    setCallStatus("Browser SpeechRecognition unavailable here; use text input or 1-click scenarios.");
    return;
  }
  if (!speechRecognition) {
    speechRecognition = new SR();
    speechRecognition.interimResults = false;
    speechRecognition.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        sendPrompt(transcript);
      }
    };
    speechRecognition.onerror = () => {
      setCallStatus("Mic capture stopped. Type or click any scenario button.");
    };
  }
  speechRecognition.lang = latestSbar?.language || "en-IN";
  speechRecognition.start();
  setCallStatus(`Listening on microphone (${speechRecognition.lang})...`);
}

function init() {
  $("#connect-btn").addEventListener("click", () => connectRelay());
  $("#hangup-btn").addEventListener("click", () => {
    if (ws) ws.close();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  });
  $("#mic-btn").addEventListener("click", () => startMic());
  $("#interrupt-btn").addEventListener("click", () =>
    sendInterrupt("Wait stop! He just started sweating heavily with crushing chest pain and left arm pain!")
  );

  $("#tts-toggle").addEventListener("change", (e) => {
    speakEnabled = e.target.checked;
    if (!speakEnabled && "speechSynthesis" in window) window.speechSynthesis.cancel();
  });

  $("#prompt-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#prompt-input");
    const val = input.value;
    input.value = "";
    sendPrompt(val);
  });

  document.querySelectorAll("[data-dtmf]").forEach((btn) => {
    btn.addEventListener("click", () => sendDtmf(btn.getAttribute("data-dtmf")));
  });

  $("#scenario-bargein").addEventListener("click", async () => {
    await sendPrompt("My father's LDL cholesterol is 165 mg/dL, can you explain what that means?");
    setTimeout(() => {
      sendInterrupt("Wait stop! He is suddenly sweating with crushing chest pain and left arm pain!");
    }, 1200);
  });

  $("#scenario-hindi").addEventListener("click", () =>
    sendPrompt("Hindi mein samjhaiye, meri maa ka HbA1c 8.4% aaya hai.")
  );

  $("#scenario-panic-hb").addEventListener("click", async () => {
    await sendDtmf("3");
    setTimeout(() => {
      sendPrompt("The CBC report shows hemoglobin 6.4 and she feels dizzy standing up.");
    }, 700);
  });

  $("#copy-sbar-btn").addEventListener("click", async () => {
    if (!latestSbar) return;
    const text = [
      `MediPulse Voice ER SBAR Handoff (${latestSbar.callSid})`,
      `Triage: ${latestSbar.triageLevel} | Language: ${latestSbar.language}`,
      `S: ${latestSbar.situation}`,
      `B: ${latestSbar.background}`,
      `A: ${latestSbar.assessment}`,
      `R: ${latestSbar.recommendation}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      $("#copy-sbar-btn").textContent = "Copied SBAR";
      setTimeout(() => { $("#copy-sbar-btn").textContent = "Copy ER SBAR"; }, 1800);
    } catch {}
  });

  // Load live health status
  fetch(`${API_BASE}/api/health`)
    .then((r) => r.json())
    .then((d) => {
      if (d.ok) {
        $("#health-pill").textContent = `Worker Live (${d.geminiConfigured ? "Gemini 2.5 Flash + Red-Flag Guard" : "Deterministic Guard"})`;
      }
    })
    .catch(() => {
      $("#health-pill").textContent = "Worker check pending";
    });
}

if (typeof document !== "undefined") {
  init();
}
