/**
 * The circle interface: the one small standard every adapter translates into.
 * A protocol plugs into the hotline by registering a circle in this shape.
 * `null` means "not known yet" and is spoken honestly, never filled in.
 *
 * status:
 *  - "live"            read from chain at request time through an adapter
 *  - "adapter-pending" real protocol, adapter not verified yet
 *  - "preview"         illustrative registry entry showing how ranking and
 *                      the call will sound; always labelled, never sold as live
 */
export const CIRCLE_FIELDS = [
  "id", "name", "protocol", "chain", "chainId", "contract", "status",
  "members", "contribution", "roundLengthDays", "currentRound",
  "potUsd", "nextRecipient", "nextDrawAt", "volumeUsd",
  "joins7d", "contributionsThisRound", "roundFillHours", "url", "sourceNote",
];

export function validateCircle(circle) {
  const errors = [];
  if (!circle || typeof circle !== "object") return ["circle must be an object"];
  for (const field of ["id", "name", "protocol", "chain", "status"]) {
    if (!circle[field] || typeof circle[field] !== "string") errors.push(`${field} is required`);
  }
  if (!["live", "adapter-pending", "preview"].includes(circle.status)) {
    errors.push("status must be live, adapter-pending or preview");
  }
  if (circle.kind !== undefined && !["circle", "savings-pool"].includes(circle.kind)) {
    errors.push("kind must be circle or savings-pool");
  }
  if (circle.contract && !/^0x[0-9a-fA-F]{40}$/.test(circle.contract)) {
    errors.push("contract must be a 20-byte hex address");
  }
  for (const field of ["members", "potUsd", "volumeUsd", "joins7d"]) {
    const v = circle[field];
    if (v !== null && v !== undefined && (typeof v !== "number" || v < 0)) {
      errors.push(`${field} must be a non-negative number or null`);
    }
  }
  return errors;
}

