import { RegistryStore } from "../src/registry/store.js";
import { enrichAll } from "../src/adapters/index.js";
import { createTools, answerDeterministic, answerWithLlm, llmEngineName } from "../src/agent/brain.js";

// Vercel serverless entry points. The web app and API run here; the Twilio
// voice WebSocket needs the long-lived host (see docs/DEPLOY.md), because
// serverless functions cannot hold a call open.
let cached = null;
export async function context() {
  if (!cached) {
    const store = new RegistryStore(process.env.REGISTRY_FILE ?? "/tmp/circle-hotline-registry.json");
    const registry = await store.load();
    cached = { store, registry, tools: createTools(registry, enrichAll) };
  }
  return cached;
}
export { enrichAll, answerDeterministic, answerWithLlm, llmEngineName };
