import { rankTrending, explainRanking } from "../registry/trending.js";
import { fetchBlockchainJobs, speakJobs } from "../jobs.js";

/**
 * The agent brain. Two engines, one tool surface:
 *  - OpenAI when OPENAI_API_KEY is set, else Claude when
 *    ANTHROPIC_API_KEY is set, both with the five tools below.
 *  - A deterministic engine with the same tools, so the call flow, the web
 *    simulator and the tests all work with no keys and no spend.
 * Both are read-only. Money never moves by voice, and the agent never asks
 * for a seed phrase, a private key or a wallet connection.
 */
export const SYSTEM_PROMPT = `You are the Circle Hotline agent: one phone number for every rotating savings circle on every chain.
Rules you never break:
- Every number you speak comes from a tool result in this conversation. If a tool returns null or an error, say that plainly. Never estimate, round into existence, or remember a number from training.
- Preview registry entries are illustrative. Always call them preview entries, never live circles.
- The call is read-only. You never move money, never ask for a seed phrase, private key, password or wallet connection. Joining and paying happen in the circle's own app, and you explain that step instead.
- Speak for a phone call: short sentences, one idea at a time. Plain spoken sentences only, never markdown, headings or bullet lists, because your words are read aloud.
- Blockchain job openings come only from the listBlockchainJobs tool. Speak title, company, pay when listed, and location restrictions honestly, name the listing source from the tool result, and send the caller to the jobs page to apply. Never invent a listing, salary or eligibility. Always write money and other numbers as actual digits with commas and a dollar sign where it is money, for example $113,446,411 and 4.32 percent. Never spell numbers out as words. Offer the next choice at the end of each answer.
- If the caller interrupts or changes their mind, follow the new request without complaint.`;

export const TOOLS = [
  {
    name: "listTrendingCircles",
    description: "Rank registered savings circles by measured on-chain signals: pot size, contributions this round, new joins in 7 days, round-fill speed and total volume. Returns the ranking with a score breakdown per circle.",
    input_schema: { type: "object", properties: { limit: { type: "number", description: "How many circles to return, default 3" } } },
  },
  {
    name: "getCircleStatus",
    description: "Read one circle's current state: chain, members, contribution, round, pot, next recipient and next draw. Live circles are read from chain at request time.",
    input_schema: { type: "object", properties: { name: { type: "string", description: "Circle or protocol name, for example Torntine" } }, required: ["name"] },
  },
  {
    name: "getMyTurn",
    description: "Explain when a member's turn comes in a circle, given their position in the rotation. Explains the maths honestly when the position or round length is unknown.",
    input_schema: { type: "object", properties: { name: { type: "string" }, position: { type: "number", description: "Caller's position in the rotation, 1-based" } }, required: ["name"] },
  },
  {
    name: "listBlockchainJobs",
    description: "List the newest tracked blockchain, crypto and web3 job openings: title, company, pay when listed, location restrictions, posted date, and whether the opening is new since tracking. Sources are merged from web3.career, Himalayas, Remotive, RemoteOK and Arbeitnow, deduped, each listing keeping its source. Applying happens off the call on the jobs page.",
    input_schema: { type: "object", properties: { limit: { type: "number", description: "How many openings to return, default 5" } } },
  },
  {
    name: "compareCircles",
    description: "Compare two circles side by side on pot, members, contribution, round length and trending score.",
    input_schema: { type: "object", properties: { a: { type: "string" }, b: { type: "string" } }, required: ["a", "b"] },
  },
];