export const seedCircles = [
  {
    id: "torntine-bsc",
    name: "Torntine",
    protocol: "Torntine",
    chain: "BNB Chain",
    chainId: 56,
    contract: "0x36A9BcF687899a82BAe5DE66F0F9e985349fE637",
    status: "live",
    members: null,
    contribution: null,
    roundLengthDays: null,
    currentRound: null,
    potUsd: null, // filled by the Torntine adapter from live token balances
    nextRecipient: null,
    nextDrawAt: null,
    volumeUsd: null,
    joins7d: null,
    contributionsThisRound: null,
    roundFillHours: null,
    url: "https://www.torntine.space",
    sourceNote: "Live adapter: Stack vault stablecoin balances read from BNB Chain RPC at request time.",
  },
  {
    id: "starosca-base-sepolia",
    name: "Starosca",
    protocol: "Starosca",
    chain: "Base Sepolia",
    chainId: 84532,
    contract: "0x6d59ce9dfc9db97c8b4ebcf53807b606bb4ed370",
    status: "live",
    members: null, // filled by the Starosca adapter from live pool reads
    contribution: null,
    roundLengthDays: 30,
    currentRound: null,
    potUsd: null,
    nextRecipient: null,
    nextDrawAt: null,
    volumeUsd: null,
    joins7d: null,
    contributionsThisRound: null,
    roundFillHours: null,
    url: "https://starosca.vercel.app",
    sourceNote: "Live adapter, verified 14 Dec 2026: factory and pools read from Base Sepolia RPC at request time. Amounts are testnet USDC. Monthly drawing by Chainlink VRF.",
  },
  {
    id: "morpho-steakhouse-usdc-base",
    name: "Steakhouse USDC Pool",
    protocol: "Morpho",
    chain: "Base",
    chainId: 8453,
    contract: "0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183",
    status: "live",
    kind: "savings-pool",
    members: null,
    contribution: null,
    roundLengthDays: null,
    currentRound: null,
    potUsd: null, // filled by the Morpho adapter from totalAssets()
    nextRecipient: null,
    nextDrawAt: null,
    volumeUsd: null,
    joins7d: null,
    contributionsThisRound: null,
    roundFillHours: null,
    url: "https://app.morpho.org",
    sourceNote: "Active-pool anchor, verified 14 Dec 2026: Morpho ERC-4626 savings vault on Base mainnet, totalAssets and recent deposit activity read live at request time. A savings pool, not a rotating circle.",
  },
  {
    id: "morpho-gauntlet-usdc-prime-base",
    name: "Gauntlet USDC Prime Pool",
    protocol: "Morpho",
    chain: "Base",
    chainId: 8453,
    contract: "0xeE8F4eC5672F09119b96Ab6fB59C27E1b7e44b61",
    status: "live",
    kind: "savings-pool",
    members: null,
    contribution: null,
    roundLengthDays: null,
    currentRound: null,
    potUsd: null,
    nextRecipient: null,
    nextDrawAt: null,
    volumeUsd: null,
    joins7d: null,
    contributionsThisRound: null,
    roundFillHours: null,
    url: "https://app.morpho.org",
    sourceNote: "Second active contract, verified 14 Dec 2026: Gauntlet-curated Morpho ERC-4626 vault on Base mainnet, about $297.9M and 4.33% net APY with no performance fee at verification. Read live at request time; a savings pool, not a rotating circle.",
  },
  {
    id: "moonwell-flagship-usdc-base",
    name: "Moonwell Flagship USDC Pool",
    protocol: "Morpho",
    chain: "Base",
    chainId: 8453,
    contract: "0xc1256Ae5FF1cf2719D4937adb3bbCCab2E00A2Ca",
    status: "live",
    kind: "savings-pool",
    members: null,
    contribution: null,
    roundLengthDays: null,
    currentRound: null,
    potUsd: null,
    nextRecipient: null,
    nextDrawAt: null,
    volumeUsd: null,
    joins7d: null,
    contributionsThisRound: null,
    roundFillHours: null,
    url: "https://app.morpho.org",
    sourceNote: "Third active pool, added by Wilfred through the register page on 16 Dec 2026 and then seeded so redeploys cannot wipe it: Moonwell Flagship USDC, a Morpho ERC-4626 vault on Base mainnet curated by Block Analitica and B.Protocol, verified on chain at $2,175,613.67 total assets (Base block 71,156,071). Read live through the generic ERC-4626 adapter; a savings pool, not a rotating circle.",
  },
  // Preview entries: they exist so the trending engine, the comparison tool
  // and the call flow can be heard end to end before more adapters land.
  // Every surface labels them "preview" and the agent says so out loud.
  {
    id: "preview-lagos-ajo",
    name: "Lagos Ajo Circle",
    protocol: "Preview registry",
    chain: "Base",
    chainId: 8453,
    contract: null,
    status: "preview",
    members: 18,
    contribution: { amount: 210, token: "USDC" },
    roundLengthDays: 30,
    currentRound: 4,
    potUsd: 3780,
    nextRecipient: "member 7 of 18",
    nextDrawAt: null,
    volumeUsd: 15120,
    joins7d: 3,
    contributionsThisRound: 16,
    roundFillHours: 52,
    url: null,
    sourceNote: "Illustrative preview entry, not a live circle.",
  },
  {
    id: "preview-accra-susu",
    name: "Accra Susu Circle",
    protocol: "Preview registry",
    chain: "Celo",
    chainId: 42220,
    contract: null,
    status: "preview",
    members: 12,
    contribution: { amount: 50, token: "cUSD" },
    roundLengthDays: 7,
    currentRound: 9,
    potUsd: 600,
    nextRecipient: "member 3 of 12",
    nextDrawAt: null,
    volumeUsd: 5400,
    joins7d: 5,
    contributionsThisRound: 12,
    roundFillHours: 19,
    url: null,
    sourceNote: "Illustrative preview entry, not a live circle.",
  },
  {
    id: "preview-nairobi-chama",
    name: "Nairobi Chama Circle",
    protocol: "Preview registry",
    chain: "BNB Chain",
    chainId: 56,
    contract: null,
    status: "preview",
    members: 24,
    contribution: { amount: 100, token: "USDT" },
    roundLengthDays: 14,
    currentRound: 2,
    potUsd: 2400,
    nextRecipient: "member 11 of 24",
    nextDrawAt: null,
    volumeUsd: 4800,
    joins7d: 8,
    contributionsThisRound: 21,
    roundFillHours: 31,
    url: null,
    sourceNote: "Illustrative preview entry, not a live circle.",
  },
];

export class Registry {
  constructor(circles = seedCircles) {
    this.circles = new Map();
    for (const circle of circles) this.register(circle);
  }

  register(circle) {
    const errors = validateCircle(circle);
    if (errors.length) throw new Error(`Invalid circle: ${errors.join("; ")}`);
    if (this.circles.has(circle.id)) throw new Error(`Circle ${circle.id} is already registered`);
    this.circles.set(circle.id, { ...circle });
    return this.circles.get(circle.id);
  }

  get(id) {
    return this.circles.get(id) ?? null;
  }

  findByName(query) {
    const q = String(query ?? "").toLowerCase().trim();
    if (!q) return null;
    return (
      this.list().find((c) => c.name.toLowerCase() === q) ??
      this.list().find((c) => q.includes(c.name.toLowerCase()) || c.name.toLowerCase().includes(q)) ??
      this.list().find((c) => {
        const first = c.name.toLowerCase().split(" ")[0];
        return first.length > 3 && new RegExp(`\\b${first}\\b`).test(q);
      }) ??
      this.list().find((c) => q.includes(c.protocol.toLowerCase())) ??
      null
    );
  }

  list() {
    return [...this.circles.values()];
  }
}
