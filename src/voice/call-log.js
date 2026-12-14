/**
 * In-memory call session log for the dashboard and demo. Phone numbers are
 * masked before storage; transcripts keep only what the agent was asked and
 * answered, capped per call. Nothing here is persisted to disk.
 */
export function maskPhone(number) {
  const s = String(number ?? "");
  if (s.length < 7) return "***";
  return `${s.slice(0, 4)}***${s.slice(-2)}`;
}

export class CallLog {
  constructor(limit = 50) {
    this.limit = limit;
    this.calls = [];
  }

  start({ callSid, from, to }) {
    const call = {
      callSid: callSid ?? `sim-${Date.now()}`,
      from: maskPhone(from),
      to: maskPhone(to),
      startedAt: new Date().toISOString(),
      endedAt: null,
      turns: [],
      interruptions: 0,
    };
    this.calls.unshift(call);
    this.calls = this.calls.slice(0, this.limit);
    return call;
  }

  turn(call, question, reply, engine) {
    if (!call) return;
    call.turns.push({ at: new Date().toISOString(), question, reply, engine });
    call.turns = call.turns.slice(-20);
  }

  interrupt(call) {
    if (call) call.interruptions += 1;
  }

  end(call) {
    if (call) call.endedAt = new Date().toISOString();
  }

  list() {
    return this.calls;
  }
}
