import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Twilio request signature validation (X-Twilio-Signature): HMAC-SHA1 of
 * the full URL plus sorted POST params, keyed with the account auth token.
 * Enforced when TWILIO_AUTH_TOKEN is set and VALIDATE_TWILIO_SIGNATURE=true,
 * so local demos stay frictionless and production webhooks are authenticated.
 */
export function twilioSignature(authToken, url, params = {}) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}

export function isValidTwilioRequest(authToken, url, params, signature) {
  if (!authToken || !signature) return false;
  const expected = Buffer.from(twilioSignature(authToken, url, params));
  const given = Buffer.from(String(signature));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function isE164(number) {
  return /^\+[1-9]\d{7,14}$/.test(String(number ?? ""));
}

/**
 * Judge trigger: place an outbound call that lands in the same
 * ConversationRelay agent, for judges who cannot dial the number directly.
 * Requires full Twilio credentials; without them it refuses plainly.
 */
export async function placeJudgeCall({ to, twimlUrl }) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_PHONE_NUMBER;
  if (!sid || !token || !from) {
    return { ok: false, error: "Twilio credentials are not configured on this host yet." };
  }
  if (!isE164(to)) return { ok: false, error: "Phone number must be in E.164 format, for example +2348012345678." };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
    method: "POST",
    headers: {
      authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: from, Url: twimlUrl }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: body.message ?? `Twilio HTTP ${res.status}` };
  return { ok: true, callSid: body.sid, status: body.status };
}
