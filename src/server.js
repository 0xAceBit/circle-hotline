import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { WebSocketServer } from "ws";
import { Registry, validateCircle } from "./registry/circles.js";
import { rankTrending, explainRanking, TRENDING_WEIGHTS } from "./registry/trending.js";
import { enrichAll } from "./adapters/torntine.js";
import { createTools, answerDeterministic, answerWithClaude } from "./agent/brain.js";
import { conversationRelayTwiml } from "./voice/twiml.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const registry = new Registry();
const tools = createTools(registry, enrichAll);
const PORT = Number(process.env.PORT ?? 3000);

/* Tiny per-IP rate limit: enough for a public demo, no dependency needed. */
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const windowHits = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  windowHits.push(now);
  hits.set(ip, windowHits);
  return windowHits.length > 120;
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64_000) throw new Error("Body too large");
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

async function answer(history, text) {
  try {
    const claude = await answerWithClaude(tools, history, text);
    if (claude) return { reply: claude, engine: "claude" };
  } catch {
    // Fall through to the deterministic engine: a phone call must never
    // die because a model API hiccuped.
  }
  return { reply: await answerDeterministic(tools, registry, text), engine: "deterministic" };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("referrer-policy", "no-referrer");
  if (rateLimited(req.socket.remoteAddress ?? "unknown")) {
    return sendJson(res, 429, { error: "Too many requests. Slow down a little." });
  }
  try {
    if (url.pathname === "/" && req.method === "GET") {
      const html = await readFile(join(root, "public", "index.html"), "utf8");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        service: "circle-hotline",
        circles: registry.list().length,
        engine: process.env.ANTHROPIC_API_KEY ? "claude+deterministic-fallback" : "deterministic",
        time: new Date().toISOString(),
      });
    }
    if (url.pathname === "/api/circles") {
      return sendJson(res, 200, { circles: await enrichAll(registry.list()) });
    }
    if (url.pathname === "/api/trending") {
      const ranked = rankTrending(await enrichAll(registry.list()));
      return sendJson(res, 200, {
        weights: TRENDING_WEIGHTS,
        explanation: explainRanking(ranked),
        ranking: ranked.map(({ circle, score, signals }) => ({ ...circle, score, signals })),
      });
    }
    if (url.pathname.startsWith("/api/circles/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/circles/".length));
      const circle = registry.get(id) ?? registry.findByName(id);
      if (!circle) return sendJson(res, 404, { error: `No registered circle matches "${id}".` });
      const [enriched] = await enrichAll([circle]);
      return sendJson(res, 200, enriched);
    }
    if (url.pathname === "/api/ask" && req.method === "POST") {
      const { text, history = [] } = await readJson(req);
      if (!text || typeof text !== "string") return sendJson(res, 400, { error: "Send { text: \"...\" }." });
      return sendJson(res, 200, await answer(Array.isArray(history) ? history.slice(-12) : [], text.slice(0, 1000)));
    }
    if (url.pathname === "/api/register" && req.method === "POST") {
      const circle = await readJson(req);
      const errors = validateCircle(circle);
      if (errors.length) return sendJson(res, 400, { errors });
      // Preview-only in this checkpoint: registration is validated and echoed,
      // not persisted, until adapter verification exists. Saying so plainly
      // beats pretending a write happened.
      return sendJson(res, 202, {
        accepted: false,
        validated: true,
        note: "Shape is valid. Persistence opens once adapter verification ships; nothing was stored.",
        circle,
      });
    }
    if (url.pathname === "/twiml" && (req.method === "GET" || req.method === "POST")) {
      const host = process.env.PUBLIC_HOST ?? req.headers.host;
      res.writeHead(200, { "content-type": "text/xml; charset=utf-8" });
      return res.end(conversationRelayTwiml(host));
    }
    return sendJson(res, 404, { error: "Not found." });
  } catch (error) {
    return sendJson(res, 500, { error: String(error.message ?? error) });
  }
});

/**
 * ConversationRelay WebSocket. Twilio sends JSON frames:
 *  { type: "setup", callSid, from, to, ... }
 *  { type: "prompt", voicePrompt: "what the caller said", last: true }
 *  { type: "interrupt", utteranceUntilInterrupt, durationUntilInterruptMs }
 * We reply with { type: "text", token, last: true } and Twilio speaks it.
 * An interrupt simply drops whatever we were about to say next: the new
 * prompt that follows is answered on its own terms.
 */
const wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (socket) => {
  const history = [];
  socket.on("message", async (raw) => {
    let frame;
    try { frame = JSON.parse(raw.toString()); } catch { return; }
    if (frame.type === "prompt" && frame.voicePrompt) {
      const { reply } = await answer(history, frame.voicePrompt);
      history.push({ role: "user", content: frame.voicePrompt }, { role: "assistant", content: reply });
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: "text", token: reply, last: true }));
      }
    }
    // setup / interrupt / dtmf / error frames need no reply.
  });
});

server.listen(PORT, () => {
  console.log(`Circle Hotline listening on http://localhost:${PORT}`);
  console.log(`TwiML webhook: POST /twiml   ConversationRelay socket: ws://localhost:${PORT}/ws`);
});
