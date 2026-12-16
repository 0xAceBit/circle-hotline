# Deploying the Circle Hotline

ConversationRelay needs a long-lived HTTPS/WSS host. Serverless functions do
not fit; any small always-on container host does.

## Option A: Render (blueprint included)

1. Push this repo to GitHub (public, MIT, as the hackathon requires).
2. Render dashboard → New → Blueprint → pick the repo. `render.yaml` creates
   the service with a 1 GB disk for registry persistence.
3. Set `PUBLIC_HOST` to the deployed hostname (no scheme, no trailing slash).
4. Set `OPENAI_API_KEY` (or `ANTHROPIC_API_KEY`), and the three `TWILIO_*` values once the Twilio
   account and promo code exist. `JUDGE_TRIGGER_TOKEN` is generated for you;
   read it from the Render env page and put it in the Devpost submission's
   private testing instructions, never in the public repo.
5. Check `https://<host>/api/ready`: it lists exactly what is still missing
   for a live call.

## Durable registry storage at $0

User registrations must survive redeploys. On Render's free tier the file
system resets, so set `DATABASE_URL` to a Neon free Postgres connection
string (permanent free plan, no card, 1 GB per project, far beyond registry
needs). Create a project at neon.tech, copy the connection string into the
Render environment as `DATABASE_URL`, redeploy once. `/api/ready` then
reports `registryStorage: postgres (durable)`. Without it, storage falls
back to a JSON file, which is fine locally and on a paid disk.

## Option B: any Docker host

```bash
docker build -t circle-hotline .
docker run -p 3000:3000 -v circle-hotline-data:/data \
  -e PUBLIC_HOST=your-host.example.com \
  -e OPENAI_API_KEY=... \
  -e TWILIO_ACCOUNT_SID=... -e TWILIO_AUTH_TOKEN=... -e TWILIO_PHONE_NUMBER=+1... \
  -e VALIDATE_TWILIO_SIGNATURE=true \
  -e JUDGE_TRIGGER_TOKEN=choose-a-long-random-token \
  circle-hotline
```

Put TLS in front (the platform usually does). Twilio requires `https://`
for the webhook and `wss://` for ConversationRelay.

## Twilio wiring

1. Create the Twilio account and request the hackathon $25 promo code
   before 23 Dec 2026 (ConversationRelay is not available on trial; allow
   3 business days, no fulfilment 23 Dec to 4 Jan).
2. Buy a voice-capable number. In its configuration, set the voice webhook
   to `POST https://<host>/twiml`.
3. Accept the predictive/generative AI addendum under Voice settings if
   Twilio prompts for it; ConversationRelay needs it.
4. Call the number. You should hear the greeting, then be able to ask
   "what circles are hot right now?" Interrupt mid-answer to test barge-in.
5. Judge fallback: `POST /api/call-me` with header `x-judge-token` and
   `{ "to": "+234..." }` places an outbound call into the same agent.

## Keep it live

The number and server must stay up through judging, 4–16 Feb 2027.
`/api/health` is the health check; `/api/ready` is the human checklist;
`/api/calls` shows recent call sessions with masked numbers.
