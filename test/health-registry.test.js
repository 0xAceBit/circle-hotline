import test from "node:test";
import assert from "node:assert/strict";
import { summariseHealth, MORPHO_VAULTS } from "../src/adapters/morpho.js";
import { seedCircles } from "../src/registry/circles.js";
import { Registry } from "../src/registry/circles.js";
import { createTools, answerDeterministic } from "../src/agent/brain.js";

const allocation = [
  { supplyAssets: 75_296_983_771_421, market: { collateralAsset: { symbol: "cbBTC" }, state: { borrowApy: 0.0489, supplyApy: 0.0433, utilization: 0.888, liquidityAssets: 124_239_086_851_676, borrowAssets: 982_938_637_282_898 } } },
  { supplyAssets: 7_966_011_289_354, market: { collateralAsset: { symbol: "WETH" }, state: { borrowApy: 0.0486, supplyApy: 0.0432, utilization: 0.892, liquidityAssets: 8_246_522_835_287, borrowAssets: 68_427_115_351_382 } } },
  { supplyAssets: 7_487_652_459_344, market: { collateralAsset: { symbol: "cbETH" }, state: { borrowApy: 0.0489, supplyApy: 0.0432, utilization: 0.887, liquidityAssets: 1_844_605_271_325, borrowAssets: 14_417_610_555_096 } } },
];

test("health summary weights borrower rate and flags concentration", () => {
  const health = summariseHealth(allocation, 90_944_622);
  assert.equal(health.markets, 3);
  assert.ok(Math.abs(health.weightedBorrowApy - 0.0489) < 0.001);
  assert.ok(Math.abs(health.weightedUtilization - 0.888) < 0.01);
  assert.equal(health.topCollateral, "cbBTC");
  assert.ok(health.topCollateralShare > 0.8);
  assert.match(health.flags.join(" "), /concentrated/);
  assert.match(health.verdict, /healthy/);
});

test("second active contract is registered and distinct", () => {
  const gauntlet = seedCircles.find((c) => c.id === "morpho-gauntlet-usdc-prime-base");
  assert.equal(gauntlet.kind, "savings-pool");
  assert.equal(gauntlet.contract, MORPHO_VAULTS["morpho-gauntlet-usdc-prime-base"].vault);
  assert.notEqual(gauntlet.contract, MORPHO_VAULTS["morpho-steakhouse-usdc-base"].vault);
});

test("agent answers borrower, rate and health questions", async () => {
  const registry = new Registry();
  const enrich = async (circles) => circles.map((c) => c.id === "morpho-steakhouse-usdc-base"
    ? { ...c, potUsd: 90_944_622, live: { netApy: 0.0323, performanceFee: 0.25, health: summariseHealth(allocation, 90_944_622) } }
    : c);
  const tools = createTools(registry, enrich);
  const reply = await answerDeterministic(tools, registry, "Is the Steakhouse pool healthy? What do borrowers pay?");
  assert.match(reply, /Borrowers there pay about 4\.89 percent/);
  assert.match(reply, /utilisation is about 89 percent/);
  assert.match(reply, /Health check: healthy/);
  assert.match(reply, /25 percent performance fee/);
});
