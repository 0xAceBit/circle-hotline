import { callUint, callWords, callRaw, selector, encodeUint, tokenBalance, blockNumber } from "./evm.js";

/**
 * Starosca adapter (Base Sepolia testnet), the second live adapter.
 *
 * Verification trail, 14 Dec 2026:
 *  - Chainlink hackathon project page: collateralized ROSCA, StaroscaFactory
 *    EIP-1167 clones, StaroscaPool lifecycle, Chainlink VRF v2.5 monthly
 *    drawing, "fully deployed on Base Sepolia", frontend starosca.vercel.app.
 *  - The official frontend lists pool addresses; two were read on chain and
 *    are exactly 45-byte EIP-1167 minimal proxies, as the factory design says.
 *  - From a pool clone: factory() and usdc() resolve on chain; from the
 *    factory: getPoolCount(), allPools(uint256), poolImplementation().
 *  - Pool config() decodes to [targetParticipants, monthlyContribution,
 *    collateral, ...] and matches the frontend figures exactly
 *    (11 participants, 100 USDC monthly, 1,100 USDC collateral on pool 3).
 * Everything below is read live through those verified entry points.
 * Amounts are Base Sepolia testnet USDC and are labelled as such.
 */
export const STAROSCA = {
  factory: "0x6d59ce9dfc9db97c8b4ebcf53807b606bb4ed370",
  poolImplementation: "0x09e1a93be4979d1056f636bd4d8892082f998fec",
  yieldManager: "0x994a2065b6c86a9b35366c888c279118b71dc883",
  usdc: "0x036CbD53842c5426634e7929541eC2318f3DCf7e",
  usdcDecimals: 6,
};

let cache = { at: 0, value: null };
const CACHE_MS = 30_000;

export async function readStarosca(rpcUrl = process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org") {
  if (cache.value && Date.now() - cache.at < CACHE_MS) return cache.value;
  const [poolCount, block] = await Promise.all([
    callUint(rpcUrl, STAROSCA.factory, "getPoolCount()"),
    blockNumber(rpcUrl),
  ]);
  if (poolCount === null) throw new Error("Starosca factory did not answer getPoolCount()");
  const addresses = [];
  for (let i = 0; i < Math.min(poolCount, 25); i++) {
    const raw = await callRaw(rpcUrl, STAROSCA.factory, selector("allPools(uint256)") + encodeUint(i));
    if (raw && raw.length >= 42) addresses.push("0x" + raw.slice(-40));
  }
  const details = await Promise.all(addresses.map(async (address) => {
    const [config, participants, currentMonth, status, usdcBalance] = await Promise.all([
      callWords(rpcUrl, address, "config()"),
      callUint(rpcUrl, address, "participantCount()"),
      callUint(rpcUrl, address, "currentMonth()"),
      callUint(rpcUrl, address, "status()"),
      tokenBalance(rpcUrl, STAROSCA.usdc, address, STAROSCA.usdcDecimals).catch(() => null),
    ]);
    return {
      address,
      targetParticipants: config ? Number(config[0]) : null,
      monthlyContributionUsdc: config ? Number(config[1]) / 10 ** STAROSCA.usdcDecimals : null,
      collateralUsdc: config ? Number(config[2]) / 10 ** STAROSCA.usdcDecimals : null,
      participants,
      currentMonth,
      status,
      usdcBalance,
    };
  }));
  const value = {
    poolCount,
    pools: details,
    totalParticipants: details.reduce((sum, p) => sum + (p.participants ?? 0), 0),
    totalPotUsdc: Math.round(details.reduce((sum, p) => sum + (p.usdcBalance ?? 0), 0) * 100) / 100,
    block,
    readAt: new Date().toISOString(),
  };
  cache = { at: Date.now(), value };
  return value;
}

export async function enrichStarosca(circle) {
  if (circle.id !== "starosca-base-sepolia") return circle;
  try {
    const live = await readStarosca();
    const first = live.pools[0];
    return {
      ...circle,
      members: live.totalParticipants,
      potUsd: live.totalPotUsdc,
      contribution: first?.monthlyContributionUsdc
        ? { amount: first.monthlyContributionUsdc, token: "testnet USDC" }
        : circle.contribution,
      live: {
        testnet: true,
        poolCount: live.poolCount,
        pools: live.pools,
        block: live.block,
        readAt: live.readAt,
        factory: STAROSCA.factory,
      },
    };
  } catch (error) {
    return { ...circle, live: { testnet: true, error: String(error.message ?? error), readAt: new Date().toISOString() } };
  }
}
