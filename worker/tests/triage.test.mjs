import test from "node:test";
import assert from "node:assert/strict";
import {
  createCallSession,
  evaluateClinicalTurn,
  handleDtmfDigit,
  extractBiomarkers,
} from "../src/triage_engine.mjs";

test("red-flag cardiac symptoms trigger deterministic emergency override immediately", () => {
  const session = createCallSession("CA-TEST-1");
  const res = evaluateClinicalTurn(session, "Wait stop! He has crushing chest pain and left arm pain with heavy sweating.");
  assert.equal(res.deterministicOverride, true);
  assert.equal(res.triageLevel, "EMERGENCY_RED_FLAG");
  assert.ok(res.spokenReply.includes("108"));
  assert.ok(res.sbar.assessment.includes("Possible Acute Cardiac Event"));
});

test("mid-call Hindi language switch updates locale and explains HbA1c safely", () => {
  const session = createCallSession("CA-TEST-2");
  const res = evaluateClinicalTurn(session, "Hindi mein samjhaiye, mera HbA1c 8.4% aaya hai.");
  assert.equal(res.languageChanged, true);
  assert.equal(res.language, "hi-IN");
  assert.equal(res.triageLevel, "ROUTINE_CLINIC");
  assert.equal(session.biomarkers[0].marker, "HbA1c");
  assert.equal(session.biomarkers[0].value, "8.4%");
});

test("panic hemoglobin below 7.0 g/dL triggers immediate emergency triage", () => {
  const session = createCallSession("CA-TEST-3");
  const res = evaluateClinicalTurn(session, "The lab report says hemoglobin 6.4 and she feels dizzy.");
  assert.equal(res.deterministicOverride, true);
  assert.equal(res.triageLevel, "EMERGENCY_RED_FLAG");
  assert.ok(res.sbar.assessment.includes("Critical Lab: Hemoglobin 6.4 g/dL"));
});

test("DTMF keypad digits 0 and 9 trigger emergency and language cycling cleanly", () => {
  const session = createCallSession("CA-TEST-4");
  const sw = handleDtmfDigit(session, "9");
  assert.equal(sw.languageChanged, true);
  assert.equal(sw.language, "hi-IN");

  const em = handleDtmfDigit(session, "0");
  assert.equal(session.triageLevel, "EMERGENCY_RED_FLAG");
  assert.ok(em.spokenReply.includes("108"));
});

test("extractBiomarkers parses multiple lab values accurately", () => {
  const found = extractBiomarkers("HbA1c 6.1%, LDL 195, TSH 12.4");
  assert.equal(found.length, 3);
  assert.equal(found.find((x) => x.marker === "LDL Cholesterol").severity, "urgent");
  assert.equal(found.find((x) => x.marker === "TSH").severity, "urgent");

  const phrased = extractBiomarkers("My HbA1c lab report shows 8.4 percent. What does that mean?");
  assert.equal(phrased.length, 1);
  assert.equal(phrased[0].marker, "HbA1c");
  assert.equal(phrased[0].value, "8.4%");
});

test("multilingual red-flag cardiac and breathing symptoms trigger deterministic override in Hindi, Bengali, and Spanish", () => {
  const hi = createCallSession("CA-HI");
  const rHi = evaluateClinicalTurn(hi, "Mujhe seene mein tez dard ho raha hai aur saans lene mein takleef hai");
  assert.equal(rHi.deterministicOverride, true);
  assert.equal(rHi.triageLevel, "EMERGENCY_RED_FLAG");
  assert.equal(rHi.language, "hi-IN");
  assert.ok(rHi.spokenReply.includes("108"));

  const bn = createCallSession("CA-BN");
  const rBn = evaluateClinicalTurn(bn, "Amar buke khub betha ebong shwas nite kosto hochhe");
  assert.equal(rBn.deterministicOverride, true);
  assert.equal(rBn.triageLevel, "EMERGENCY_RED_FLAG");
  assert.equal(rBn.language, "bn-IN");

  const es = createCallSession("CA-ES");
  const rEs = evaluateClinicalTurn(es, "Tengo dolor en el pecho y no puedo respirar bien");
  assert.equal(rEs.deterministicOverride, true);
  assert.equal(rEs.triageLevel, "EMERGENCY_RED_FLAG");
  assert.equal(rEs.language, "es-US");
  assert.ok(rEs.spokenReply.includes("911"));
});
