/**
 * Transactional email for magic sign-in links, via Brevo's HTTPS API.
 *
 * Brevo's free tier (300 emails/day, no card) fits member sign-in, and a
 * single verified sender address works without domain DNS. The key lives
 * only in the host environment (BREVO_API_KEY) and is never logged.
 * Without it, sign-in honestly reports that email is not connected yet
 * instead of pretending a link was sent.
 */
export function mailerConfigured() {
  return Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
}

export async function sendMagicLink(email, url, fetchImpl = fetch) {
  if (!mailerConfigured()) {
    const error = new Error("Email sign-in is not connected on this host yet.");
    error.code = "MAILER_NOT_CONFIGURED";
    throw error;
  }
  const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: process.env.MAIL_FROM_NAME ?? "Circle Hotline", email: process.env.MAIL_FROM },
      to: [{ email }],
      subject: "Your Circle Hotline sign-in link",
      textContent: [
        "Welcome to Circle Hotline.",
        "",
        "Tap this link to sign in. It works once and expires in 15 minutes:",
        url,
        "",
        "Members get the dial-in number, saved circles, alerts, and ownership of any pool or circle they register.",
        "If you did not ask for this link, ignore this email. Nobody can sign in without it.",
      ].join("\n"),
      htmlContent: `<div style="font-family:Georgia,serif;background:#0b100d;color:#f4ecd9;padding:32px;border-radius:18px;max-width:520px;margin:0 auto">
        <p style="color:#5fd4c4;letter-spacing:.18em;text-transform:uppercase;font-size:12px">Circle Hotline members</p>
        <h1 style="font-weight:400;font-size:30px;margin:10px 0">Your sign-in link</h1>
        <p style="color:#cfc6ae;line-height:1.6">Tap the button to sign in. It works once and expires in 15 minutes. Members get the dial-in number, saved circles, alerts, and ownership of any pool or circle they register.</p>
        <p style="margin:26px 0"><a href="${url}" style="background:#c8f169;color:#16240a;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:999px;display:inline-block">Sign in to Circle Hotline</a></p>
        <p style="color:#93a294;font-size:13px;line-height:1.6">If you did not ask for this link, ignore this email. Nobody can sign in without it. No wallet, no seed phrase, ever.</p>
      </div>`,
    }),
  });
  if (!res.ok) {
    throw new Error(`Email provider refused the send (${res.status}).`);
  }
  return true;
}
