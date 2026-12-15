import { context, enrichAll } from "./_lib.js";
export default async function handler(req, res) {
  const { registry } = await context();
  res.status(200).json({ circles: await enrichAll(registry.list()) });
}
