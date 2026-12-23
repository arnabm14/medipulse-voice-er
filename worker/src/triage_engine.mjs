// Deterministic clinical triage, lab panic-value, multilingual voice, and SBAR engine.
// Safety rule: Code ALWAYS evaluates red-flag emergencies and critical lab values BEFORE
// any LLM call. Never diagnoses conditions or prescribes medications.

export const LANGUAGES = {
  "en-IN": {
    code: "en-IN",
    label: "English (India)",
    voice: "en-IN-Chirp3-HD-Aoede",
    emergencyNumbers: "108 or 112 in India, or 911 in the US",
    disclaimer: "This is educational triage guidance, not a medical diagnosis.",
  },
  "hi-IN": {
    code: "hi-IN",
    label: "Hindi (India)",
    voice: "hi-IN-Chirp3-HD-Aoede",
    emergencyNumbers: "108 ya 112 (India), ya 911 (US)",
    disclaimer: "Yeh keval jankari aur triage margdarshan hai, doctor ka nidan nahi.",
  },
  "bn-IN": {
    code: "bn-IN",
    label: "Bengali (India)",
    voice: "bn-IN-Chirp3-HD-Aoede",
    emergencyNumbers: "108 ba 112 (India), ba 911 (US)",
    disclaimer: "Eti shudhu shikkhamulok triage sahayota, daktari nidan noy.",
  },
  "es-US": {
    code: "es-US",
    label: "Spanish (US)",
    voice: "es-US-Chirp3-HD-Aoede",
    emergencyNumbers: "911 en Estados Unidos o 112 en emergencias",
    disclaimer: "Esta es orientacion educativa de triaje, no un diagnostico medico.",
  },
};

export const LANGUAGE_ORDER = ["en-IN", "hi-IN", "bn-IN", "es-US"];

