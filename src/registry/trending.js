/**
 * Trending is measured, not assumed. Each signal is normalised against the
 * best circle in the set, then weighted. The weights and every circle's
 * breakdown are returned with the ranking, so the agent (and a judge) can
 * always answer "why is this one first?".
 */
export const TRENDING_WEIGHTS = {
  potUsd: 0.3,
  contributionsThisRound: 0.25,
  joins7d: 0.2,
  roundSpeed: 0.15, // inverse of roundFillHours: faster fill, higher score
  volumeUsd: 0.1,
};

function normalise(value, max) {
  if (value === null || value === undefined || !max) return 0;
  return Math.min(1, value / max);
}

export function rankTrending(circles) {
  const max = {
    potUsd: Math.max(0, ...circles.map((c) => c.potUsd ?? 0)),
    contributionsThisRound: Math.max(0, ...circles.map((c) => c.contributionsThisRound ?? 0)),
    joins7d: Math.max(0, ...circles.map((c) => c.joins7d ?? 0)),
    volumeUsd: Math.max(0, ...circles.map((c) => c.volumeUsd ?? 0)),
  };
  const fastest = Math.min(...circles.map((c) => c.roundFillHours ?? Infinity));

  return circles
    .map((circle) => {
      const signals = {
        potUsd: normalise(circle.potUsd, max.potUsd),
        contributionsThisRound: normalise(circle.contributionsThisRound, max.contributionsThisRound),
        joins7d: normalise(circle.joins7d, max.joins7d),
        roundSpeed:
          circle.roundFillHours && Number.isFinite(fastest) ? fastest / circle.roundFillHours : 0,
        volumeUsd: normalise(circle.volumeUsd, max.volumeUsd),
      };
      const score = Object.entries(TRENDING_WEIGHTS).reduce(
        (sum, [key, weight]) => sum + signals[key] * weight,
        0,
      );
      return { circle, score: Math.round(score * 1000) / 1000, signals };
    })
    .sort((a, b) => b.score - a.score);
}

export function explainRanking(ranked) {
  if (!ranked.length) return "No circles are registered yet.";
  const [first, ...rest] = ranked;
  const strongest = Object.entries(first.signals).sort((a, b) => b[1] - a[1])[0];
  const labels = {
    potUsd: "the largest pot",
    contributionsThisRound: "the most contributions this round",
    joins7d: "the most new joins this week",
    roundSpeed: "the fastest-filling round",
    volumeUsd: "the highest total volume",
  };
  const tail = rest.length
    ? ` It leads ${rest.map((r) => r.circle.name).join(", ")}.`
    : "";
  return `${first.circle.name} ranks first, driven by ${labels[strongest[0]]}.${tail}`;
}
