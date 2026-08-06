/**
 * @dailui/omega-api · a thin, typed JavaScript/TypeScript client for the Omega-API geometric judge.
 *
 *   import { Omega } from "@dailui/omega-api";
 *   const omega = new Omega();                    // reads OMEGA_API_KEY
 *   const d = await omega.judge({ input: "hi", output: "hello" });
 *   if (d.release) show(reply);
 *
 * Not an SDK that wraps the judge — a comfort layer over one HTTP call.
 * Every future SDK is a thin client over the same judge.
 */
export { Omega, Session } from "./client.js";
export type { JudgeOptions, OmegaOptions, TextField } from "./client.js";
export { Decision, gateFromObject } from "./models.js";
export type { Gate } from "./models.js";
export {
  OmegaError,
  OmegaConfigError,
  OmegaAPIError,
  OmegaAuthError,
  OmegaRequestError,
  OmegaConflict,
  OmegaRateLimited,
  OmegaServerError,
  OmegaTransportError,
} from "./errors.js";

export const VERSION = "0.1.0";
