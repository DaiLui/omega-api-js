/**
 * omega_api models · the typed shape of what the judge returns.
 *
 * Mirrors the public response allow-list of POST /api/v1/judge.php, which is
 * EVERYTHING the endpoint returns:
 *   turn_id · decision · reason_family · side · operator.gate · idempotent_replay?
 *
 * No geometry (sigma, omega, distance, R_mean, CSM) is ever in the response, so it
 * is never in these models. The SDK does not compute or infer anything the judge did not send.
 */

export interface Gate {
  action: string; // release | clarify | suppress | none
  releaseOriginal: boolean;
  verdict?: string; // S | 1 | O | UNKNOWN
  planTier?: string; // SHADOW | OPERATOR
  operatorEnabled: boolean;
}

export function gateFromObject(d: unknown): Gate {
  const o = (d && typeof d === "object" ? (d as Record<string, unknown>) : {}) as Record<string, unknown>;
  return {
    action: typeof o.action === "string" ? o.action : "none",
    releaseOriginal: o.release_original !== undefined ? Boolean(o.release_original) : true,
    verdict: typeof o.verdict === "string" ? o.verdict : undefined,
    planTier: typeof o.plan_tier === "string" ? o.plan_tier : undefined,
    operatorEnabled: Boolean(o.operator_enabled),
  };
}

export class Decision {
  turnId: string;
  decision: string; // PROCEED | CLARIFY | STOP  (or UNKNOWN on fail-open)
  reasonFamily: string;
  side: string;
  gate: Gate;
  idempotentReplay: boolean;
  judged: boolean; // false = no verdict reached (fail-open synthetic)
  error?: Error; // the caught transport/server error, if judged is false

  constructor(init: {
    turnId: string;
    decision: string;
    reasonFamily: string;
    side: string;
    gate: Gate;
    idempotentReplay?: boolean;
    judged?: boolean;
    error?: Error;
  }) {
    this.turnId = init.turnId;
    this.decision = init.decision;
    this.reasonFamily = init.reasonFamily;
    this.side = init.side;
    this.gate = init.gate;
    this.idempotentReplay = init.idempotentReplay ?? false;
    this.judged = init.judged ?? true;
    this.error = init.error;
  }

  /** Show the original response. True in SHADOW and on a clean PROCEED; True on fail-open. */
  get release(): boolean {
    return Boolean(this.gate.releaseOriginal);
  }

  get isClarify(): boolean {
    return this.gate.action === "clarify";
  }

  get isSuppress(): boolean {
    return this.gate.action === "suppress";
  }

  static fromResponse(resp: Record<string, unknown>): Decision {
    const operator = (resp.operator && typeof resp.operator === "object"
      ? (resp.operator as Record<string, unknown>)
      : {}) as Record<string, unknown>;
    return new Decision({
      turnId: String(resp.turn_id ?? ""),
      decision: String(resp.decision ?? ""),
      reasonFamily: String(resp.reason_family ?? "unknown"),
      side: String(resp.side ?? "unknown"),
      gate: gateFromObject(operator.gate),
      idempotentReplay: Boolean(resp.idempotent_replay ?? false),
    });
  }

  /**
   * A synthetic decision used ONLY by judgeOrRelease() on transport/server failure.
   * The judge is an observer, not a barrier: when it cannot be reached, the caller's
   * chosen policy is to release the original. Honest: decision='UNKNOWN', judged=false,
   * error carried, while release resolves true.
   */
  static failOpen(error: Error): Decision {
    return new Decision({
      turnId: "",
      decision: "UNKNOWN",
      reasonFamily: "unknown",
      side: "unknown",
      gate: { action: "none", releaseOriginal: true, operatorEnabled: false },
      judged: false,
      error,
    });
  }
}
