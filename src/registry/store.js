import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { Registry, seedCircles, validateCircle } from "./circles.js";

/**
 * Registry persistence, two backends:
 *
 * 1. DATABASE_URL set: durable Postgres (Neon free tier is the intended
 *    host: permanent free plan, no card, far more storage than a registry
 *    of pool/circle entries will ever need). Registrations survive
 *    redeploys, restarts and host changes.
 * 2. No DATABASE_URL: JSON file at REGISTRY_FILE. Fine locally and on a
 *    mounted volume; on ephemeral hosts (Render free tier) registrations
 *    reset to the seed set on redeploy, which is exactly the failure that
 *    wiped a registration on 16 Dec 2026.
 *
 * Seed entries always load from code and are never written to storage.
 */
export class RegistryStore {
  constructor(file = process.env.REGISTRY_FILE ?? "data/registry.json", databaseUrl = process.env.DATABASE_URL) {
    this.file = file;
    this.databaseUrl = databaseUrl || null;
    this.sql = null;
    this.registry = new Registry(seedCircles);
    this.persisted = [];
  }

  async #db() {
    if (!this.sql) {
      const { neon } = await import("@neondatabase/serverless");
      this.sql = neon(this.databaseUrl);
      await this.sql`CREATE TABLE IF NOT EXISTS registry_entries (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    }
    return this.sql;
  }

  #adopt(saved) {
    for (const circle of Array.isArray(saved) ? saved : []) {
      if (validateCircle(circle).length === 0 && !this.registry.get(circle.id)) {
        this.registry.register(circle);
        this.persisted.push(circle);
      }
    }
  }

  async load() {
    if (this.databaseUrl) {
      const sql = await this.#db();
      const rows = await sql`SELECT data FROM registry_entries ORDER BY created_at ASC`;
      this.#adopt(rows.map((row) => row.data));
      return this.registry;
    }
    try {
      const raw = await readFile(this.file, "utf8");
      this.#adopt(JSON.parse(raw));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return this.registry;
  }

  async register(circle) {
    const registered = this.registry.register(circle); // throws on duplicate/invalid
    this.persisted.push(registered);
    if (this.databaseUrl) {
      const sql = await this.#db();
      await sql`INSERT INTO registry_entries (id, data) VALUES (${registered.id}, ${JSON.stringify(registered)}::jsonb)
                ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`;
      return registered;
    }
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(this.persisted, null, 2));
    await rename(tmp, this.file);
    return registered;
  }
}
