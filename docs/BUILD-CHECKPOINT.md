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

## Phase 2, same evening (Wilfred: continue until about another 30% of the remaining tokens)

Muse cannot meter token percentage exactly, so this phase was scoped as one
substantial, bounded block and stopped at its end:

- Starosca verified and wired as the second live adapter. Trail: Chainlink
  project page (factory clones, VRF monthly drawing, Base Sepolia), official
  frontend pool addresses, on-chain reads showing 45-byte EIP-1167 clones,
  factory() and usdc() resolving from a pool, factory getPoolCount() = 4 and
  allPools(uint256), pool config() matching frontend figures exactly
  (5/5/5/11 target participants, 100 testnet USDC monthly, 500/500/500/1,100
  collateral). Live read at Base Sepolia block 71,796,451: 4 pools,
  0 participants, 0 testnet USDC pot. Spoken honestly, testnet labelled.
- Registry persistence (atomic JSON store) plus generic EVM contract
  verification: an unverifiable "live" registration is downgraded to
  adapter-pending.
- Deployment pack: Dockerfile, Render blueprint with disk, docs/DEPLOY.md,
  /api/ready checklist, Twilio signature validation, token-gated judge
  outbound-call trigger, masked call-session log at /api/calls and in the UI.
- Demo script (under 3 minutes) and Devpost submission draft in docs/.
- Mobile overflow found by screenshot and fixed; desktop and mobile shots
  in docs/. Tests now 15, including a full server + voice-socket integration
  test. Committed locally, still not deployed or pushed.

## Next, after the 16 Dec refresh

1. Wilfred's steps: Devpost registration, Twilio account, $25 promo code
   before 23 Dec (reminder 19 Dec 09:00 WAT).
2. Deploy (Render blueprint ready), set PUBLIC_HOST and keys, point the
   Twilio number at /twiml, live call test with interruptions.
3. Push the public GitHub repo, record the demo, submit before
   25 Jan 2027, 5:00 PM PT. Keep the number live through judging.

## Active-pool anchor, 14 Dec evening (Wilfred: "I need some real activity")

Checked alternatives first: Poolver's site shows 0 active pools under a
contradictory ticker, Plexa claims 50+ Stellar mainnet users with no
contract address published, PoolTogether V5 prize pools shut down in
November 2026. Chosen and verified on chain: Steakhouse USDC, a Morpho
ERC-4626 savings vault on Base mainnet
(0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183). totalAssets read live at
Base block 70,455,015 was $90,944,622.18, share price about 1.1109 USDC,
40 events in the preceding 1,000 blocks. The adapter reads totalAssets,
share price and recent deposit/withdrawal activity at request time; the
agent labels it a savings pool, not a rotating circle. Trending now ranks
live measured entries ahead of preview entries, so the active pool leads
"what is hot" honestly. 17 tests passing.

## Borrowers, health, second contract, open registry (14 Dec, Wilfred's ask)

- Morpho adapter generalised to two vaults and now reads allocation:
  weighted borrower rate, utilisation, market liquidity, top collateral
  concentration, idle share, health verdict with stated rules and flags.
  Steakhouse live: borrowers about 4.88%, utilisation about 89%, cbBTC
  about 83% concentration flagged, verdict healthy with concentration to
  watch. Borrower headcount is not exposed, so amounts are spoken.
- Second active contract: Gauntlet USDC Prime, about $297.9M, 4.33% net
  APY, no performance fee, against Steakhouse $90.9M at 3.23% after 25%.
  Comparison tool speaks both rates and fees.
- Open proposition (docs/ADD-YOUR-POOL.md): user savings pools answering
  ERC-4626 go live immediately through a generic adapter with verification
  tiers; circles register contract-verified as adapter-pending until their
  adapter is verified. Registration form and API implement both doors;
  verified end to end with a test registration reaching live-generic tier.
- 20 tests passing.

## Milestone: judge-ready release candidate v0.2.0 (14 Dec late)

Wilfred: build until the next milestone, 70% of tokens used. Milestone
defined as judge-ready release candidate, local only:

- Agent earnings and best-rate intent with amount parsing and comparison,
  add-pool intent explaining both registry doors, distinctive first-name
  matching fixed (Steakhouse/Gauntlet).
- UI pool cards show net APY, utilisation, borrower rate, health verdict,
  flags and curator fee; hero copy updated to pools plus circles.
- Hardening: registration rate limit, duplicate contract guard,
  timing-safe judge token comparison.
- Demo rehearsal script (npm run rehearse) runs the nine demo questions
  against live reads and writes docs/DEMO-REHEARSAL.md. Transcript checked:
  Gauntlet leads trending, earnings maths correct, health spoken, safety
  refusal intact.
- Devpost and demo script updated to the three-part story. Version 0.2.0.
- 23 tests passing. Screenshots refreshed. Still not deployed or pushed:
  deployment, public repo and live call remain the post-refresh milestone,
  gated on Wilfred's Twilio steps and explicit go-ahead.

## Multi-page + Vercel live (15 Dec, Wilfred's ask)

- Restructured from SPA to separate pages with a menu: landing (index),
  app (call simulator + recent calls), trending, registry (pools and
  circles), how it works, register. Shared styles.css and app.js.
- Vercel serverless API functions (api/*.js) reuse the same adapters and
  agent, so pages read live chain data on Vercel. Voice WebSocket still
  needs the long-lived host; Vercel cannot hold a call open.
- Deployed to Wilfred's Vercel (0xacebit, hobby) as project circle-hotline
  prj_qgFd8tAL9Qwfcmp2aqYqHcVm1yAo, deployment dpl_CKA6WNeVLAEQTmeEjxXeVprbAWtR
  READY, SSO protection off, short URL https://circle-hotline.vercel.app
  verified: all six pages 200, /api/health ok, live earnings answer
  (Gauntlet 4.90% at that read). Registry persistence on Vercel is
  ephemeral (/tmp); durable registry stays with the voice host volume.
