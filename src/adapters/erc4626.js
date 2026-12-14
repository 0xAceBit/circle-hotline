import { callWords, callAddress, blockNumber } from "./evm.js";
import { CHAIN_RPCS } from "./generic.js";

/**
 * Generic ERC-4626 savings-pool adapter: the open door.
 *
 * Any user can register a savings pool contract; if it answers the
 * ERC-4626 surface (totalAssets, totalSupply, asset, decimals) on a chain
 * we can read, the hotline speaks its size and share price live, with no
 * bespoke adapter code. Yield, borrowers and health need protocol-specific
 * reads (see the Morpho adapter), so generic pools are labelled with what
 * is actually known and nothing more.
 */
export async function probeErc4626(chainId, address) {
  const rpcUrl = CHAIN_RPCS[chainId]?.();
  if (!rpcUrl || !address) return { isErc4626: false, reason: "No readable RPC for that chain, or no contract." };
  try {
    const [assets, supply, asset, decimals] = await Promise.all([
      callWords(rpcUrl, address, "totalAssets()"),
      callWords(rpcUrl, address, "totalSupply()"),
      callAddress(rpcUrl, address, "asset()"),
      callWords(rpcUrl, address, "decimals()"),
    ]);
    if (!assets || !supply || !asset) {
      return { isErc4626: false, reason: "Contract did not answer totalAssets/totalSupply/asset." };
    }
    return {
      isErc4626: true,
      totalAssetsRaw: assets[0].toString(),
      asset,
      shareDecimals: decimals ? Number(decimals[0]) : 18,
    };
  } catch (error) {
    return { isErc4626: false, reason: String(error.message ?? error) };
  }
}

const KNOWN_USD_ASSETS = {
  "8453:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": { symbol: "USDC", decimals: 6 },
  "84532:0x036cbd53842c5426634e7929541ec2318f3dcf7e": { symbol: "USDC", decimals: 6 },
  "56:0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d": { symbol: "USDC", decimals: 18 },
  "56:0x55d398326f99059ff775485246999027b3197955": { symbol: "USDT", decimals: 18 },
};

export async function enrichGenericPool(circle) {
  if (circle.kind !== "savings-pool" || !circle.contract) return circle;
  const rpcUrl = CHAIN_RPCS[circle.chainId]?.();
  if (!rpcUrl) return circle;
  try {
    const [assets, supply, decimals, asset, block] = await Promise.all([
      callWords(rpcUrl, circle.contract, "totalAssets()"),
      callWords(rpcUrl, circle.contract, "totalSupply()"),
      callWords(rpcUrl, circle.contract, "decimals()"),
      callAddress(rpcUrl, circle.contract, "asset()"),
      blockNumber(rpcUrl),
    ]);
    if (!assets || !supply) throw new Error("Pool did not answer totalAssets/totalSupply");
    // Dollar size is spoken only when the asset is a known USD stablecoin
    // on that chain. Anything else stays in raw asset units, unguessed.
    const known = asset ? KNOWN_USD_ASSETS[`${circle.chainId}:${asset.toLowerCase()}`] : null;
    const potUsd = known ? Number(assets[0]) / 10 ** known.decimals : circle.potUsd;
    const shareDecimals = decimals ? Number(decimals[0]) : 18;
    const totalShares = Number(supply[0]) / 10 ** shareDecimals;
    return {
      ...circle,
      potUsd,
      volumeUsd: known ? potUsd : circle.volumeUsd,
      live: {
        kind: "savings-pool",
        generic: true,
        totalAssetsRaw: assets[0].toString(),
        totalShares,
        block,
        readAt: new Date().toISOString(),
        vault: circle.contract,
      },
    };
  } catch (error) {
    return { ...circle, live: { kind: "savings-pool", generic: true, error: String(error.message ?? error), readAt: new Date().toISOString() } };
  }
}
