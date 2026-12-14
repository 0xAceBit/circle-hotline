import { enrichCircle as enrichTorntine } from "./torntine.js";
import { enrichStarosca } from "./starosca.js";
import { enrichMorpho } from "./morpho.js";

/** Dispatch each registered circle to its protocol adapter, if it has one. */
export async function enrichCircle(circle) {
  if (circle.id === "torntine-bsc") return enrichTorntine(circle);
  if (circle.id === "starosca-base-sepolia") return enrichStarosca(circle);
  if (circle.id === "morpho-steakhouse-usdc-base") return enrichMorpho(circle);
  return circle;
}

export async function enrichAll(circles) {
  return Promise.all(circles.map(enrichCircle));
}
