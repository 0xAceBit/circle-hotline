import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { WebSocketServer } from "ws";
import { validateCircle } from "./registry/circles.js";
import { RegistryStore } from "./registry/store.js";
import { rankTrending, explainRanking, TRENDING_WEIGHTS } from "./registry/trending.js";
import { enrichAll } from "./adapters/index.js";
import { verifyContract } from "./adapters/generic.js";
import { probeErc4626 } from "./adapters/erc4626.js";
import { createTools, answerDeterministic, answerWithLlm, llmEngineName } from "./agent/brain.js";
import { conversationRelayTwiml } from "./voice/twiml.js";
import { isValidTwilioRequest, placeJudgeCall } from "./voice/twilio.js";
import { CallLog } from "./voice/call-log.js";
import { fetchBlockchainJobs } from "./jobs.js";
import { AccountStore } from "./auth/store.js";
import { sendMagicLink, mailerConfigured } from "./auth/mailer.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const store = new RegistryStore();
const registry = await store.load();
const tools = createTools(registry, enrichAll);
const callLog = new CallLog();
const accounts = new AccountStore();
const PORT = Number(process.env.PORT ?? 3000);

/* Tiny per-IP rate limit: enough for a public demo, no dependency needed. */
const hits = new Map();
function rateLimited(ip, limit = 120) {
  const now = Date.now();
  const windowHits = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  windowHits.push(now);
  hits.set(ip, windowHits);
  return windowHits.length > limit;
}

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64_000) throw new Error("Body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readJson(req) {
  const text = await readBody(req);
  return text ? JSON.parse(text) : {};
}

async function answer(history, text) {
  try {
    const llm = await answerWithLlm(tools, history, text);
    if (llm) return llm;
  } catch {
    // Fall through to the deterministic engine: a phone call must never
    // die because a model API hiccuped.
  }
  return { reply: await answerDeterministic(tools, registry, text), engine: "deterministic" };
}

function configStatus() {
  return {
    llmEngine: llmEngineName(),
    twilioCredentials: Boolean(
      process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER,
    ),
    twilioSignatureValidation: process.env.VALIDATE_TWILIO_SIGNATURE === "true",
    judgeTrigger: Boolean(process.env.JUDGE_TRIGGER_TOKEN),
    memberEmailSignIn: mailerConfigured(),
    publicHost: process.env.PUBLIC_HOST ?? null,
  };
}


/* Member sessions: cookie carries the raw token, the store keeps only its
   hash. The dial-in number is a member benefit, so it is only ever sent
   in an authenticated response, never in public pages or APIs. */
