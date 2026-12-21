import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";

/**
 * Member accounts: the hybrid layer.
 *
 * Browsing, the simulator, trending and jobs stay public. An account exists
 * only for moments of value: registering a pool or circle you own, saving
 * circles, setting alerts, and seeing the dial-in number.
 *
 * Email + password today because no transactional email sender is connected
 * yet, so a magic link could not actually be delivered. Passwords are
 * scrypt-hashed with a per-user salt; session tokens are random and only
 * their SHA-256 hash is stored. Nothing here ever stores a raw password
 * or a raw session token.
 *
 * Storage mirrors the registry: Postgres when DATABASE_URL is set (durable
 * on Render free tier), a JSON file otherwise for local work and tests.
 */

const SESSION_DAYS = 30;

export function normaliseEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function validateCredentials(email, password) {
  const errors = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normaliseEmail(email))) errors.push("Enter a valid email address.");
  if (typeof password !== "string" || password.length < 8) errors.push("Password needs at least 8 characters.");
  if (typeof password === "string" && password.length > 200) errors.push("Password is too long.");
  return errors;
}

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored ?? "").split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

export class AccountStore {
  constructor(file = process.env.ACCOUNTS_FILE ?? "data/accounts.json", databaseUrl = process.env.DATABASE_URL) {
    this.file = file;
    this.databaseUrl = databaseUrl || null;
    this.sql = null;
    this.data = { users: [], sessions: [], saved: [], alerts: [], magicTokens: [] };
    this.loaded = false;
  }

