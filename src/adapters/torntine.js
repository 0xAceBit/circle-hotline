import { tokenBalance, contractExists, blockNumber } from "./evm.js";

/**
 * Torntine adapter (BNB Chain mainnet), the first live adapter.
 * Reads the Stack vault's stablecoin balances and confirms the circle
 * factory contract is deployed. Everything returned here is a live chain
 * read with a timestamp and block number, so the agent can cite its source.
 */
export const TORNTINE = {
  circleFactory: "0x36A9BcF687899a82BAe5DE66F0F9e985349fE637",
  stackVault: "0xDc54783B854A029F7E3a8e78C48b799D6a4Cd3c8",
  genesisI: "0x6b3d66bF55d2A8A6D4DF12342eeAA9102e01cD14",
  genesisII: "0xa231054Eac13BdB132924a3EdaC948a5297a0702",
  tokens: {
    USDC: { address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 },
    USDT: { address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 },
  },
};

let cache = { at: 0, value: null };
const CACHE_MS = 30_000;

export async function readTorntine(rpcUrl = process.env.BSC_RPC_URL ?? "https://bsc-dataseed.binance.org") {
  if (cache.value && Date.now() - cache.at < CACHE_MS) return cache.value;
  const [usdc, usdt, factoryLive, block] = await Promise.all([
    tokenBalance(rpcUrl, TORNTINE.tokens.USDC.address, TORNTINE.stackVault, 18),
    tokenBalance(rpcUrl, TORNTINE.tokens.USDT.address, TORNTINE.stackVault, 18),
    contractExists(rpcUrl, TORNTINE.circleFactory),
    blockNumber(rpcUrl),
  ]);
  const value = {
    potUsd: Math.round((usdc + usdt) * 100) / 100,
    balances: { USDC: usdc, USDT: usdt },
    factoryLive,
    block,
    readAt: new Date().toISOString(),
  };
  cache = { at: Date.now(), value };
  return value;
}

/** Merge a live Torntine read into its registry circle. Never mutates seed data. */
export async function enrichCircle(circle) {
  if (circle.id !== "torntine-bsc") return circle;
  try {
    const live = await readTorntine();
    return {
      ...circle,
      potUsd: live.potUsd,
      live: {
        balances: live.balances,
        factoryLive: live.factoryLive,
        block: live.block,
        readAt: live.readAt,
        vault: TORNTINE.stackVault,
      },
    };
  } catch (error) {
    // Honest degradation: the circle stays listed, the pot stays unknown,
    // and the agent says the live read failed instead of inventing a number.
    return { ...circle, live: { error: String(error.message ?? error), readAt: new Date().toISOString() } };
  }
}

export async function enrichAll(circles) {
  return Promise.all(circles.map(enrichCircle));
}
