import { enrichCircle as enrichTorntine } from "./torntine.js";
import { enrichStarosca } from "./starosca.js";
import { enrichMorpho, MORPHO_VAULTS } from "./morpho.js";
import { enrichGenericPool } from "./erc4626.js";

/**
 * Dispatch each registered entry to its adapter:
 *  - bespoke adapters for Torntine, Starosca and the Morpho vaults
 *  - the generic ERC-4626 adapter for any user-registered savings pool
 *  - circles without an adapter stay exactly as registered, spoken honestly
 */
export async function enrichCircle(circle) {
  if (circle.id === "torntine-bsc") return enrichTorntine(circle);
  if (circle.id === "starosca-base-sepolia") return enrichStarosca(circle);
  if (MORPHO_VAULTS[circle.id]) return enrichMorpho(circle);
  if (circle.kind === "savings-pool") return enrichGenericPool(circle);
  return circle;
}

export async function enrichAll(circles) {
  return Promise.all(circles.map(enrichCircle));
}
