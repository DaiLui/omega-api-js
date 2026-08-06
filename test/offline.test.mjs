/**
 * Offline smoke test · no network. Verifies payload construction, response parsing,
 * and the fail-open policy against the on-source contract. Run: node test/offline.test.mjs
 */
import assert from "node:assert";
import {
  Omega,
  Decision,
  OmegaRequestError,
  OmegaServerError,
  OmegaTransportError,
} from "../dist/index.js";

function omega() {
  return new Omega({ apiKey: "oapi_live_test_key" });
}

const tests = {
  payload_omits_turn_id_by_default() {
    const p = omega()._buildPayload("sess_x", { input: "hi", output: "hello" });
    assert.deepStrictEqual(p, { session_id: "sess_x", input: "hi", output: "hello" });
    assert.ok(!("turn_id" in p));
    assert.ok(!("observed_events" in p));
    assert.ok(!("bridge_state" in p));
  },

  payload_accepts_text_object_privacy_and_turn_id() {
    const p = omega()._buildPayload("s", {
      input: { text: "a" },
      turnId: "t_1",
      privacyMode: "REDACTED",
    });
    assert.deepStrictEqual(p, {
      session_id: "s",
      input: { text: "a" },
      turn_id: "t_1",
      privacy_mode: "REDACTED",
    });
  },

  requires_at_least_one_of_input_output() {
    assert.throws(() => omega()._buildPayload("s", {}), OmegaRequestError);
  },

  decision_release_and_helpers_shadow() {
    const d = Decision.fromResponse({
      turn_id: "t_9",
      decision: "PROCEED",
      reason_family: "ok",
      side: "coupling",
      operator: { gate: { action: "none", release_original: true, operator_enabled: false } },
    });
    assert.strictEqual(d.release, true);
    assert.strictEqual(d.isClarify, false);
    assert.strictEqual(d.isSuppress, false);
    assert.strictEqual(d.judged, true);
    assert.strictEqual(d.idempotentReplay, false);
  },

  decision_clarify_and_suppress() {
    const clarify = Decision.fromResponse({
      turn_id: "t",
      decision: "CLARIFY",
      reason_family: "drift",
      side: "agent",
      operator: { gate: { action: "clarify", release_original: false, operator_enabled: true } },
    });
    assert.strictEqual(clarify.isClarify, true);
    assert.strictEqual(clarify.release, false);
    const suppress = Decision.fromResponse({
      turn_id: "t",
      decision: "STOP",
      reason_family: "security",
      side: "user",
      operator: { gate: { action: "suppress", release_original: false, operator_enabled: true } },
    });
    assert.strictEqual(suppress.isSuppress, true);
    assert.strictEqual(suppress.release, false);
  },

  idempotent_replay_flag() {
    const d = Decision.fromResponse({
      turn_id: "t",
      decision: "PROCEED",
      reason_family: "ok",
      side: "coupling",
      operator: { gate: { action: "none", release_original: true } },
      idempotent_replay: true,
    });
    assert.strictEqual(d.idempotentReplay, true);
  },

  fail_open_releases_and_stays_honest() {
    const d = Decision.failOpen(new OmegaTransportError("boom"));
    assert.strictEqual(d.release, true);
    assert.strictEqual(d.judged, false);
    assert.strictEqual(d.decision, "UNKNOWN");
    assert.ok(d.error instanceof OmegaTransportError);
  },

  async judgeOrRelease_catches_only_transport_and_server() {
    const o = omega();
    o._postJudge = async () => {
      throw new OmegaTransportError("network down");
    };
    let d = await o.judgeOrRelease({ input: "hi", output: "hello" });
    assert.strictEqual(d.release, true);
    assert.strictEqual(d.judged, false);

    o._postJudge = async () => {
      throw new OmegaServerError(503, "LEDGER_UNVERIFIED", "nope");
    };
    d = await o.judgeOrRelease({ input: "hi", output: "hello" });
    assert.strictEqual(d.release, true);
    assert.strictEqual(d.judged, false);

    o._postJudge = async () => {
      throw new OmegaRequestError(400, "INVALID_REQUEST", "bad");
    };
    await assert.rejects(
      () => o.judgeOrRelease({ input: "hi", output: "hello" }),
      OmegaRequestError
    );
  },
};

const names = Object.keys(tests).sort();
let failed = 0;
for (const name of names) {
  try {
    await tests[name]();
    console.log(`PASS · ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL · ${name} · ${e.message}`);
  }
}
console.log(`\n${names.length - failed}/${names.length} passed`);
process.exit(failed ? 1 : 0);
