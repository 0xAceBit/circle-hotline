/**
 * Minimal EVM JSON-RPC reader. No SDK, no keys, read-only by construction:
 * the only methods this file can call are eth_call, eth_getCode and
 * eth_blockNumber. There is no signing path anywhere in this codebase.
 */
const BALANCE_OF = "0x70a08231"; // balanceOf(address)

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
