import { context, enrichAll } from "./_lib.js";
import { rankTrending, explainRanking, TRENDING_WEIGHTS } from "../src/registry/trending.js";
export default async function handler(req, res) {
  const { registry } = await context();
  const ranked = rankTrending(await enrichAll(registry.list()));
  res.status(200).json({ weights: TRENDING_WEIGHTS, explanation: explainRanking(ranked), ranking: ranked.map(({ circle, score, signals }) => ({ ...circle, score, signals })) });
}
