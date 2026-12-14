import test from "node:test";
import assert from "node:assert/strict";
import { Registry } from "../src/registry/circles.js";
import { createTools, answerDeterministic } from "../src/agent/brain.js";

const enrich = async (circles) => circles.map((c) => {
  if (c.id === "morpho-steakhouse-usdc-base") return { ...c, potUsd: 90_944_492, live: { netApy: 0.0323, performanceFee: 0.25 } };
  if (c.id === "morpho-gauntlet-usdc-prime-base") return { ...c, potUsd: 297_928_891, live: { netApy: 0.0433, performanceFee: 0 } };
  return c;
});

test("earnings question picks the best rate and does the maths", async () => {
  const registry = new Registry();
  const tools = createTools(registry, enrich);
  const reply = await answerDeterministic(tools, registry, "What would 5000 USDC earn in the best pool?");
  assert.match(reply, /Gauntlet USDC Prime Pool currently pays about 4\.33 percent/);
  assert.match(reply, /\$216\.5/);
  assert.match(reply, /Steakhouse USDC Pool pays about 3\.23 percent/);
  assert.match(reply, /not guaranteed/);
});

test("earnings question honours a named pool", async () => {
  const registry = new Registry();
  const tools = createTools(registry, enrich);
  const reply = await answerDeterministic(tools, registry, "What would 1000 earn in Steakhouse?");
  assert.match(reply, /Steakhouse USDC Pool currently pays about 3\.23 percent/);
  assert.match(reply, /\$32\.3/);
});

test("add-pool question explains both doors", async () => {
  const registry = new Registry();
  const tools = createTools(registry, enrich);
  const reply = await answerDeterministic(tools, registry, "How do I add my pool or circle contract?");
  assert.match(reply, /ERC-4626/);
  assert.match(reply, /live immediately/);
  assert.match(reply, /adapter-pending/);
});
