/**
 * Demo rehearsal: runs the exact demo questions against a running server
 * and writes the transcript, so the video script is checked against what
 * the agent actually says today, with live numbers.
 * Usage: PORT=3107 node src/server.js & node scripts/rehearse.mjs
 */
import { writeFile } from "node:fs/promises";

const base = process.env.HOTLINE_URL ?? "http://127.0.0.1:3107";
const questions = [
  "What is hot right now?",
  "Show me an active pool with real activity",
  "What would 5000 USDC earn in the best pool?",
  "Is the Steakhouse pool healthy? What do borrowers pay?",
  "Compare Steakhouse USDC Pool and Gauntlet USDC Prime Pool",
  "Tell me about Torntine",
  "Tell me about Starosca",
  "How do I add my pool or circle contract?",
  "Can I pay in on this call?",
];

const lines = [
  "# Demo rehearsal transcript",
  "",
  `Generated ${new Date().toISOString()} against ${base} with live chain reads.`,
  "If a line here sounds wrong, fix the agent before recording, not the script.",
  "",
];
for (const question of questions) {
  const response = await fetch(`${base}/api/ask`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: question }),
  });
  const { reply, engine } = await response.json();
  lines.push(`## Caller: ${question}`, "", `Agent (${engine}): ${reply}`, "");
  console.log(`Q: ${question}\nA: ${reply}\n`);
}
await writeFile(new URL("../docs/DEMO-REHEARSAL.md", import.meta.url), lines.join("\n"));
console.log("Wrote docs/DEMO-REHEARSAL.md");
