/**
 * omega_api errors · typed hierarchy (parity with the Python SDK).
 *
 * Every failure surfaces as a typed error. Nothing is swallowed silently.
 * judge() rejects on all of these. judgeOrRelease() catches ONLY
 * OmegaTransportError and OmegaServerError (see client.ts) and releases the
 * original; every other error still rejects.
 */

export class OmegaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OmegaError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** No API key was provided and OMEGA_API_KEY is not set. Thrown before any network call. */
export class OmegaConfigError extends OmegaError {
  constructor(message: string) {
    super(message);
    this.name = "OmegaConfigError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** An error returned by the API, with an HTTP status and an error code. */
export class OmegaAPIError extends OmegaError {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(`[${status} ${code}] ${message}`);
    this.name = "OmegaAPIError";
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** 401 / 403 · missing or invalid key, or a capability the key does not have. */
export class OmegaAuthError extends OmegaAPIError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
    this.name = "OmegaAuthError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** 400 / 422 · malformed request or invalid privacyMode. */
export class OmegaRequestError extends OmegaAPIError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
    this.name = "OmegaRequestError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** 409 TURN_CONFLICT · a different turn was sent on a turnId already used in this project. */
export class OmegaConflict extends OmegaAPIError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
    this.name = "OmegaConflict";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** 429 · rate limited. retryAfter is seconds, when the server provides it. */
export class OmegaRateLimited extends OmegaAPIError {
  retryAfter?: number;
  constructor(status: number, code: string, message: string, retryAfter?: number) {
    super(status, code, message);
    this.name = "OmegaRateLimited";
    this.retryAfter = retryAfter;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** 5xx · a transient server / kernel / ledger error. */
export class OmegaServerError extends OmegaAPIError {
  constructor(status: number, code: string, message: string) {
    super(status, code, message);
    this.name = "OmegaServerError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** The request never reached a verdict: network failure, DNS, TLS, abort, or timeout. */
export class OmegaTransportError extends OmegaError {
  constructor(message: string) {
    super(message);
    this.name = "OmegaTransportError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
