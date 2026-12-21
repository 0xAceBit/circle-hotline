import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AccountStore, validateCredentials } from "../src/auth/store.js";

async function tempStore() {
  const dir = await mkdtemp(join(tmpdir(), "circle-hotline-auth-"));
  return { store: new AccountStore(join(dir, "accounts.json"), null), file: join(dir, "accounts.json") };
}

test("credential validation rejects bad email and short password", () => {
  assert.equal(validateCredentials("not-an-email", "longenough").length, 1);
  assert.equal(validateCredentials("a@b.co", "short").length, 1);
  assert.equal(validateCredentials("a@b.co", "longenough").length, 0);
});

test("signup, sign-in, session, saved circles and alerts", async () => {
  const { store, file } = await tempStore();
  const created = await store.signUp({ email: "Ada@Example.com", password: "correct horse", name: "Ada" });
  assert.equal(created.user.email, "ada@example.com");
  assert.ok(created.token);

  const duplicate = await store.signUp({ email: "ada@example.com", password: "correct horse" });
  assert.match(duplicate.errors[0], /already exists/);

  const wrong = await store.signIn({ email: "ada@example.com", password: "wrong password" });
  assert.match(wrong.errors[0], /did not match/);
  const unknown = await store.signIn({ email: "nobody@example.com", password: "correct horse" });
  assert.equal(unknown.errors[0], wrong.errors[0]); // never reveal which part failed

  const signedIn = await store.signIn({ email: "ada@example.com", password: "correct horse" });
  const user = await store.userForToken(signedIn.token);
  assert.equal(user.email, "ada@example.com");

  assert.deepEqual(await store.toggleSaved(user.id, "steakhouse-usdc"), { saved: true });
  await store.addAlert(user.id, "steakhouse-usdc", "round-activity");
  await store.addAlert(user.id, "steakhouse-usdc", "round-activity"); // deduped
  const state = await store.memberState(user.id);
  assert.deepEqual(state.saved, ["steakhouse-usdc"]);
  assert.equal(state.alerts.length, 1);
  assert.deepEqual(await store.toggleSaved(user.id, "steakhouse-usdc"), { saved: false });

  await store.signOut(signedIn.token);
  assert.equal(await store.userForToken(signedIn.token), null);

  const raw = await readFile(file, "utf8");
  assert.ok(!raw.includes("correct horse"), "raw password must never be stored");
  assert.ok(!raw.includes(signedIn.token), "raw session token must never be stored");
});

test("magic link: requesting never signs in, consuming does, once only", async () => {
  const { store } = await tempStore();
  const pending = await store.createMagicToken({ email: "Lastdurec@Gmail.com", name: "Malachi" });
  assert.ok(pending.token);
  assert.equal(await store.userForToken(pending.token), null, "magic token is not a session");
  const bad = await store.createMagicToken({ email: "not-an-email" });
  assert.ok(bad.errors);
  const consumed = await store.consumeMagicToken(pending.token);
  assert.equal(consumed.user.email, "lastdurec@gmail.com");
  assert.ok(await store.userForToken(consumed.token));
  assert.equal(await store.consumeMagicToken(pending.token), null, "link works once only");
  // second link for same email signs into the same account
  const again = await store.createMagicToken({ email: "lastdurec@gmail.com" });
  const second = await store.consumeMagicToken(again.token);
  assert.equal(second.user.id, consumed.user.id);
});
