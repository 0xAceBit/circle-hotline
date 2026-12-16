import { context, answerDeterministic, answerWithLlm, llmEngineName } from "./_lib.js";
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { registry, tools } = await context();
  const { text, history } = req.body ?? {};
  if (llmEngineName()) {
    try {
      const llm = await answerWithLlm(tools, history ?? [], text);
      if (llm) return res.status(200).json(llm);
    } catch { /* fall through to deterministic */ }
  }
  const reply = await answerDeterministic(tools, registry, text);
  res.status(200).json({ reply, engine: "deterministic" });
}
