# Build checkpoint, 14 Dec 2026 (before the 16 Dec credit refresh)

Wilfred moved the start forward on 14 Dec 2026: usage had been economical,
so build now and stop at a clean checkpoint before the refresh, instead of
waiting for the 16 Dec 07:00 WAT scheduled start. Two adjustments came with
it: best-effort sophistication (the QDay build was too generic), and UI/UX
clothed from the Framer marketplace templates instead of the poor QDay taste.

## Framer check

Best fits found on framer.com/marketplace/templates, 14 Dec 2026:
LEDGR Money (dark premium fintech, live dashboard hero) for sophistication,
BlockPool (fintech + Web3) for theme, DataAI / Myniq / Fintecfin as
alternates. Direction taken: LEDGR-grade dark editorial fintech with a
pooling motif, original code, no copied assets.

## Done in this checkpoint

- Full project scaffold in ~/workspace/circle-hotline (Node 20+, one
  dependency: ws).
- Circle interface + registry with validation; Torntine live, Starosca
  adapter-pending, three labelled preview entries.
- Torntine adapter reading live BNB Chain state (vault USDC/USDT, factory
  contract, block, timestamp), 30s cache, honest failure mode.
- Trending engine with weights, normalisation and spoken explanation.
- Agent brain: four tools, Claude engine when keyed, deterministic engine
  otherwise, safety refusal for money movement / secrets.
- Twilio ConversationRelay TwiML + WebSocket protocol handling, including
  interruption tolerance.
- Polished web front door: call simulator on the same brain, trending with
  receipts, registry cards with live-read provenance, architecture, and a
  validating registration form.
- Tests, README, .env.example, MIT license.

## Deliberately stopped here

- No live phone call: needs Wilfred's Twilio account, the $25 promo code
  (request before 23 Dec; reminder 19 Dec 09:00 WAT) and a deployed host.
- Starosca adapter: contract addresses still to verify; nothing invented.
- Registration persistence: validation only until adapter verification.
- No deploy, no GitHub push, no demo video in this checkpoint.

## Next, after the 16 Dec refresh

1. Verify Starosca contracts and wire the second live adapter.
2. Deploy, set PUBLIC_HOST, point a Twilio number at /twiml, live call test
   (interruptions, latency, number pronunciation).
3. Push the public repo, record the under-3-minute demo, Devpost submission
   before 25 Jan 2027, 5:00 PM PT.
