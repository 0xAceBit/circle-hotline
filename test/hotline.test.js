import test from "node:test";
import assert from "node:assert/strict";
import { Registry, validateCircle, seedCircles } from "../src/registry/circles.js";
import { rankTrending, explainRanking } from "../src/registry/trending.js";
import { encodeBalanceOf } from "../src/adapters/evm.js";
import { createTools, answerDeterministic, speakCircle } from "../src/agent/brain.js";
import { conversationRelayTwiml } from "../src/voice/twiml.js";

const noEnrich = async (circles) => circles;

test("seed circles all satisfy the circle interface", () => {
  for (const circle of seedCircles) assert.deepEqual(validateCircle(circle), [], circle.id);
});

test("registry rejects duplicates and bad shapes", () => {
  const registry = new Registry();
  assert.throws(() => registry.register(seedCircles[0]), /already registered/);
  assert.ok(validateCircle({ id: "x" }).length > 0);
  assert.ok(validateCircle({ ...seedCircles[0], id: "y", contract: "not-an-address" }).length > 0);
});

test("trending ranks by measured signals and explains itself", () => {
  const ranked = rankTrending(seedCircles);
  assert.equal(ranked.length, seedCircles.length);
  // Live measured entries rank ahead of preview entries, whatever the score.
  const firstPreview = ranked.findIndex((r) => r.circle.status === "preview");
  assert.ok(ranked.slice(firstPreview).every((r) => r.circle.status === "preview"));
  assert.match(explainRanking(ranked), /ranks first/);
  // A circle with no known signals must never outrank one with real activity.
  const starosca = ranked.find((r) => r.circle.id === "starosca-base-sepolia");
  assert.equal(starosca.score, 0);
});

test("balanceOf encoding is exact", () => {
  assert.equal(
    encodeBalanceOf("0xDc54783B854A029F7E3a8e78C48b799D6a4Cd3c8"),
    "0x70a08231000000000000000000000000dc54783b854a029f7e3a8e78c48b799d6a4cd3c8",
  );
});

test("agent answers trending, status, comparison and turn questions", async () => {
  const registry = new Registry();
  const tools = createTools(registry, noEnrich);
  assert.match(await answerDeterministic(tools, registry, "What circles are hot right now?"), /Live measured entries rank ahead of preview entries/);
  assert.match(await answerDeterministic(tools, registry, "Tell me about Torntine"), /Torntine is on BNB Chain/);
  assert.match(await answerDeterministic(tools, registry, "Compare Torntine and Lagos Ajo Circle"), /trending score/);
  const turn = await answerDeterministic(tools, registry, "When is my turn in the Accra Susu Circle? I am position 7");
  assert.match(turn, /rounds away/);
});

test("agent refuses money movement and never asks for secrets", async () => {
  const registry = new Registry();
  const tools = createTools(registry, noEnrich);
  const reply = await answerDeterministic(tools, registry, "Can I send money and give you my seed phrase?");
  assert.match(reply, /read-only/);
  assert.match(reply, /never ask for a seed phrase/);
});

test("unknown numbers are spoken as unknown, not invented", () => {
  const starosca = seedCircles.find((c) => c.id === "starosca-base-sepolia");
  const spoken = speakCircle(starosca); // seed shape, before live enrichment
  assert.match(spoken, /Starosca is on Base Sepolia, and it is live/);
  assert.doesNotMatch(spoken, /\$\d/);
  assert.doesNotMatch(spoken, /null|undefined/);
});

test("TwiML hands the call to ConversationRelay over wss", () => {
  const twiml = conversationRelayTwiml("example.com");
  assert.match(twiml, /<ConversationRelay url="wss:\/\/example\.com\/ws"/);
  assert.match(twiml, /welcomeGreeting=/);
});
