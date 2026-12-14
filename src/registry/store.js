import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { Registry, seedCircles, validateCircle } from "./circles.js";

/**
 * File-backed registry persistence. Seed circles always load; circles
 * registered through the API are appended to a JSON file and reloaded on
 * boot. Writes are atomic (tmp file + rename) so a crash mid-write cannot
 * corrupt the registry. Set REGISTRY_FILE to a mounted volume in production;
 * on ephemeral hosts registrations simply reset to the seed set.
 */
export class RegistryStore {
  constructor(file = process.env.REGISTRY_FILE ?? "data/registry.json") {
    this.file = file;
    this.registry = new Registry(seedCircles);
    this.persisted = [];
  }

  async load() {
    try {
      const raw = await readFile(this.file, "utf8");
      const saved = JSON.parse(raw);
      for (const circle of Array.isArray(saved) ? saved : []) {
        if (validateCircle(circle).length === 0 && !this.registry.get(circle.id)) {
          this.registry.register(circle);
          this.persisted.push(circle);
        }
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return this.registry;
  }

  async register(circle) {
    const registered = this.registry.register(circle); // throws on duplicate/invalid
    this.persisted.push(registered);
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(this.persisted, null, 2));
    await rename(tmp, this.file);
    return registered;
  }
}