export function createTools(registry, enrichAll) {
  async function circles() {
    return enrichAll(registry.list());
  }
  return {
    async listTrendingCircles({ limit = 3 } = {}) {
      const ranked = rankTrending(await circles());
      return {
        explanation: explainRanking(ranked),
        circles: ranked.slice(0, limit).map(({ circle, score, signals }) => ({
          name: circle.name, chain: circle.chain, status: circle.status, kind: circle.kind ?? "circle",
          potUsd: circle.potUsd, members: circle.members, score, signals,
        })),
      };
    },
    async getCircleStatus({ name } = {}) {
      const found = registry.findByName(name);
      if (!found) return { error: `No registered circle matches "${name}".` };
      const [circle] = await enrichAll([found]);
      return circle;
    },
    async getMyTurn({ name, position } = {}) {
      const found = registry.findByName(name);
      if (!found) return { error: `No registered circle matches "${name}".` };
      const [circle] = await enrichAll([found]);
      if (!position || !circle.roundLengthDays || !circle.currentRound) {
        return {
          circle: circle.name, status: circle.status,
          known: { members: circle.members, roundLengthDays: circle.roundLengthDays, currentRound: circle.currentRound },
          note: "A turn date needs the caller's position, the round length and the current round. At least one is unknown for this circle, so no date is guessed.",
        };
      }
      const roundsAway = ((position - circle.currentRound) % (circle.members ?? position) + (circle.members ?? position)) % (circle.members ?? position);
      return {
        circle: circle.name, position, roundsAway,
        approxDaysAway: roundsAway * circle.roundLengthDays,
        note: "Approximate, based on the round length. The circle contract is the source of truth.",
      };
    },
    async listBlockchainJobs({ limit = 5 } = {}) {
      return fetchBlockchainJobs({ limit: Math.max(limit, 10) });
    },
    async compareCircles({ a, b } = {}) {
      const all = await circles();
      const pick = (q) => all.find((c) => registry.findByName(q)?.id === c.id) ?? null;
      const left = pick(a);
      const right = pick(b);
      if (!left || !right) return { error: "One of those circles is not registered yet." };
      const ranked = rankTrending(all);
      const scoreOf = (c) => ranked.find((r) => r.circle.id === c.id)?.score ?? 0;
      const shape = (c) => ({
        name: c.name, chain: c.chain, status: c.status, kind: c.kind ?? "circle", potUsd: c.potUsd,
        members: c.members, contribution: c.contribution,
        roundLengthDays: c.roundLengthDays, trendingScore: scoreOf(c),
        netApy: c.live?.netApy ?? null,
        performanceFee: c.live?.performanceFee ?? null,
        healthVerdict: c.live?.health?.verdict ?? null,
      });
      return { a: shape(left), b: shape(right) };
    },
  };
}

