import { context } from "./_lib.js";
export default async function handler(req, res) {
  const { registry } = await context();
  res.status(200).json({ ok: true, service: "circle-hotline", circles: registry.list().length, engine: (process.env.OPENAI_API_KEY ? "openai" : process.env.ANTHROPIC_API_KEY ? "claude" : null) ? `${process.env.OPENAI_API_KEY ? "openai" : "claude"}+deterministic-fallback` : "deterministic", time: new Date().toISOString() });
}