const RED_FLAG_RULES = [
  {
    id: "cardiac_acs",
    label: "Possible Acute Cardiac Event",
    re: /(?:chest\s+(?:pain|tightness|pressure|heaviness)|crushing\s+chest|left\s+arm\s+pain|jaw\s+pain|(?:seene|sine|chhati|chati)\s+mein\s+(?:\w+\s+){0,3}(?:dard|jakdan|bhari|pain)|(?:सीने|छाती)\s*में.{0,20}(?:दर्द|जकड़न)|buke\s*(?:\w+\s+){0,3}(?:byatha|betha|chap)|বুকে.{0,20}(?:ব্যথা|চাপ)|dolor\s+(?:en\s+el\s+|de\s+)pecho|opresion\s+en\s+el\s+pecho)/i,
    actionEn: "Stop routine lab review right now. Call 108 or 112 in India, or 911 in the US, for emergency ambulance evaluation immediately. Have the person sit or lie down calmly, do not let them drive themselves, and keep the front door unlocked for paramedics.",
    actionHi: "Abhi routine report chhod dijiye. Turant 108 ya 112 par ambulance call kijiye (ya US mein 911). Mareez ko aaram se bitha dijiye, unhe khud drive mat karne dijiye, aur darwaza khula rakhiye.",
    actionBn: "Ekhuni routine report chhere din. Turant 108 ba 112 e emergency ambulance call korun. Rogike shanto bhabe bosiye rakhun ebong nije drive korte deben na.",
    actionEs: "Detenga la revision de rutina ahora mismo. Llame al 911 de inmediato para una ambulancia. Siente a la persona en reposo y no permita que conduzca.",
  },
  {
    id: "stroke_fast",
    label: "Possible Stroke Warning (FAST)",
    re: /(?:face\s+droop|facial\s+droop|slurred\s+speech|one\s+side\s+weak|arm\s+weakness|sudden\s+confusion|sudden\s+vision\s+loss|\bstroke\b|\blakwa\b|muh\s+tedha|chehra\s+tedha|bolne\s+mein\s+ladkhad|लकवा|मुंह\s*टेढ़ा|মুখ\s*বেঁকে|habla\s+arrastrada|cara\s+caida|derrame\s+cerebral)/i,
    actionEn: "These can be time-critical stroke warning signs. Call 108 or 112 in India, or 911 in the US, immediately and note the exact time symptoms started so the emergency team can act within the treatment window.",
    actionHi: "Yeh stroke ke gambhir sanket ho sakte hain. Turant 108 ya 112 par call kijiye aur lakshan shuru hone ka sahi samay note kar lijiye.",
    actionBn: "Egulo stroke-er joruri lokkhon hote pare. Turant 108 ba 112 e call korun ebong lokkhon shuru howar shothik somoy note korun.",
    actionEs: "Estas pueden ser senales de derrame cerebral. Llame al 911 de inmediato y anote la hora exacta en que comenzaron los sintomas.",
  },
  {
    id: "respiratory_distress",
    label: "Severe Breathing Distress / Low Oxygen",
    re: /(?:can'?t\s+breathe|cannot\s+breathe|hard\s+to\s+breathe|gasping|blue\s+lips|turning\s+blue|saans\s+(?:lene\s+mein\s+(?:takleef|dikkat|pareshani)|nahi\s+aa|phool\s+rahi|ruk\s+rahi)|dum\s+ghut|सांस\s*(?:लेने\s*में\s*तकलीफ|नहीं\s*आ|फूल\s*रही)|shwas\s*(?:nite\s*)?(?:kosto|koshto|atke)|শ্বাস\s*(?:কষ্ট|নিতে\s*কষ্ট)|no\s+puedo\s+respirar|falta\s+de\s+aire|dificultad\s+para\s+respirar|spo2\s*(?:is\s*)?(?:8\d|7\d|90|91)\b)/i,
    actionEn: "Difficulty breathing or low oxygen below 92 percent needs immediate emergency care. Call 108 or 112 in India, or 911 in the US, right now and keep the person sitting upright.",
    actionHi: "Saans lene mein takleef ya 92 percent se kam oxygen ke liye turant 108 ya 112 par emergency call kijiye aur mareez ko seedha bitha kar rakhiye.",
    actionBn: "Shwas nite kosto ba oxygen 92 percent er niche thakle turant 108 ba 112 e call korun ebong rogike soja bosiye rakhun.",
    actionEs: "La dificultad grave para respirar o el oxigeno bajo 92 por ciento requiere atencion de emergencia. Llame al 911 ahora mismo.",
  },
  {
    id: "anaphylaxis_bleeding",
    label: "Severe Allergic Swelling / Uncontrolled Bleeding",
    re: /(?:throat\s+swelling|tongue\s+swelling|anaphylaxis|severe\s+bleeding|won'?t\s+stop\s+bleeding|unconscious|fainted\s+and\s+not\s+waking|\bbehosh\b|gala\s+sooj|khoon\s+nahi\s+ruk|बेहोश|অজ্ঞান|রক্তপাত|inconsciente|sangrado\s+severo)/i,
    actionEn: "This sounds like an immediate life-threatening emergency. Call 108 or 112 in India, or 911 in the US, right now. If an epinephrine auto-injector was prescribed for severe allergies, follow the emergency instructions on it while waiting for help.",
    actionHi: "Yeh turant emergency sthiti hai. Abhi 108 ya 112 par call kijiye aur mareez ko akele mat chhodiye.",
    actionBn: "Eti ekti joruri emergency obostha. Ekhuni 108 ba 112 e call korun ebong rogike eka chharben na.",
    actionEs: "Esta es una emergencia medica inmediata. Llame al 911 ahora mismo y no deje sola a la persona.",
  },
];

export function detectLanguageSwitch(text, currentLang = "en-IN") {
  const s = String(text || "");
  if (/\b(hindi|hinglish|hindi mein|hindi me|mujhe|mera|meri|seene|chhati|saans|takleef|dard|behosh)\b/i.test(s) || /[\u0900-\u097F]/.test(s)) {
    return "hi-IN";
  }
  if (/\b(bengali|bangla|banglay|buke|byatha|betha|shwas|kosto|amar|daktar)\b/i.test(s) || /[\u0980-\u09FF]/.test(s)) {
    return "bn-IN";
  }
  if (/\b(spanish|espanol|español|en espanol|dolor|pecho|respirar|emergencia|ayuda)\b/i.test(s)) {
    return "es-US";
  }
  if (/\b(english|in english|switch to english)\b/i.test(s)) {
    return "en-IN";
  }
  return currentLang;
}

export function extractBiomarkers(text) {
  const s = String(text || "");
  const found = [];

  const hba1c = s.match(/hba1c[^\d]{0,35}(\d{1,2}(?:\.\d{1,2})?)\s*(?:%|percent|pratishat)?/i);
  if (hba1c) {
    const val = parseFloat(hba1c[1]);
    let status = "normal";
    let severity = "routine";
    let note = "Within standard non-diabetic range (< 5.7%).";
    if (val >= 10.0) {
      status = "critically_high";
      severity = "urgent";
      note = "Markedly elevated (>= 10%). Needs prompt physician review; if accompanied by vomiting, fruity breath, or confusion, seek emergency care.";
    } else if (val >= 6.5) {
      status = "elevated_diabetic_range";
      severity = "routine";
      note = "In the diabetes range (>= 6.5%). Share with your doctor to review diet, monitoring, and treatment plan.";
    } else if (val >= 5.7) {
      status = "borderline_prediabetes";
      severity = "routine";
      note = "In the prediabetes range (5.7% to 6.4%). Discuss lifestyle and follow-up testing with your doctor.";
    }
    found.push({ marker: "HbA1c", value: `${val}%`, numeric: val, status, severity, note });
  }

  const hb = s.match(/\b(?:hemoglobin|haemoglobin|hb)\b[^\d]{0,30}(\d{1,2}(?:\.\d{1,2})?)/i);
  if (hb) {
    const val = parseFloat(hb[1]);
    let status = "normal";
    let severity = "routine";
    let note = "Within typical adult range (roughly 12 to 17 g/dL depending on sex and lab reference).";
    if (val < 7.0) {
      status = "panic_low";
      severity = "emergency";
      note = "Critically low hemoglobin (< 7.0 g/dL). Needs urgent same-day hospital evaluation, especially with dizziness, fatigue, or breathlessness.";
    } else if (val < 11.5) {
      status = "low_anemia_range";
      severity = "urgent";
      note = "Below typical adult range. Ask your doctor to evaluate iron, B12, and ferritin levels soon.";
    }
    found.push({ marker: "Hemoglobin", value: `${val} g/dL`, numeric: val, status, severity, note });
  }

  const tsh = s.match(/\btsh\b[^\d]{0,30}(\d{1,3}(?:\.\d{1,2})?)/i);
  if (tsh) {
    const val = parseFloat(tsh[1]);
    let status = "normal";
    let severity = "routine";
    let note = "Within common adult reference range (roughly 0.4 to 4.5 mIU/L).";
    if (val > 10.0) {
      status = "high_hypothyroid_range";
      severity = "urgent";
      note = "Elevated TSH (> 10 mIU/L). Book a doctor visit to review free T4 and thyroid management.";
    } else if (val > 4.5) {
      status = "mildly_elevated";
      severity = "routine";
      note = "Mildly above typical reference range. Confirm with your physician and repeat panel if advised.";
    } else if (val < 0.4) {
      status = "low_hyperthyroid_range";
      severity = "urgent";
      note = "Low TSH (< 0.4 mIU/L). Share with your doctor promptly, especially if you notice a racing heart or weight loss.";
    }
    found.push({ marker: "TSH", value: `${val} mIU/L`, numeric: val, status, severity, note });
  }

  const ldl = s.match(/\bldl\b[^\d]{0,30}(\d{2,3})/i);
  if (ldl) {
    const val = parseInt(ldl[1], 10);
    let status = "optimal";
    let severity = "routine";
    let note = "Optimal range (< 100 mg/dL).";
    if (val >= 190) {
      status = "very_high";
      severity = "urgent";
      note = "Very high LDL (>= 190 mg/dL). Schedule a prompt cardiology or physician consultation.";
    } else if (val >= 130) {
      status = "borderline_high";
      severity = "routine";
      note = "Above optimal range. Review overall cardiovascular risk with your clinician.";
    }
    found.push({ marker: "LDL Cholesterol", value: `${val} mg/dL`, numeric: val, status, severity, note });
  }

  const k = s.match(/\b(?:potassium|serum k)\b[^\d]{0,25}(\d(?:\.\d{1,2})?)/i);
  if (k) {
    const val = parseFloat(k[1]);
    let status = "normal";
    let severity = "routine";
    let note = "Typical reference range is 3.5 to 5.1 mEq/L.";
    if (val >= 6.0 || val <= 2.8) {
      status = "panic_electrolyte";
      severity = "emergency";
      note = "Critical potassium level. Needs immediate emergency room evaluation and ECG monitoring.";
    } else if (val > 5.1 || val < 3.5) {
      status = "abnormal";
      severity = "urgent";
      note = "Outside normal range. Contact your doctor promptly to confirm and review medications.";
    }
    found.push({ marker: "Potassium", value: `${val} mEq/L`, numeric: val, status, severity, note });
  }

  return found;
}

export function evaluateClinicalTurn(session, userText, meta = {}) {
  const prevLang = session.language || "en-IN";
  const nextLang = detectLanguageSwitch(userText, prevLang);
  const languageChanged = nextLang !== prevLang;
  session.language = nextLang;

  const newMarkers = extractBiomarkers(userText);
  for (const m of newMarkers) {
    const idx = session.biomarkers.findIndex((b) => b.marker === m.marker);
    if (idx >= 0) session.biomarkers[idx] = m;
    else session.biomarkers.push(m);
  }

  // 1. Deterministic red-flag emergency screening ALWAYS runs first
  const matchedRedFlags = [];
  for (const rule of RED_FLAG_RULES) {
    if (rule.re.test(userText)) {
      matchedRedFlags.push(rule);
    }
  }
  const panicMarkers = session.biomarkers.filter((b) => b.severity === "emergency");

  if (matchedRedFlags.length > 0 || panicMarkers.length > 0) {
    session.triageLevel = "EMERGENCY_RED_FLAG";
    for (const rf of matchedRedFlags) {
      if (!session.redFlags.includes(rf.label)) session.redFlags.push(rf.label);
    }
    for (const pm of panicMarkers) {
      const label = `Critical Lab: ${pm.marker} ${pm.value}`;
      if (!session.redFlags.includes(label)) session.redFlags.push(label);
    }

    let spoken = "";
    if (matchedRedFlags.length > 0) {
      const rf = matchedRedFlags[0];
      if (nextLang === "hi-IN") spoken = rf.actionHi;
      else if (nextLang === "bn-IN") spoken = rf.actionBn;
      else if (nextLang === "es-US") spoken = rf.actionEs;
      else spoken = rf.actionEn;
    } else {
      const pm = panicMarkers[0];
      spoken = `Urgent safety alert. A ${pm.marker} of ${pm.value} is in the critical range. ${pm.note} Please go to the nearest emergency room or call ${LANGUAGES[nextLang].emergencyNumbers} right away.`;
    }

    const sbar = buildSbar(session, userText, meta);
    return {
      deterministicOverride: true,
      languageChanged,
      language: nextLang,
      triageLevel: session.triageLevel,
      spokenReply: spoken,
      sbar,
    };
  }

  // 2. Urgent non-ER biomarkers upgrade severity
  if (session.biomarkers.some((b) => b.severity === "urgent") && session.triageLevel !== "EMERGENCY_RED_FLAG") {
    session.triageLevel = "URGENT_SAME_DAY";
  } else if (!session.triageLevel) {
    session.triageLevel = "ROUTINE_CLINIC";
  }

  // 3. Deterministic helpful fallback reply (used if LLM unavailable or as grounding context)
  let fallbackReply = "";
  if (newMarkers.length > 0) {
    const parts = newMarkers.map((m) => `Your ${m.marker} of ${m.value} is ${m.status.replace(/_/g, " ")}. ${m.note}`);
    if (nextLang === "hi-IN") {
      fallbackReply = `${parts.join(" ")} Kripya yeh report apne doctor ko dikhaiye. Agar seene mein dard ya saans phoolne jaisa kuch ho, toh turant 108 ya 112 par call kijiye.`;
    } else if (nextLang === "bn-IN") {
      fallbackReply = `${parts.join(" ")} Doya kore ei report apnar daktarke dekhan. Buker byatha ba shwas kosto hole turant 108 ba 112 e call korun.`;
    } else {
      fallbackReply = `${parts.join(" ")} Please share this lab panel with your doctor for personalized advice. Are you experiencing any sudden chest pain, dizziness, or shortness of breath right now?`;
    }
  } else if (languageChanged) {
    if (nextLang === "hi-IN") {
      fallbackReply = "Theek hai, ab main aapse Hindi mein baat karungi. Apne lab report ka value ya lakshan bataiye, main aasan bhasha mein samjhaungi.";
    } else if (nextLang === "bn-IN") {
      fallbackReply = "Thik achhe, ekhon ami apnar sathe Banglay kotha bolbo. Apnar lab report er man ba lokkhon bolun.";
    } else if (nextLang === "es-US") {
      fallbackReply = "Claro, ahora continuamos en espanol. Cuenteme los valores de su laboratorio o sus sintomas actuales.";
    } else {
      fallbackReply = "Switched back to English. Tell me the lab value or symptom you want explained, and I will keep it short and clear.";
    }
  } else {
    fallbackReply = "I can explain common blood tests like HbA1c, hemoglobin, LDL cholesterol, or TSH in plain language, and check for emergency warning signs. Tell me a lab number or press 1 through 4 on your keypad, or press 0 for emergency guidance.";
  }

  const sbar = buildSbar(session, userText, meta);
  return {
    deterministicOverride: false,
    languageChanged,
    language: nextLang,
    triageLevel: session.triageLevel,
    spokenReply: fallbackReply,
    sbar,
  };
}

export function handleDtmfDigit(session, digit) {
  const d = String(digit || "").trim();
  if (d === "0") {
    session.triageLevel = "EMERGENCY_RED_FLAG";
    if (!session.redFlags.includes("Caller Pressed 0 (Emergency Request)")) {
      session.redFlags.push("Caller Pressed 0 (Emergency Request)");
    }
    return {
      languageChanged: false,
      language: session.language,
      spokenReply: "You pressed zero for emergency triage. If someone has chest pain, trouble breathing, stroke signs, or severe bleeding, hang up and call 108 or 112 in India, or 911 in the US, right now. Otherwise, tell me what is happening.",
      sbar: buildSbar(session, "DTMF 0 pressed", { dtmf: "0" }),
    };
  }
  if (d === "1") {
    return {
      languageChanged: false,
      language: session.language,
      spokenReply: "Blood sugar and HbA1c guide selected. Tell me your HbA1c percentage or fasting glucose number, and I will explain which range it falls into and what questions to ask your doctor.",
      sbar: buildSbar(session, "DTMF 1: HbA1c guide", { dtmf: "1" }),
    };
  }
  if (d === "2") {
    return {
      languageChanged: false,
      language: session.language,
      spokenReply: "Heart and lipid panel selected. Read out your LDL cholesterol or blood pressure numbers, and tell me right away if anyone has chest pain or shortness of breath.",
      sbar: buildSbar(session, "DTMF 2: Lipid/Heart guide", { dtmf: "2" }),
    };
  }
  if (d === "3") {
    return {
      languageChanged: false,
      language: session.language,
      spokenReply: "Blood count and anemia guide selected. Tell me the hemoglobin number from your CBC report, and mention if there is dizziness or unusual fatigue.",
      sbar: buildSbar(session, "DTMF 3: CBC/Hemoglobin guide", { dtmf: "3" }),
    };
  }
  if (d === "4") {
    return {
      languageChanged: false,
      language: session.language,
      spokenReply: "Thyroid panel selected. Share your TSH value from the lab report and I will explain whether it is low, normal, or elevated.",
      sbar: buildSbar(session, "DTMF 4: Thyroid TSH guide", { dtmf: "4" }),
    };
  }
  if (d === "9") {
    const idx = LANGUAGE_ORDER.indexOf(session.language || "en-IN");
    const nextLang = LANGUAGE_ORDER[(idx + 1) % LANGUAGE_ORDER.length];
    session.language = nextLang;
    const greetings = {
      "en-IN": "Language switched to English. How can I help with your symptoms or lab report?",
      "hi-IN": "Bhasha Hindi mein badal di gayi hai. Apni lab report ya lakshan bataiye.",
      "bn-IN": "Bhasha Banglay poriborton kora hoyeche. Apnar lab report ba lokkhon bolun.",
      "es-US": "Idioma cambiado a espanol. Cuenteme los valores de su reporte o sus sintomas.",
    };
    return {
      languageChanged: true,
      language: nextLang,
      spokenReply: greetings[nextLang],
      sbar: buildSbar(session, `DTMF 9: switched language to ${nextLang}`, { dtmf: "9" }),
    };
  }
  return {
    languageChanged: false,
    language: session.language,
    spokenReply: "Press 0 for emergency guidance, 1 for HbA1c, 2 for cholesterol, 3 for hemoglobin, 4 for thyroid, or 9 to switch language.",
    sbar: buildSbar(session, `DTMF ${d}`, { dtmf: d }),
  };
}

export function buildSbar(session, latestUtterance, meta = {}) {
  const markerSummary = session.biomarkers.length
    ? session.biomarkers.map((b) => `${b.marker}: ${b.value} (${b.status})`).join("; ")
    : "No lab values reported yet";

  let recommendation = "Routine outpatient doctor review with printed lab report.";
  if (session.triageLevel === "EMERGENCY_RED_FLAG") {
    recommendation = "IMMEDIATE ER / AMBULANCE EVALUATION (108 / 112 / 911). Do not delay or self-drive.";
  } else if (session.triageLevel === "URGENT_SAME_DAY") {
    recommendation = "Same-day physician or urgent clinic consultation recommended.";
  }

  return {
    callSid: session.callSid,
    triageLevel: session.triageLevel || "ROUTINE_CLINIC",
    language: session.language || "en-IN",
    interruptionsHandled: session.interruptCount || 0,
    situation: latestUtterance ? String(latestUtterance).slice(0, 180) : "Call initialized",
    background: markerSummary,
    assessment: session.redFlags.length
      ? `RED FLAGS DETECTED: ${session.redFlags.join(", ")}`
      : "No immediate emergency red flags detected in caller statements so far.",
    recommendation,
    safetyNotice: "Educational voice triage only. Not a diagnosis or prescription.",
    updatedAt: new Date().toISOString(),
    meta,
  };
}

export function createCallSession(callSid, from = "web-simulator") {
  return {
    callSid: callSid || `SIM-${Date.now().toString(36).toUpperCase()}`,
    from,
    language: "en-IN",
    triageLevel: "ROUTINE_CLINIC",
    redFlags: [],
    biomarkers: [],
    interruptCount: 0,
    history: [],
    startedAt: new Date().toISOString(),
  };
}

export function cleanForSpokenVoice(raw) {
  return String(raw || "")
    .replace(/\u2014/g, ", ")
    .replace(/\u2013/g, " to ")
    .replace(/[*_`#>-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
