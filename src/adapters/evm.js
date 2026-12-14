/**
 * Minimal EVM JSON-RPC reader. No SDK, no keys, read-only by construction:
 * the only methods this file can call are eth_call, eth_getCode and
 * eth_blockNumber. There is no signing path anywhere in this codebase.
 */
import pkg from "js-sha3";
const { keccak256 } = pkg;

const BALANCE_OF = "0x70a08231"; // balanceOf(address)

/** Function selector for a signature like "getPoolCount()" or "allPools(uint256)". */
export function selector(signature) {
  return "0x" + keccak256(signature).slice(0, 8);
}

export function encodeUint(value) {
  return BigInt(value).toString(16).padStart(64, "0");
}

/** eth_call returning raw hex, or null when the call reverts. */
export async function callRaw(rpcUrl, to, data) {
  try {
    return await rpc(rpcUrl, "eth_call", [{ to, data }, "latest"]);
  } catch {
    return null;
  }
}

export async function callUint(rpcUrl, to, signature, args = []) {
  const raw = await callRaw(rpcUrl, to, selector(signature) + args.map(encodeUint).join(""));
  return raw && raw !== "0x" ? Number(BigInt(raw)) : null;
}

export async function callAddress(rpcUrl, to, signature) {
  const raw = await callRaw(rpcUrl, to, selector(signature));
  return raw && raw.length >= 42 ? "0x" + raw.slice(-40) : null;
}

/** eth_call returning the result split into 32-byte words as BigInts. */
export async function callWords(rpcUrl, to, signature) {
  const raw = await callRaw(rpcUrl, to, selector(signature));
  if (!raw || raw === "0x") return null;
  const hex = raw.slice(2);
  const words = [];
  for (let i = 0; i + 64 <= hex.length; i += 64) words.push(BigInt("0x" + hex.slice(i, i + 64)));
  return words;
}

export async function rpc(url, method, params = [], timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    const body = await res.json();
    if (body.error) throw new Error(`RPC error: ${body.error.message ?? "unknown"}`);
    return body.result;
  } finally {
    clearTimeout(timer);
  }
}

export function encodeBalanceOf(address) {
  return BALANCE_OF + address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

export async function tokenBalance(rpcUrl, token, holder, decimals = 18) {
  const raw = await rpc(rpcUrl, "eth_call", [
    { to: token, data: encodeBalanceOf(holder) },
    "latest",
  ]);
  const value = BigInt(raw);
  return Number(value) / 10 ** decimals;
}

export async function contractExists(rpcUrl, address) {
  const code = await rpc(rpcUrl, "eth_getCode", [address, "latest"]);
  return Boolean(code && code !== "0x");
}

export async function blockNumber(rpcUrl) {
  return Number(BigInt(await rpc(rpcUrl, "eth_blockNumber")));
}
