/**
 * omega_api client · a thin client over POST /api/v1/judge.php.
 *
 * One HTTP POST per turn. No client-side state between turns (the server custodies it,
 * per sessionId). No judge logic here — a comfort layer over the same HTTP call the
 * curl and Python examples already make.
 *
 * Zero runtime dependencies · native global fetch (Node 18+).
 */
import { randomUUID } from "node:crypto";
import {
  OmegaAuthError,
  OmegaConfigError,
  OmegaConflict,
  OmegaRateLimited,
  OmegaRequestError,
  OmegaServerError,
  OmegaTransportError,
} from "./errors.js";
import { Decision } from "./models.js";

const DEFAULT_BASE_URL = "https://omega.dailui.com";
const JUDGE_PATH = "/api/v1/judge.php";
const SDK_VERSION = "0.1.0";

export type TextField = string | { text: string } | undefined;

export interface JudgeOptions {
  input?: TextField;
  output?: TextField;
  sessionId?: string;
  turnId?: string;
  privacyMode?: "FULL" | "REDACTED";
}

export interface OmegaOptions {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
}

function normalizeText(field: TextField): string | { text: string } | undefined {
  if (field === undefined || field === null) return undefined;
  if (typeof field === "string") return field;
  if (typeof field === "object" && typeof (field as { text?: unknown }).text === "string") {
    return { text: (field as { text: string }).text };
  }
  throw new OmegaRequestError(0, "INVALID_REQUEST", "input/output must be a string or { text: string }");
}

export class Omega {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(opts: OmegaOptions = {}) {
    const key = opts.apiKey ?? process.env.OMEGA_API_KEY;
    if (!key) {
      throw new OmegaConfigError(
        "No API key. Pass { apiKey } or set OMEGA_API_KEY in the environment."
      );
    }
    this.apiKey = key;
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = opts.timeoutMs ?? 10000;
  }

  /** Judge one turn. Rejects on any error (auth, request, conflict, rate-limit, server, transport). */
  async judge(opts: JudgeOptions): Promise<Decision> {
    const sessionId = opts.sessionId ?? Omega.mintSessionId();
    const payload = this._buildPayload(sessionId, opts);
    const resp = await this._postJudge(payload);
    return Decision.fromResponse(resp);
  }

  /**
   * Fail-open convenience · CLIENT POLICY, not hidden behaviour.
   * Catches ONLY OmegaTransportError and OmegaServerError and resolves a synthetic
   * Decision with release===true (judged===false, error carried). Auth, request-shape,
   * conflict and rate-limit still reject.
   */
  async judgeOrRelease(opts: JudgeOptions): Promise<Decision> {
    try {
      return await this.judge(opts);
    } catch (e) {
      if (e instanceof OmegaTransportError || e instanceof OmegaServerError) {
        return Decision.failOpen(e);
      }
      throw e;
    }
  }

  /** A conversation-scoped handle. One sessionId per real conversation. */
  session(sessionId: string): Session {
    if (typeof sessionId !== "string" || sessionId === "") {
      throw new OmegaRequestError(0, "INVALID_REQUEST", "sessionId must be a non-empty string");
    }
    return new Session(this, sessionId);
  }

  // --- internals ----------------------------------------------------------

  static mintSessionId(): string {
    return "sess_" + randomUUID().replace(/-/g, "");
  }

  _buildPayload(sessionId: string, opts: JudgeOptions): Record<string, unknown> {
    const inField = normalizeText(opts.input);
    const outField = normalizeText(opts.output);
    if (inField === undefined && outField === undefined) {
      throw new OmegaRequestError(0, "INVALID_REQUEST", "At least one of input / output must be provided");
    }
    const payload: Record<string, unknown> = { session_id: sessionId };
    if (inField !== undefined) payload.input = inField;
    if (outField !== undefined) payload.output = outField;
    // turn_id: omit by default · the server assigns a project-unique id and returns it.
    if (opts.turnId) payload.turn_id = opts.turnId;
    if (opts.privacyMode) payload.privacy_mode = opts.privacyMode;
    // never sent: observed_events (deprecated/ignored) · bridge_state (server-custodied).
    return payload;
  }

  async _postJudge(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const url = this.baseUrl + JUDGE_PATH;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + this.apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "omega-api-js/" + SDK_VERSION,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (e) {
      throw new OmegaTransportError(`Transport error reaching the judge: ${(e as Error).message}`);
    } finally {
      clearTimeout(timer);
    }

    const bodyText = await res.text().catch(() => "");
    if (!res.ok) {
      throw Omega.errorForStatus(res.status, bodyText, res.headers);
    }
    return Omega.parseBody(bodyText);
  }

  static parseBody(body: string): Record<string, unknown> {
    let obj: unknown;
    try {
      obj = body ? JSON.parse(body) : {};
    } catch {
      throw new OmegaServerError(200, "BAD_RESPONSE", "Response was not valid JSON");
    }
    if (!obj || typeof obj !== "object") {
      throw new OmegaServerError(200, "BAD_RESPONSE", "Response was not a JSON object");
    }
    return obj as Record<string, unknown>;
  }

  static errorForStatus(status: number, raw: string, headers: Headers): Error {
    let code = "ERROR";
    let message = raw || "";
    try {
      const parsed = raw ? JSON.parse(raw) : {};
      const err = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>).error : undefined;
      if (err && typeof err === "object") {
        const e = err as Record<string, unknown>;
        if (typeof e.code === "string") code = e.code;
        if (typeof e.message === "string") message = e.message;
      }
    } catch {
      /* keep raw */
    }
    if (status === 401 || status === 403) {
      return new OmegaAuthError(status, code, message || "Authorization failed");
    }
    if (status === 409) {
      return new OmegaConflict(status, code || "TURN_CONFLICT", message || "Turn id conflict");
    }
    if (status === 429) {
      const ra = headers.get("retry-after");
      const retryAfter = ra !== null && ra !== "" && !Number.isNaN(Number(ra)) ? Number(ra) : undefined;
      return new OmegaRateLimited(status, code || "RATE_LIMITED", message || "Rate limited", retryAfter);
    }
    if (status >= 400 && status < 500) {
      return new OmegaRequestError(status, code, message || "Bad request");
    }
    return new OmegaServerError(status, code, message || "Server error");
  }
}

/** A conversation-scoped handle that fixes sessionId across turns. */
export class Session {
  readonly sessionId: string;
  private readonly omega: Omega;

  constructor(omega: Omega, sessionId: string) {
    this.omega = omega;
    this.sessionId = sessionId;
  }

  judge(opts: Omit<JudgeOptions, "sessionId"> = {}): Promise<Decision> {
    return this.omega.judge({ ...opts, sessionId: this.sessionId });
  }

  judgeOrRelease(opts: Omit<JudgeOptions, "sessionId"> = {}): Promise<Decision> {
    return this.omega.judgeOrRelease({ ...opts, sessionId: this.sessionId });
  }
}