const SESSION_COOKIE = "ch_session";
function sessionToken(req) {
  const cookie = req.headers.cookie ?? "";
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}
function setSessionCookie(res, token) {
  const secure = process.env.PUBLIC_HOST ? "; Secure" : "";
  res.setHeader("set-cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${secure}`);
}
function clearSessionCookie(res) {
  res.setHeader("set-cookie", `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}
async function currentUser(req) {
  return accounts.userForToken(sessionToken(req));
}
function publicCircle(circle) {
  const { ownerId, ...rest } = circle;
  return rest;
}
async function memberPayload(user) {
  const state = await accounts.memberState(user.id);
  return {
    user,
    ...state,
    hotlineNumber: process.env.TWILIO_PHONE_NUMBER ?? null,
  };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("referrer-policy", "no-referrer");
  res.setHeader("x-frame-options", "DENY");
  if (rateLimited(req.socket.remoteAddress ?? "unknown")) {
    return sendJson(res, 429, { error: "Too many requests. Slow down a little." });
  }
  try {
    const STATIC = {
      "/": ["index.html", "text/html; charset=utf-8"],
      "/app": ["app.html", "text/html; charset=utf-8"],
      "/trending": ["trending.html", "text/html; charset=utf-8"],
      "/registry": ["registry.html", "text/html; charset=utf-8"],
      "/jobs": ["jobs.html", "text/html; charset=utf-8"],
      "/how": ["how.html", "text/html; charset=utf-8"],
      "/register": ["register.html", "text/html; charset=utf-8"],
      "/styles.css": ["styles.css", "text/css; charset=utf-8"],
      "/app.js": ["app.js", "text/javascript; charset=utf-8"],
      "/terms": ["terms.html", "text/html; charset=utf-8"],
      "/privacy": ["privacy.html", "text/html; charset=utf-8"],
      "/favicon.png": ["favicon.png", "image/png"],
      "/apple-touch-icon.png": ["apple-touch-icon.png", "image/png"],
      "/logo.png": ["logo.png", "image/png"],
      "/og.png": ["og.png", "image/png"],
      "/demo.mp4": ["demo.mp4", "video/mp4"],
      "/demo-human.mp4": ["demo-human.mp4", "video/mp4"],
      "/demo-poster.jpg": ["demo-poster.jpg", "image/jpeg"],
    };
    if (req.method === "GET" && url.pathname.endsWith(".html")) {
      const clean = url.pathname === "/index.html" ? "/" : url.pathname.slice(0, -5);
      res.writeHead(301, { location: clean });
      return res.end();
    }
    if (STATIC[url.pathname] && req.method === "GET") {
      const [file, type] = STATIC[url.pathname];
      const body = await readFile(join(root, "public", file));
      res.writeHead(200, { "content-type": type });
      return res.end(body);
    }
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        service: "circle-hotline",
        circles: registry.list().length,
        engine: llmEngineName() ? `${llmEngineName()}+deterministic-fallback` : "deterministic",
        time: new Date().toISOString(),
      });
    }
    if (url.pathname === "/api/ready") {
      const config = configStatus();
      return sendJson(res, 200, {
        ready: true,
        registryStorage: process.env.DATABASE_URL ? "postgres (durable)" : "file (ephemeral on free hosts, set DATABASE_URL for durable)",
        circles: registry.list().map((c) => ({ id: c.id, status: c.status, chain: c.chain })),
        config,
        missingForLiveCall: [
          ...(config.twilioCredentials ? [] : ["Twilio account SID, auth token and phone number"]),
          ...(config.publicHost ? [] : ["PUBLIC_HOST set to the deployed hostname"]),
          ...(config.llmEngine ? [] : ["OPENAI_API_KEY or ANTHROPIC_API_KEY (optional, deterministic engine answers without one)"]),
        ],
      });
    }
    if (url.pathname === "/api/circles") {
      return sendJson(res, 200, { circles: (await enrichAll(registry.list())).map(publicCircle) });
    }
    if (url.pathname === "/api/jobs") {
      try {
        return sendJson(res, 200, await fetchBlockchainJobs({ limit: 120 }));
      } catch (error) {
        return sendJson(res, 502, { error: `Jobs feed unreachable: ${error.message}`, jobs: [] });
      }
    }
    if (url.pathname === "/api/trending") {
      const ranked = rankTrending(await enrichAll(registry.list()));
      return sendJson(res, 200, {
        weights: TRENDING_WEIGHTS,
        explanation: explainRanking(ranked),
        ranking: ranked.map(({ circle, score, signals }) => ({ ...publicCircle(circle), score, signals })),
      });
    }
    if (url.pathname.startsWith("/api/circles/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/circles/".length));
      const circle = registry.get(id) ?? registry.findByName(id);
      if (!circle) return sendJson(res, 404, { error: `No registered circle matches "${id}".` });
      const [enriched] = await enrichAll([circle]);
      return sendJson(res, 200, publicCircle(enriched));
    }

    if (url.pathname === "/api/auth/magic" && req.method === "POST") {
      // Magic link only. Requesting one never signs anyone in and never
      // creates an account: that happens when the emailed link is opened.
      if (rateLimited(`auth:${req.socket.remoteAddress}`, 5)) {
        return sendJson(res, 429, { error: "Too many sign-in links requested. Wait a minute, then check your inbox." });
      }
      const { email, name } = await readJson(req);
      const pending = await accounts.createMagicToken({ email, name });
      if (pending.errors) return sendJson(res, 400, { errors: pending.errors });
      const host = process.env.PUBLIC_HOST ?? req.headers.host;
      const scheme = process.env.PUBLIC_HOST ? "https" : "http";
      const link = `${scheme}://${host}/auth/verify?token=${encodeURIComponent(pending.token)}`;
      try {
        await sendMagicLink(pending.email, link);
      } catch (error) {
        return sendJson(res, 503, { error: error.code === "MAILER_NOT_CONFIGURED"
          ? "Email sign-in is being connected right now. Try again shortly."
          : "We could not send that email. Check the address and try again." });
      }
      return sendJson(res, 200, {
        sent: true,
        message: `Check ${pending.email} for your sign-in link. It works once and expires in 15 minutes.`,
      });
    }
    if (url.pathname === "/auth/verify" && req.method === "GET") {
      const result = await accounts.consumeMagicToken(url.searchParams.get("token"));
      if (!result) {
        res.writeHead(302, { location: "/app?signin=expired" });
        return res.end();
      }
      setSessionCookie(res, result.token);
      res.writeHead(302, { location: "/app?welcome=member" });
      return res.end();
    }
    if (url.pathname === "/api/auth/logout" && req.method === "POST") {
      await accounts.signOut(sessionToken(req));
      clearSessionCookie(res);
      return sendJson(res, 200, { ok: true });
    }
    if (url.pathname === "/api/auth/me") {
      const user = await currentUser(req);
      if (!user) return sendJson(res, 200, { user: null });
      return sendJson(res, 200, await memberPayload(user));
    }
    if (url.pathname === "/api/me/saved" && req.method === "POST") {
      const user = await currentUser(req);
      if (!user) return sendJson(res, 401, { error: "Sign in to save circles.", benefit: "save" });
      const { circleId } = await readJson(req);
      if (!circleId || !registry.get(circleId)) return sendJson(res, 404, { error: "No such circle." });
      const result = await accounts.toggleSaved(user.id, circleId);
      return sendJson(res, 200, { ...result, ...(await memberPayload(user)) });
    }
    if (url.pathname === "/api/me/alerts" && req.method === "POST") {
      const user = await currentUser(req);
      if (!user) return sendJson(res, 401, { error: "Sign in to set alerts.", benefit: "alert" });
      const { circleId, kind = "round-activity" } = await readJson(req);
      if (!circleId || !registry.get(circleId)) return sendJson(res, 404, { error: "No such circle." });
      const kinds = ["round-activity", "rate-change", "health-change"];
      if (!kinds.includes(kind)) return sendJson(res, 400, { error: `Alert kind must be one of: ${kinds.join(", ")}.` });
      await accounts.addAlert(user.id, circleId, kind);
      return sendJson(res, 201, await memberPayload(user));
    }
    if (url.pathname.startsWith("/api/me/alerts/") && req.method === "DELETE") {
      const user = await currentUser(req);
      if (!user) return sendJson(res, 401, { error: "Sign in to manage alerts.", benefit: "alert" });
      await accounts.removeAlert(user.id, decodeURIComponent(url.pathname.slice("/api/me/alerts/".length)));
      return sendJson(res, 200, await memberPayload(user));
    }
    if (url.pathname === "/api/ask" && req.method === "POST") {
      const { text, history = [] } = await readJson(req);
      if (!text || typeof text !== "string") return sendJson(res, 400, { error: "Send { text: \"...\" }." });
      return sendJson(res, 200, await answer(Array.isArray(history) ? history.slice(-12) : [], text.slice(0, 1000)));
    }
    if (url.pathname === "/api/register" && req.method === "POST") {
      if (rateLimited(`register:${req.socket.remoteAddress}`, 5)) {
        return sendJson(res, 429, { error: "Too many registrations. Wait a minute." });
      }
      const user = await currentUser(req);
      if (!user) {
        return sendJson(res, 401, {
          error: "Create your free account to register your pool or circle. It stays yours to manage, and members get the dial-in number.",
          benefit: "register",
        });
      }
      const circle = await readJson(req);
      const errors = validateCircle(circle);
      if (errors.length) return sendJson(res, 400, { errors });
      if (registry.get(circle.id)) return sendJson(res, 409, { error: `Circle ${circle.id} is already registered.` });
      if (circle.contract && registry.list().some((c) =>
        c.chainId === circle.chainId && c.contract?.toLowerCase() === circle.contract.toLowerCase())) {
        return sendJson(res, 409, { error: "That contract is already registered on this chain." });
      }
      // Adapter verification step one: prove the contract exists on chain.
      // A circle claiming "live" that cannot prove it is stored as
      // adapter-pending instead, and the response says so.
      const verification = circle.contract
        ? await verifyContract(circle.chainId, circle.contract)
        : { verified: false, reason: "No contract address supplied." };
      // Verification tiers, the open-door proposition:
      //  - savings pool answering ERC-4626: live immediately through the
      //    generic adapter, no bespoke code needed.
      //  - circle with a verified contract: adapter-pending until its
      //    protocol adapter is written and verified.
      //  - unverifiable: stored as adapter-pending, never spoken as live.
      const kind = circle.kind ?? "circle";
      const probe = kind === "savings-pool" && verification.verified
        ? await probeErc4626(circle.chainId, circle.contract)
        : null;
      const tier = probe?.isErc4626
        ? "live-generic-erc4626"
        : verification.verified
          ? "verified-contract-adapter-pending"
          : "unverified";
      const stored = {
        ...circle,
        ownerId: user.id,
        kind,
        status: tier === "live-generic-erc4626" ? "live" : circle.status === "preview" ? "preview" : "adapter-pending",
        verification: { ...verification, tier, erc4626: probe },
      };
      await store.register(stored);
      return sendJson(res, 201, {
        accepted: true,
        persisted: true,
        verification: stored.verification,
        note: tier === "live-generic-erc4626"
          ? "Live now. Your pool answers ERC-4626, so the hotline reads its size live through the generic adapter."
          : tier === "verified-contract-adapter-pending"
            ? "Contract verified on chain and stored as adapter-pending. It joins the registry now; live reads start when its protocol adapter is verified."
            : "Stored as adapter-pending because the contract could not be verified on chain.",
        circle: publicCircle(stored),
      });
    }
    if (url.pathname === "/api/calls") {
      return sendJson(res, 200, { calls: callLog.list() });
    }
    if (url.pathname === "/api/call-me" && req.method === "POST") {
      // Judge trigger, token-gated and tightly rate-limited: outbound calls
      // cost money, so this endpoint must never be an open dialer.
      if (!process.env.JUDGE_TRIGGER_TOKEN) {
        return sendJson(res, 503, { error: "Judge trigger is not enabled on this host." });
      }
      const supplied = Buffer.from(String(req.headers["x-judge-token"] ?? ""));
      const expected = Buffer.from(process.env.JUDGE_TRIGGER_TOKEN);
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        return sendJson(res, 401, { error: "Missing or wrong judge token." });
      }
      if (rateLimited(`call-me:${req.socket.remoteAddress}`, 3)) {
        return sendJson(res, 429, { error: "Too many call requests. Wait a minute." });
      }
      const { to } = await readJson(req);
      const host = process.env.PUBLIC_HOST ?? req.headers.host;
      const result = await placeJudgeCall({ to, twimlUrl: `https://${host}/twiml` });
      return sendJson(res, result.ok ? 200 : 400, result);
    }
    if (url.pathname === "/twiml" && (req.method === "GET" || req.method === "POST")) {
      const host = process.env.PUBLIC_HOST ?? req.headers.host;
      if (req.method === "POST" && process.env.VALIDATE_TWILIO_SIGNATURE === "true") {
        const params = Object.fromEntries(new URLSearchParams(await readBody(req)));
        const fullUrl = `https://${host}/twiml`;
        if (!isValidTwilioRequest(process.env.TWILIO_AUTH_TOKEN, fullUrl, params, req.headers["x-twilio-signature"])) {
          return sendJson(res, 403, { error: "Invalid Twilio signature." });
        }
      }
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
  let call = null;
  socket.on("message", async (raw) => {
    let frame;
    try { frame = JSON.parse(raw.toString()); } catch { return; }
    if (frame.type === "setup") {
      call = callLog.start({ callSid: frame.callSid, from: frame.from, to: frame.to });
    } else if (frame.type === "interrupt") {
      callLog.interrupt(call);
    } else if (frame.type === "prompt" && frame.voicePrompt) {
      if (!call) call = callLog.start({});
      const { reply, engine } = await answer(history, frame.voicePrompt);
      history.push({ role: "user", content: frame.voicePrompt }, { role: "assistant", content: reply });
      callLog.turn(call, frame.voicePrompt, reply, engine);
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify({ type: "text", token: reply, last: true }));
      }
    }
  });
  socket.on("close", () => callLog.end(call));
});

server.listen(PORT, () => {
  console.log(`Circle Hotline listening on http://localhost:${PORT}`);
  console.log(`TwiML webhook: POST /twiml   ConversationRelay socket: ws://localhost:${PORT}/ws`);
  console.log(`Registry: ${registry.list().length} circles (${store.persisted.length} persisted)`);
});