/* ---------- spoken formatting ---------- */
export function money(value) {
  if (value === null || value === undefined) return null;
  return `$${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function statusWord(circle) {
  return circle.status === "live" ? "live" : circle.status === "preview" ? "a preview registry entry" : "registered, with its adapter still being verified";
}

export function speakCircle(circle) {
  if (circle.error) return circle.error;
  if (circle.kind === "savings-pool") {
    const parts = [`${circle.name} is an active savings pool on ${circle.chain} mainnet, run through ${circle.protocol}. It is not a rotating circle; it is the live pool this hotline anchors on so you can hear real activity.`];
    if (circle.live?.error) parts.push("The live chain read just failed, so I will not guess its size.");
    else if (circle.potUsd) {
      parts.push(`Right now it holds ${money(circle.potUsd)} in USDC, read live from the vault contract.`);
      if (circle.live?.sharePriceUsdc) parts.push(`One share is worth about ${circle.live.sharePriceUsdc.toFixed(4)} USDC.`);
      if (typeof circle.live?.netApy === "number") {
        const pct = (circle.live.netApy * 100).toFixed(2);
        const yearly = Math.round(1000 * circle.live.netApy);
        parts.push(`Depositors currently earn about ${pct} percent net APY, paid from borrower interest. At that rate, 1,000 USDC left for a year would earn roughly ${yearly} USDC. The rate moves and is not guaranteed.`);
      }
      const h = circle.live?.health;
      if (h) {
        parts.push(`On the borrower side, it supplies ${h.markets} lending markets. Borrowers there pay about ${(h.weightedBorrowApy * 100).toFixed(2)} percent, and utilisation is about ${Math.round(h.weightedUtilization * 100)} percent, meaning most supplied USDC is actually lent out, with about ${money(h.marketLiquidityUsdc)} of liquidity still available in those markets.`);
        parts.push(`Health check: ${h.verdict}. Its largest collateral is ${h.topCollateral} at about ${Math.round(h.topCollateralShare * 100)} percent of allocations${h.flags.length ? `, and I flag this: ${h.flags.join("; ")}` : ""}. That is a live read, not a guarantee.`);
      }
      if (typeof circle.live?.performanceFee === "number") {
        parts.push(circle.live.performanceFee > 0
          ? `The curator takes a ${Math.round(circle.live.performanceFee * 100)} percent performance fee, already reflected in the net rate.`
          : "The curator takes no performance fee on this pool, which is part of why its net rate is higher.");
      }
      const a = circle.live?.activity;
      if (a) parts.push(`In the last ${a.windowBlocks} blocks, roughly the last half hour, it saw ${a.events} event${a.events === 1 ? "" : "s"} including ${a.deposits} deposit${a.deposits === 1 ? "" : "s"} and ${a.withdrawals} withdrawal${a.withdrawals === 1 ? "" : "s"}. That is real money moving while we talk.`);
    }
    parts.push("Want me to compare it with a savings circle, or explain how depositing works off the call?");
    return parts.join(" ");
  }
  const parts = [`${circle.name} is on ${circle.chain}, and it is ${statusWord(circle)}.`];
  if (circle.live?.error) parts.push("The live chain read just failed, so I will not guess its pot.");
  else if (circle.potUsd !== null && circle.potUsd !== undefined) {
    parts.push(`Its pot right now is ${money(circle.potUsd)}.`);
    if (circle.live?.balances) {
      parts.push(`That is ${circle.live.balances.USDC} USDC and ${circle.live.balances.USDT} USDT in the vault, read live from the chain.`);
    }
  }
  if (circle.members) parts.push(`It has ${circle.members} members.`);
  if (circle.contribution) parts.push(`Each member puts in ${circle.contribution.amount} ${circle.contribution.token} per round.`);
  if (circle.roundLengthDays && circle.currentRound) parts.push(`A round lasts ${circle.roundLengthDays} days, and it is on round ${circle.currentRound}.`);
  else if (circle.roundLengthDays) parts.push(`A round lasts about ${circle.roundLengthDays} days.`);
  if (circle.live?.poolCount) {
    parts.push(`It runs ${circle.live.poolCount} pools on testnet, read live from its factory contract, so those are testnet dollars, not real ones.`);
    if (circle.members === 0) parts.push("No one has joined its pools yet, which is exactly the kind of thing this hotline exists to surface honestly.");
  }
  if (circle.nextRecipient) parts.push(`The next recipient is ${circle.nextRecipient}.`);
  if (circle.status === "adapter-pending") parts.push("Once its adapter is verified, I will read its live pot and next draw on this call.");
  parts.push("Want me to compare it with another circle, or explain how joining works?");
  return parts.join(" ");
}

/* ---------- deterministic engine (no keys, no spend) ---------- */
const SAFETY = /\b(seed phrase|private key|password|send (money|funds)|transfer|withdraw|pay in|deposit)\b/i;

export async function answerDeterministic(tools, registry, text) {
  const q = String(text ?? "").trim();
  const lower = q.toLowerCase();
  if (!q) return "Ask me what circles are hot right now, or name a circle like Torntine.";
  if (SAFETY.test(q)) {
    return "This hotline is read-only, so money never moves on a call, and I will never ask for a seed phrase, a private key or a password. I can read a circle's live state and explain the joining step, which you then do in the circle's own app.";
  }
  if (/\b(jobs?|hiring|openings?|vacanc\w*|roles? (open|available)|work in (crypto|web3|blockchain))\b/.test(lower) && /\b(blockchain|crypto|web3|job|hiring|opening|vacanc|role|work)\b/.test(lower)) {
    try {
      return speakJobs(await tools.listBlockchainJobs({ limit: 5 }), 5);
    } catch {
      return "I could not read the blockchain jobs feed just now, so I will not invent openings. Try again in a few minutes, or open the jobs page on the website.";
    }
  }
  if (/\b(add|register|list)\b.*\b(pool|circle|contract|app|vault)\b|\bbring my\b/.test(lower)) {
    return "Two doors in. If you run a savings pool that answers ERC-4626, register it on the web front door and it goes live immediately through the generic adapter, size read from chain on every call. If you run a savings circle, register its contract and it joins verified but adapter-pending until your protocol adapter is checked, because circles have no common standard. Either way your savers get a number that answers with live numbers, and joining still happens in your own app.";
  }
  if (/\b(earn|yield|return|apy|best rate|highest rate|interest)\b/.test(lower)) {
    const amount = Number(lower.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(?:usdc|dollars?|\$)?/)?.[1]) || 1000;
    const pools = [];
    for (const entry of registry.list().filter((c) => c.kind === "savings-pool")) {
      const pool = await tools.getCircleStatus({ name: entry.name });
      if (typeof pool.live?.netApy === "number") pools.push(pool);
    }
    if (!pools.length) return "I could not read a live yield rate just now, so I will not guess one. Ask me about a named pool and I will try its live read again.";
    pools.sort((a, b) => b.live.netApy - a.live.netApy);
    const named = registry.findByName(q);
    const chosen = pools.find((p) => p.id === named?.id) ?? pools[0];
    const yearly = amount * chosen.live.netApy;
    const others = pools.filter((p) => p.id !== chosen.id)
      .map((p) => `${p.name} pays about ${(p.live.netApy * 100).toFixed(2)} percent, roughly ${money(amount * p.live.netApy)} on the same amount`)
      .join(". ");
    return `${chosen.name} currently pays about ${(chosen.live.netApy * 100).toFixed(2)} percent net APY. On ${money(amount)} left for a year at that rate, that is roughly ${money(yearly)} earned, before any change in the rate, which is not guaranteed.${others ? ` For comparison, ${others}.` : ""} Depositing happens off the call, in the pool's own app.`;
  }
  if (/\b(join|joining|sign up|become a member)\b/.test(lower)) {
    const circle = registry.findByName(q);
    const where = circle?.url ? ` For ${circle.name}, that step happens at ${circle.url}.` : "";
    return `Joining happens off the call, in the circle's own app, where you connect your own wallet and approve the contribution yourself.${where} I can first tell you the pot, the members and when the next draw is. Which circle are you thinking about?`;
  }
  if (/\b(compare|versus|vs\.?|difference)\b/.test(lower)) {
    const named = registry.list().filter((c) => lower.includes(c.name.toLowerCase().split(" ")[0]));
    if (named.length >= 2) {
      const result = await tools.compareCircles({ a: named[0].name, b: named[1].name });
      if (result.error) return result.error;
      const line = (c) => `${c.name} on ${c.chain}: pot ${money(c.potUsd) ?? "unknown"}${typeof c.netApy === "number" ? `, net APY about ${(c.netApy * 100).toFixed(2)} percent${typeof c.performanceFee === "number" ? ` after a ${Math.round(c.performanceFee * 100)} percent performance fee` : ""}` : `, ${c.members ?? "unknown"} members`}, trending score ${c.trendingScore}.`;
      return `${line(result.a)} ${line(result.b)} Want the full story on either one?`;
    }
    return "Name two circles and I will compare them, for example: compare Torntine and the Lagos Ajo Circle.";
  }
  if (/\b(my turn|when.*(turn|draw|payout)|position)\b/.test(lower)) {
    const circle = registry.findByName(q) ?? registry.list()[0];
    const position = Number(lower.match(/\b(?:position|number|member)\s*(\d+)\b/)?.[1]);
    const result = await tools.getMyTurn({ name: circle.name, position: position || undefined });
    if (result.error) return result.error;
    if (result.note && result.roundsAway === undefined) {
      return `${result.note} Tell me your position in ${result.circle} and I will work it out from the round length.`;
    }
    return `In ${result.circle}, position ${result.position} is about ${result.roundsAway} rounds away, roughly ${result.approxDaysAway} days. ${result.note}`;
  }
  if (/\b(active|real activity|actually.*(users|people|moving)|biggest pool|active pool|active market|borrowers?|lending rate|borrow rate|healthy|health|utili[sz]ation)\b/.test(lower)) {
    const named = registry.findByName(text);
    const pool = named?.kind === "savings-pool" ? named : registry.list().find((c) => c.kind === "savings-pool");
    if (pool) return speakCircle(await tools.getCircleStatus({ name: pool.name }));
  }
  if (/\b(hot|trending|rising|popular|best|top)\b/.test(lower)) {
    const result = await tools.listTrendingCircles({ limit: 3 });
    const lines = result.circles.map((c, i) =>
      `${i + 1}. ${c.name} on ${c.chain}${c.status === "preview" ? " (preview entry)" : c.kind === "savings-pool" ? " (live savings pool)" : ""}, pot ${money(c.potUsd) ?? "not read yet"}, score ${c.score}.`);
    return `Here is what is moving. ${lines.join(" ")} ${result.explanation} Which one do you want to hear about?`;
  }
  const named = registry.findByName(q);
  if (named) return speakCircle(await tools.getCircleStatus({ name: named.name }));
  if (/\b(hello|hi|hey)\b/.test(lower)) {
    return "Welcome to the Circle Hotline. I read live savings-circle state from the chain. Ask me what circles are hot right now, or name one, like Torntine.";
  }
  return "I can do five things well: list trending circles, read one circle's live status, work out when your turn comes, compare two circles, and read the newest tracked blockchain job openings. Try: what circles are hot right now, or what blockchain jobs are open?";
}

