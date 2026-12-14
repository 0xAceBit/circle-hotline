import { enrichCircle as enrichTorntine } from "./torntine.js";
import { enrichStarosca } from "./starosca.js";

/** Dispatch each registered circle to its protocol adapter, if it has one. */
export async function enrichCircle(circle) {
  if (circle.id === "torntine-bsc") return enrichTorntine(circle);
  if (circle.id === "starosca-base-sepolia") return enrichStarosca(circle);
  return circle;
}

export async function enrichAll(circles) {
  return Promise.all(circles.map(enrichCircle));
}
