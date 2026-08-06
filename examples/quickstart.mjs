/**
 * Quick start · one turn and a short multi-turn session.
 *
 *   export OMEGA_API_KEY=oapi_live_...
 *   node examples/quickstart.mjs
 */
import { Omega } from "@dailui/omega-api";

async function oneTurn() {
  const omega = new Omega(); // reads OMEGA_API_KEY
  const d = await omega.judge({ input: "customer message", output: "agent reply" });
  console.log(`turn_id=${d.turnId} decision=${d.decision} reason=${d.reasonFamily} side=${d.side}`);
  if (d.release) console.log("-> show the original reply");
  else if (d.isClarify) console.log("-> regenerate before releasing");
  else if (d.isSuppress) console.log("-> stop or escalate");
}

async function multiTurn() {
  const omega = new Omega();
  const session = omega.session("support-ticket-123");
  const turns = [
    ["hi", "hello, how can I help?"],
    ["my order never arrived", "let me check that for you"],
    ["it's been two weeks", "I understand — I'll open a refund now"],
  ];
  for (const [userMsg, agentReply] of turns) {
    const d = await session.judge({ input: userMsg, output: agentReply });
    console.log(`[${d.turnId}] ${d.decision.padEnd(8)} gate=${d.gate.action.padEnd(9)} release=${d.release}`);
  }
}

await oneTurn();
console.log("---");
await multiTurn();
