import test from "node:test";
import assert from "node:assert/strict";
import { Registry, seedCircles } from "../src/registry/circles.js";
import { MORPHO_STEAKHOUSE_USDC } from "../src/adapters/morpho.js";
import { createTools, answerDeterministic, speakCircle } from "../src/agent/brain.js";

test("active pool anchor is registered as a live savings pool", () => {
  const pool = seedCircles.find((c) => c.id === "morpho-steakhouse-usdc-base");
  assert.equal(pool.kind, "savings-pool");
  assert.equal(pool.status, "live");
  assert.equal(pool.contract, MORPHO_STEAKHOUSE_USDC.vault);
  assert.match(MORPHO_STEAKHOUSE_USDC.vault, /^0x[0-9a-fA-F]{40}$/);
});

test("agent speaks the active pool with real activity, honestly labelled", async () => {
  const registry = new Registry();
  const enrich = async (circles) => circles.map((c) => c.kind === "savings-pool"
    ? { ...c, potUsd: 90_944_622.18, live: { sharePriceUsdc: 1.1109, netApy: 0.0323, activity: { windowBlocks: 1000, events: 40, deposits: 18, withdrawals: 9 } } }
    : c);
  const tools = createTools(registry, enrich);
  const reply = await answerDeterministic(tools, registry, "I need an active pool with real activity");
  assert.match(reply, /Steakhouse USDC Pool/);
  assert.match(reply, /\$90,944,622\.18/);
  assert.match(reply, /18 deposits/);
  assert.match(reply, /not a rotating circle/);
  assert.match(reply, /3\.23 percent net APY/);
  assert.match(reply, /roughly 32 USDC/);
  const direct = speakCircle(await tools.getCircleStatus({ name: "Morpho" }));
  assert.match(direct, /real money moving/);
});
