import { callWords, blockNumber, rpc } from "./evm.js";
import pkg from "js-sha3";
const { keccak256 } = pkg;

/**
 * Morpho Steakhouse USDC adapter (Base mainnet): the active-pool anchor.
 *
 * Why this pool, verified 14 Dec 2026: the rotating-savings field is real
 * but tiny (Starosca's four pools have zero participants; Poolver's own
 * site reports zero active pools under a contradictory ticker; PoolTogether
 * V5 prize pools shut down in November 2026). A hotline demo needs at least
 * one pool with genuine, current activity that a caller can hear moving.
 * Steakhouse USDC is a Morpho ERC-4626 savings vault on Base curated by
 * Steakhouse Financial: totalAssets() read live at Base block 70,455,015
 * was 90,944,622 USDC, asset() is native Base USDC, and the vault emitted
 * 40 events in the preceding 1,000 blocks. It is a savings pool, not a
 * rotating circle, and the agent says exactly that.
 */
export const MORPHO_STEAKHOUSE_USDC = {
  vault: "0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183",
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bda02913", // native USDC on Base
  assetDecimals: 6,
  shareDecimals: 18,
};

const DEPOSIT_TOPIC = "0x" + keccak256("Deposit(address,address,uint256,uint256)");
const WITHDRAW_TOPIC = "0x" + keccak256("Withdraw(address,address,address,uint256,uint256)");

let cache = { at: 0, value: null };
const CACHE_MS = 30_000;

async function recentActivity(block) {
  // Public Base RPC restricts eth_getLogs; PublicNode serves it. Failure
  // degrades to null activity, never to an invented count.
  const logsUrl = process.env.BASE_LOGS_RPC_URL ?? "https://base-rpc.publicnode.com";
  try {
    const logs = await rpc(logsUrl, "eth_getLogs", [{
      address: MORPHO_STEAKHOUSE_USDC.vault,
      fromBlock: "0x" + Math.max(0, block - 1000).toString(16),
      toBlock: "latest",
    }]);
    if (!Array.isArray(logs)) return null;
    const deposits = logs.filter((l) => l.topics?.[0] === DEPOSIT_TOPIC);
    const withdrawals = logs.filter((l) => l.topics?.[0] === WITHDRAW_TOPIC);
    const actors = new Set(logs.map((l) => l.topics?.[1]).filter(Boolean));
    return {
      windowBlocks: 1000,
      events: logs.length,
      deposits: deposits.length,
      withdrawals: withdrawals.length,
      uniqueActors: actors.size,
      lastEventBlock: logs.length ? parseInt(logs[logs.length - 1].blockNumber, 16) : null,
    };
  } catch {
    return null;
  }
}

async function readNetApy() {
  // Morpho's public API quotes the vault's net APY (borrower interest plus
  // rewards, after the curator performance fee). Failure degrades to null:
  // the agent then says the yield is not read, never guesses a rate.
  try {
    const response = await fetch("https://api.morpho.org/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: `query { vaultByAddress(address: "${MORPHO_STEAKHOUSE_USDC.vault}", chainId: 8453) { state { netApy avgNetApy fee } } }`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const json = await response.json();
    const state = json?.data?.vaultByAddress?.state;
    if (!state || typeof state.netApy !== "number") return null;
    return { netApy: state.netApy, avgNetApy: state.avgNetApy ?? null, performanceFee: state.fee ?? null };
  } catch {
    return null;
  }
}

export async function readMorpho(rpcUrl = process.env.BASE_RPC_URL ?? "https://mainnet.base.org") {
  if (cache.value && Date.now() - cache.at < CACHE_MS) return cache.value;
  const [assetsWords, supplyWords, block] = await Promise.all([
    callWords(rpcUrl, MORPHO_STEAKHOUSE_USDC.vault, "totalAssets()"),
    callWords(rpcUrl, MORPHO_STEAKHOUSE_USDC.vault, "totalSupply()"),
    blockNumber(rpcUrl),
  ]);
  if (!assetsWords || !supplyWords) throw new Error("Morpho vault did not answer totalAssets/totalSupply");
  const totalAssetsUsdc = Number(assetsWords[0]) / 10 ** MORPHO_STEAKHOUSE_USDC.assetDecimals;
  const totalShares = Number(supplyWords[0]) / 10 ** MORPHO_STEAKHOUSE_USDC.shareDecimals;
  const [activity, apy] = await Promise.all([recentActivity(block), readNetApy()]);
  const value = {
    totalAssetsUsdc: Math.round(totalAssetsUsdc * 100) / 100,
    totalShares,
    sharePriceUsdc: totalShares ? totalAssetsUsdc / totalShares : null,
    netApy: apy?.netApy ?? null,
    avgNetApy: apy?.avgNetApy ?? null,
    performanceFee: apy?.performanceFee ?? null,
    activity,
    block,
    readAt: new Date().toISOString(),
  };
  cache = { at: Date.now(), value };
  return value;
}

export async function enrichMorpho(circle) {
  if (circle.id !== "morpho-steakhouse-usdc-base") return circle;
  try {
    const live = await readMorpho();
    return {
      ...circle,
      potUsd: live.totalAssetsUsdc,
      volumeUsd: live.totalAssetsUsdc,
      contributionsThisRound: live.activity?.deposits ?? null,
      joins7d: null, // unique actors in the activity window live in live.activity, not relabelled as weekly joins
      live: {
        kind: "savings-pool",
        sharePriceUsdc: live.sharePriceUsdc,
        netApy: live.netApy,
        avgNetApy: live.avgNetApy,
        performanceFee: live.performanceFee,
        activity: live.activity,
        block: live.block,
        readAt: live.readAt,
        vault: MORPHO_STEAKHOUSE_USDC.vault,
      },
    };
  } catch (error) {
    return { ...circle, live: { kind: "savings-pool", error: String(error.message ?? error), readAt: new Date().toISOString() } };
  }
}
