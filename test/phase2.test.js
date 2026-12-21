import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import WebSocket from "ws";
import { RegistryStore } from "../src/registry/store.js";
import { AccountStore } from "../src/auth/store.js";
import { selector, encodeUint } from "../src/adapters/evm.js";
import { STAROSCA } from "../src/adapters/starosca.js";
import { twilioSignature, isValidTwilioRequest, isE164 } from "../src/voice/twilio.js";
import { CallLog, maskPhone } from "../src/voice/call-log.js";

test("selectors match known function signatures", () => {
  assert.equal(selector("balanceOf(address)"), "0x70a08231");
  assert.equal(selector("factory()"), "0xc45a0155");
  assert.equal(encodeUint(3), "0".repeat(63) + "3");
});

test("Starosca verified addresses are well-formed", () => {
  for (const address of Object.values(STAROSCA).filter((v) => typeof v === "string")) {
    assert.match(address, /^0x[0-9a-fA-F]{40}$/);
  }
});

test("registry registrations persist across reloads", async () => {
  const dir = await mkdtemp(join(tmpdir(), "circle-hotline-"));
  const file = join(dir, "registry.json");
  const circle = {
    id: "test-circle", name: "Test Circle", protocol: "Test", chain: "Base Sepolia",
    chainId: 84532, contract: null, status: "preview", members: null, potUsd: null,
  };
  const first = new RegistryStore(file);
  await first.load();
  await first.register(circle);
  const second = new RegistryStore(file);
  const registry = await second.load();
  assert.equal(registry.get("test-circle")?.name, "Test Circle");
  await assert.rejects(() => second.register(circle), /already registered/);
});

test("Twilio signature validation accepts real and rejects forged", () => {
  const token = "test-auth-token";
  const url = "https://example.com/twiml";
  const params = { CallSid: "CA123", From: "+2348012345678" };
  const signature = twilioSignature(token, url, params);
  assert.ok(isValidTwilioRequest(token, url, params, signature));
  assert.ok(!isValidTwilioRequest(token, url, { ...params, From: "+10000000000" }, signature));
  assert.ok(!isValidTwilioRequest(token, url, params, "forged"));
});

test("E.164 validation and phone masking", () => {
  assert.ok(isE164("+2348012345678"));
  assert.ok(!isE164("08012345678"));
  assert.ok(!isE164("+0123"));
  assert.equal(maskPhone("+2348012345678"), "+234***78");
});

test("call log records turns and interruptions with masked numbers", () => {
  const log = new CallLog();
  const call = log.start({ callSid: "CA1", from: "+2348012345678", to: "+15551234567" });
  log.turn(call, "What is hot?", "Here is what is moving.", "deterministic");
  log.interrupt(call);
  log.end(call);
  const [entry] = log.list();
  assert.equal(entry.from, "+234***78");
  assert.equal(entry.turns.length, 1);
  assert.equal(entry.interruptions, 1);
  assert.ok(entry.endedAt);
});

test("server boots, answers health, registry, ask and the voice socket", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "circle-hotline-"));
  const port = 3217;
  const seedAccounts = new AccountStore(join(dir, "accounts.json"), null);
  const pending = await seedAccounts.createMagicToken({ email: "member@example.com" });
  const consumedToken = (await seedAccounts.consumeMagicToken(pending.token)).token;
  const child = spawn("node", ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: { ...process.env, PORT: String(port), REGISTRY_FILE: join(dir, "registry.json"), ACCOUNTS_FILE: join(dir, "accounts.json"), DATABASE_URL: "", TWILIO_PHONE_NUMBER: "+19153370018" },
    stdio: "ignore",
  });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}`;
  let health = null;
  for (let i = 0; i < 50 && !health; i++) {
    try { health = await fetch(`${base}/api/health`).then((r) => r.json()); }
    catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  assert.equal(health?.ok, true);
  const ready = await fetch(`${base}/api/ready`).then((r) => r.json());
  assert.equal(ready.ready, true);
  assert.ok(ready.missingForLiveCall.length > 0);
  const ask = await fetch(`${base}/api/ask`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "hello" }),
  }).then((r) => r.json());
  assert.match(ask.reply, /Circle Hotline/);
  // Browsing is public, but registering is a moment of value: account first.
  const anonMe = await fetch(`${base}/api/auth/me`).then((r) => r.json());
  assert.equal(anonMe.user, null);
  assert.ok(!JSON.stringify(anonMe).includes("9153370018"), "number must not leak to anonymous visitors");
  const anonRegister = await fetch(`${base}/api/register`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "anon-circle", name: "Anon", protocol: "Test", chain: "Base", chainId: 8453, contract: null, status: "preview", members: null, potUsd: null }),
  });
  assert.equal(anonRegister.status, 401);
  // Magic link request must not sign anyone in. Without a mailer it
  // honestly refuses instead of pretending.
  const magic = await fetch(`${base}/api/auth/magic`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "member@example.com" }),
  });
  assert.equal(magic.status, 503);
  const stillAnon = await fetch(`${base}/api/auth/me`).then((r) => r.json());
  assert.equal(stillAnon.user, null);
  const cookie = `ch_session=${consumedToken}`;
  const member = await fetch(`${base}/api/auth/me`, { headers: { cookie } }).then((r) => r.json());
  assert.equal(member.hotlineNumber, "+19153370018"); // member benefit
  const register = await fetch(`${base}/api/register`, {
    method: "POST", headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({
      id: "integration-circle", name: "Integration Circle", protocol: "Test",
      chain: "Base Sepolia", chainId: 84532, contract: null, status: "live",
      members: null, potUsd: null,
    }),
  }).then((r) => r.json());
  assert.equal(register.accepted, true);
  assert.ok(!("ownerId" in register.circle), "owner id stays private");
  assert.equal(register.circle.status, "adapter-pending"); // unverifiable live claim downgraded

  const reply = await new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const timer = setTimeout(() => reject(new Error("voice socket timed out")), 15000);
    socket.on("open", () => {
      socket.send(JSON.stringify({ type: "setup", callSid: "CA-test", from: "+2348012345678", to: "+15551234567" }));
      socket.send(JSON.stringify({ type: "prompt", voicePrompt: "What circles are hot right now?", last: true }));
    });
    socket.on("message", (raw) => {
      clearTimeout(timer);
      socket.close();
      resolve(JSON.parse(raw.toString()));
    });
    socket.on("error", reject);
  });
  assert.equal(reply.type, "text");
  assert.match(reply.token, /moving|preview/);
  const calls = await fetch(`${base}/api/calls`).then((r) => r.json());
  assert.equal(calls.calls[0].from, "+234***78");
});
