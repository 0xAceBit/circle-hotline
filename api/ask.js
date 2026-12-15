import { context, answerDeterministic, answerWithClaude } from "./_lib.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { registry, tools } = await context();
  const { text, history } = req.body ?? {};
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const reply = await answerWithClaude(tools, history ?? [], text);
      return res.status(200).json({ reply, engine: "claude" });
    } catch { /* fall through to deterministic */ }
  }
  const reply = await answerDeterministic(tools, registry, text);
  res.status(200).json({ reply, engine: "deterministic" });
}