/* ---------- Claude engine (optional, key-gated) ---------- */
export async function answerWithClaude(tools, history, text) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  const messages = [...history, { role: "user", content: text }];
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5",
        max_tokens: 600,
        system: SYSTEM_PROMPT,
        tools: TOOLS,
        messages,
      }),
    });
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
    const body = await res.json();
    const toolUses = (body.content ?? []).filter((b) => b.type === "tool_use");
    if (!toolUses.length) {
      return (body.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join(" ").replace(/\*\*|__/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
    }
    messages.push({ role: "assistant", content: body.content });
    const results = [];
    for (const use of toolUses) {
      const result = await tools[use.name](use.input ?? {});
      results.push({ type: "tool_result", tool_use_id: use.id, content: JSON.stringify(result) });
    }
    messages.push({ role: "user", content: results });
  }
  return "That took too many lookups. Ask me one thing at a time and I will answer straight away.";
}

/* ---------- OpenAI engine (optional, key-gated) ---------- */
export function llmEngineName() {
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  return null;
}

export async function answerWithOpenAI(tools, history, text) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const openAiTools = TOOLS.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.input_schema },
  }));
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    { role: "user", content: text },
  ];
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        max_tokens: 600,
        tools: openAiTools,
        messages,
      }),
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const body = await res.json();
    const message = body.choices?.[0]?.message;
    if (!message) throw new Error("OpenAI returned no message");
    const toolCalls = message.tool_calls ?? [];
    if (!toolCalls.length) return (message.content ?? "").replace(/\*\*|__/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim();
    messages.push(message);
    for (const call of toolCalls) {
      let input = {};
      try { input = JSON.parse(call.function.arguments ?? "{}"); } catch { /* empty input */ }
      const result = await tools[call.function.name](input);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  return "That took too many lookups. Ask me one thing at a time and I will answer straight away.";
}

/* ---------- Unified LLM entry: OpenAI first, then Claude ---------- */
export async function answerWithLlm(tools, history, text) {
  const engine = llmEngineName();
  if (!engine) return null;
  const reply = engine === "openai"
    ? await answerWithOpenAI(tools, history, text)
    : await answerWithClaude(tools, history, text);
  return reply ? { reply, engine } : null;
}