  async #db() {
    if (!this.sql) {
      const { neon } = await import("@neondatabase/serverless");
      this.sql = neon(this.databaseUrl);
      await this.sql`CREATE TABLE IF NOT EXISTS member_users (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT,
        password_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await this.sql`CREATE TABLE IF NOT EXISTS member_sessions (
        token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await this.sql`CREATE TABLE IF NOT EXISTS member_saved (
        user_id TEXT NOT NULL, circle_id TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, circle_id))`;
      await this.sql`ALTER TABLE member_users ALTER COLUMN password_hash DROP NOT NULL`;
      await this.sql`CREATE TABLE IF NOT EXISTS member_magic_tokens (
        token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT,
        expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await this.sql`CREATE TABLE IF NOT EXISTS member_alerts (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, circle_id TEXT NOT NULL,
        kind TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (user_id, circle_id, kind))`;
    }
    return this.sql;
  }

  async #loadFile() {
    if (this.loaded) return;
    try {
      this.data = { ...this.data, ...JSON.parse(await readFile(this.file, "utf8")) };
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    this.loaded = true;
  }

  async #saveFile() {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify(this.data, null, 2));
    await rename(tmp, this.file);
  }

  async signUp({ email, password, name = null }) {
    const cleanEmail = normaliseEmail(email);
    const errors = validateCredentials(cleanEmail, password);
    if (errors.length) return { errors };
    const user = {
      id: randomUUID(),
      email: cleanEmail,
      name: name ? String(name).slice(0, 80) : null,
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    if (this.databaseUrl) {
      const sql = await this.#db();
      const existing = await sql`SELECT id FROM member_users WHERE email = ${cleanEmail}`;
      if (existing.length) return { errors: ["An account with that email already exists. Sign in instead."] };
      await sql`INSERT INTO member_users (id, email, name, password_hash)
                VALUES (${user.id}, ${user.email}, ${user.name}, ${user.passwordHash})`;
    } else {
      await this.#loadFile();
      if (this.data.users.some((u) => u.email === cleanEmail)) {
        return { errors: ["An account with that email already exists. Sign in instead."] };
      }
      this.data.users.push(user);
      await this.#saveFile();
    }
    return { user: publicUser(user), token: await this.#createSession(user.id) };
  }

  async signIn({ email, password }) {
    const cleanEmail = normaliseEmail(email);
    let user = null;
    if (this.databaseUrl) {
      const sql = await this.#db();
      const rows = await sql`SELECT id, email, name, password_hash, created_at FROM member_users WHERE email = ${cleanEmail}`;
      if (rows.length) {
        user = { id: rows[0].id, email: rows[0].email, name: rows[0].name, passwordHash: rows[0].password_hash, createdAt: rows[0].created_at };
      }
    } else {
      await this.#loadFile();
      user = this.data.users.find((u) => u.email === cleanEmail) ?? null;
    }
    // One message for both failures: never reveal whether the email exists.
    if (!user || !verifyPassword(String(password ?? ""), user.passwordHash)) {
      return { errors: ["Email or password did not match."] };
    }
    return { user: publicUser(user), token: await this.#createSession(user.id) };
  }

  async #createSession(userId) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000).toISOString();
    if (this.databaseUrl) {
      const sql = await this.#db();
      await sql`INSERT INTO member_sessions (token_hash, user_id, expires_at)
                VALUES (${hashToken(token)}, ${userId}, ${expiresAt})`;
    } else {
      await this.#loadFile();
      this.data.sessions.push({ tokenHash: hashToken(token), userId, expiresAt });
      await this.#saveFile();
    }
    return token;
  }

  async userForToken(token) {
    if (!token) return null;
    const tokenHash = hashToken(token);
    if (this.databaseUrl) {
      const sql = await this.#db();
      const rows = await sql`SELECT u.id, u.email, u.name, u.created_at
        FROM member_sessions s JOIN member_users u ON u.id = s.user_id
        WHERE s.token_hash = ${tokenHash} AND s.expires_at > now()`;
      return rows.length ? publicUser({ ...rows[0], createdAt: rows[0].created_at }) : null;
    }
    await this.#loadFile();
    const session = this.data.sessions.find((s) => s.tokenHash === tokenHash && Date.parse(s.expiresAt) > Date.now());
    if (!session) return null;
    const user = this.data.users.find((u) => u.id === session.userId);
    return user ? publicUser(user) : null;
  }


  /**
   * Magic-link sign-in. Requesting a link never creates a session and
   * never signs anyone in: only consuming the emailed token does. The
   * account itself is created at consume time, so an unverified email
   * address never becomes a member.
   */
  async createMagicToken({ email, name = null }) {
    const cleanEmail = normaliseEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return { errors: ["Enter a valid email address."] };
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const cleanName = name ? String(name).slice(0, 80) : null;
    if (this.databaseUrl) {
      const sql = await this.#db();
      await sql`INSERT INTO member_magic_tokens (token_hash, email, name, expires_at)
                VALUES (${hashToken(token)}, ${cleanEmail}, ${cleanName}, ${expiresAt})`;
    } else {
      await this.#loadFile();
      this.data.magicTokens.push({ tokenHash: hashToken(token), email: cleanEmail, name: cleanName, expiresAt, usedAt: null });
      await this.#saveFile();
    }
    return { token, email: cleanEmail };
  }

  async consumeMagicToken(token) {
    if (!token) return null;
    const tokenHash = hashToken(token);
    let pending = null;
    if (this.databaseUrl) {
      const sql = await this.#db();
      const rows = await sql`UPDATE member_magic_tokens SET used_at = now()
        WHERE token_hash = ${tokenHash} AND used_at IS NULL AND expires_at > now()
        RETURNING email, name`;
      if (!rows.length) return null;
      pending = rows[0];
      let users = await sql`SELECT id, email, name, created_at FROM member_users WHERE email = ${pending.email}`;
      if (!users.length) {
        const id = randomUUID();
        await sql`INSERT INTO member_users (id, email, name, password_hash)
                  VALUES (${id}, ${pending.email}, ${pending.name}, NULL)
                  ON CONFLICT (email) DO NOTHING`;
        users = await sql`SELECT id, email, name, created_at FROM member_users WHERE email = ${pending.email}`;
      }
      const user = publicUser({ ...users[0], createdAt: users[0].created_at });
      return { user, token: await this.#createSession(user.id) };
    }
    await this.#loadFile();
    pending = this.data.magicTokens.find((t) => t.tokenHash === tokenHash && !t.usedAt && Date.parse(t.expiresAt) > Date.now());
    if (!pending) return null;
    pending.usedAt = new Date().toISOString();
    let user = this.data.users.find((u) => u.email === pending.email);
    if (!user) {
      user = { id: randomUUID(), email: pending.email, name: pending.name, passwordHash: null, createdAt: new Date().toISOString() };
      this.data.users.push(user);
    }
    await this.#saveFile();
    return { user: publicUser(user), token: await this.#createSession(user.id) };
  }

  async signOut(token) {
    if (!token) return;
    if (this.databaseUrl) {
      const sql = await this.#db();
      await sql`DELETE FROM member_sessions WHERE token_hash = ${hashToken(token)}`;
    } else {
      await this.#loadFile();
      this.data.sessions = this.data.sessions.filter((s) => s.tokenHash !== hashToken(token));
      await this.#saveFile();
    }
  }

  async toggleSaved(userId, circleId) {
    if (this.databaseUrl) {
      const sql = await this.#db();
      const existing = await sql`SELECT circle_id FROM member_saved WHERE user_id = ${userId} AND circle_id = ${circleId}`;
      if (existing.length) {
        await sql`DELETE FROM member_saved WHERE user_id = ${userId} AND circle_id = ${circleId}`;
        return { saved: false };
      }
      await sql`INSERT INTO member_saved (user_id, circle_id) VALUES (${userId}, ${circleId}) ON CONFLICT DO NOTHING`;
      return { saved: true };
    }
    await this.#loadFile();
    const index = this.data.saved.findIndex((s) => s.userId === userId && s.circleId === circleId);
    if (index >= 0) this.data.saved.splice(index, 1);
    else this.data.saved.push({ userId, circleId, createdAt: new Date().toISOString() });
    await this.#saveFile();
    return { saved: index < 0 };
  }

  async addAlert(userId, circleId, kind) {
    const alert = { id: randomUUID(), userId, circleId, kind, createdAt: new Date().toISOString() };
    if (this.databaseUrl) {
      const sql = await this.#db();
      await sql`INSERT INTO member_alerts (id, user_id, circle_id, kind)
                VALUES (${alert.id}, ${userId}, ${circleId}, ${kind})
                ON CONFLICT (user_id, circle_id, kind) DO NOTHING`;
    } else {
      await this.#loadFile();
      if (!this.data.alerts.some((a) => a.userId === userId && a.circleId === circleId && a.kind === kind)) {
        this.data.alerts.push(alert);
        await this.#saveFile();
      }
    }
    return alert;
  }

  async removeAlert(userId, alertId) {
    if (this.databaseUrl) {
      const sql = await this.#db();
      await sql`DELETE FROM member_alerts WHERE id = ${alertId} AND user_id = ${userId}`;
    } else {
      await this.#loadFile();
      this.data.alerts = this.data.alerts.filter((a) => !(a.id === alertId && a.userId === userId));
      await this.#saveFile();
    }
  }

  async memberState(userId) {
    if (this.databaseUrl) {
      const sql = await this.#db();
      const saved = await sql`SELECT circle_id FROM member_saved WHERE user_id = ${userId} ORDER BY created_at ASC`;
      const alerts = await sql`SELECT id, circle_id, kind, created_at FROM member_alerts WHERE user_id = ${userId} ORDER BY created_at ASC`;
      return {
        saved: saved.map((r) => r.circle_id),
        alerts: alerts.map((r) => ({ id: r.id, circleId: r.circle_id, kind: r.kind, createdAt: r.created_at })),
      };
    }
    await this.#loadFile();
    return {
      saved: this.data.saved.filter((s) => s.userId === userId).map((s) => s.circleId),
      alerts: this.data.alerts.filter((a) => a.userId === userId)
        .map(({ id, circleId, kind, createdAt }) => ({ id, circleId, kind, createdAt })),
    };
  }
}

export function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name ?? null, createdAt: user.createdAt ?? null };
}
