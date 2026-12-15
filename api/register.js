import { context } from "./_lib.js";
import { validateCircle } from "../src/registry/circles.js";
import { verifyContract } from "../src/adapters/generic.js";
import { probeErc4626 } from "../src/adapters/erc4626.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { store, registry } = await context();
  const circle = req.body ?? {};
  const errors = validateCircle(circle);
  if (errors.length) return res.status(400).json({ errors });
  if (registry.get(circle.id)) return res.status(409).json({ error: `Circle ${circle.id} is already registered.` });
  if (circle.contract && registry.list().some((c) => c.chainId === circle.chainId && c.contract?.toLowerCase() === circle.contract.toLowerCase())) {
    return res.status(409).json({ error: "That contract is already registered on this chain." });
  }
  const verification = circle.contract
    ? await verifyContract(circle.chainId, circle.contract)
    : { verified: false, reason: "No contract address supplied." };
  const kind = circle.kind ?? "circle";
  const probe = kind === "savings-pool" && verification.verified
    ? await probeErc4626(circle.chainId, circle.contract)
    : null;
  const tier = probe?.isErc4626 ? "live-generic-erc4626" : verification.verified ? "verified-contract-adapter-pending" : "unverified";
  const stored = {
    ...circle, kind,
    status: tier === "live-generic-erc4626" ? "live" : circle.status === "preview" ? "preview" : "adapter-pending",
    verification: { ...verification, tier, erc4626: probe },
  };
  await store.register(stored);
  res.status(201).json({
    accepted: true, persisted: true, verification: stored.verification,
    note: tier === "live-generic-erc4626"
      ? "Live now. Your pool answers ERC-4626, so the hotline reads its size live through the generic adapter."
      : tier === "verified-contract-adapter-pending"
        ? "Contract verified on chain and stored as adapter-pending. It joins the registry now; live reads start when its protocol adapter is verified."
        : "Stored as adapter-pending because the contract could not be verified on chain.",
    circle: stored,
  });
}
