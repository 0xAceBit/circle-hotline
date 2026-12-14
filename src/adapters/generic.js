import { contractExists, blockNumber } from "./evm.js";

/** Public RPCs for chains the registry knows how to verify contracts on. */
export const CHAIN_RPCS = {
  56: () => process.env.BSC_RPC_URL ?? "https://bsc-dataseed.binance.org",
  84532: () => process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org",
  8453: () => process.env.BASE_RPC_URL ?? "https://mainnet.base.org",
  42220: () => process.env.CELO_RPC_URL ?? "https://forno.celo.org",
};

/**
 * Adapter verification, step one for any new circle: prove the contract
 * actually exists on the claimed chain, at a named block. A circle that
 * cannot pass this never gets spoken as live.
 */
export async function verifyContract(chainId, address) {
  const rpcFor = CHAIN_RPCS[chainId];
  if (!rpcFor) return { verified: false, reason: `No RPC configured for chain ${chainId}.` };
  if (!address) return { verified: false, reason: "No contract address supplied." };
  try {
    const url = rpcFor();
    const [exists, block] = await Promise.all([contractExists(url, address), blockNumber(url)]);
    return exists
      ? { verified: true, chainId, address, block, readAt: new Date().toISOString() }
      : { verified: false, reason: "No contract code at that address on that chain.", chainId, address, block };
  } catch (error) {
    return { verified: false, reason: `Chain read failed: ${error.message ?? error}` };
  }
}
