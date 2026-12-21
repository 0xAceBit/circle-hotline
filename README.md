# Circle Hotline

<img src="public/logo.png" alt="Circle Hotline logo" width="96">

**One phone number for every rotating savings circle on every chain.**

Ajo, susu, chama, tontine: rotating savings circles are a trillion-dollar
informal system with a billion participants, and on chain they are fragmented
across a dozen small protocols with no front door. The Circle Hotline is the
front door. A saver dials one number and talks to a voice agent that knows
what is hot right now, what a circle's pot is, whose turn is next, and when
their own turn comes. Every number is read live from the chain at request
time. The call is read-only: money never moves by voice, and the agent never
asks for a seed phrase, a private key or a wallet connection.

Built for the **Twilio Voice AI Hackathon, Track 1: The Voice AI Agent**
(submissions close 25 Jan 2027).

## What is built

- **Voice pipe**: Twilio ConversationRelay over WebSocket (`/twiml`, `/ws`).
  Twilio handles speech recognition, text to speech, interruptions and
  turn-taking; this server only exchanges text.
- **Agent brain with five tools**: `listTrendingCircles`, `getCircleStatus`,
  `getMyTurn`, `compareCircles`, `listBlockchainJobs`. OpenAI drives them
  by default with Claude as fallback; a deterministic engine with the same
  tools answers when neither key is set, so the whole flow demos with no
  keys and no spend, and a model-API hiccup never kills a phone call.
- **Blockchain job tracking**: openings from the web3.career catalogue
  (`WEB3_CAREER_API_TOKEN`; Himalayas public feed as automatic fallback)
  are recorded with first-seen times in the durable registry database, so
  "new" means genuinely new since tracking. The Blockchain jobs page at
  `/jobs` shows pay when listed, location restrictions and apply links with
  the attribution web3.career requires, and the agent reads the newest
  openings aloud on the call, naming the source.
- **Registry + adapter architecture**: one small circle interface, one
  adapter per protocol. Any circle plugs in by registering its chain,
  contract and adapter. That is the platform story, instead of a false
  claim of universal coverage.
- **First live adapter: Torntine (BNB Chain mainnet).** Reads the Stack
  vault's USDC and USDT balances and confirms the circle factory contract,
  with block number and timestamp attached to every read.
- **Two active contracts, compared honestly: Steakhouse USDC and Gauntlet
  USDC Prime on Morpho (Base mainnet).** Gauntlet verified 14 Dec 2026 at
  about $297.9M, 4.33% net APY, no performance fee, against Steakhouse at
  $90.9M, 3.23% net after a 25% fee. The call covers the borrower side
  too: weighted borrower rate (about 4.88%), utilisation (about 89%),
  market liquidity, top collateral concentration (cbBTC about 83% for
  Steakhouse) and a stated health verdict with flags. Borrower headcount
  is not exposed by Morpho's API, so borrowed amounts are spoken, never a
  count. Open registration proposition in `docs/ADD-YOUR-POOL.md`: ERC-4626
  savings pools go live immediately through a generic adapter; circles
  register with contract verification and join adapter-pending until their
  protocol adapter is verified.
- **Active-pool anchor: Steakhouse USDC on Morpho (Base mainnet).** The
  rotating-savings field is real but tiny, so the hotline also reads a
  genuinely active savings pool: the Morpho ERC-4626 vault
  `0xbeeF010f9cb27031ad51e3333f9aF9C6B1228183`, verified 14 Dec 2026 at
  $90,944,622 totalAssets with 40 events in the preceding 1,000 blocks.
  The adapter reads totalAssets, share price and recent deposit/withdrawal
  activity live, and the agent labels it a savings pool, not a circle.
  Live measured entries always rank ahead of preview entries.
- **Second live circle adapter: Starosca (Base Sepolia testnet).** Verified from
  the Chainlink project page and the official frontend, then on chain: pool
  clones are 45-byte EIP-1167 proxies, `factory()` and `usdc()` resolve from
  a pool, the factory answers `getPoolCount()` and `allPools(uint256)`, and
  pool `config()` decodes to figures matching the frontend exactly. The
  adapter reads every pool's participants, month, status and testnet USDC
  balance live, and the agent labels the amounts testnet out loud.
- **Persistent registry with adapter verification**: registrations are
  stored atomically and reloaded on boot; a circle claiming `live` whose
  contract cannot be proven on the claimed chain is stored as
  `adapter-pending` instead.
- **Production voice hardening**: Twilio signature validation on the
  webhook, a token-gated judge outbound-call trigger, a masked call-session
  log, `/api/ready` readiness checklist, Docker and Render deployment pack
  (`docs/DEPLOY.md`), demo script and Devpost draft in `docs/`.
- **Trending, measured not assumed**: pot size, contributions this round,
  new joins in 7 days, round-fill speed and total volume, weighted and
  normalised, with a per-circle score breakdown so "why is this first?"
  always has an answer.
- **A web front door** at `/`: live call simulator running the same brain
  as the phone line, trending with receipts, the registry, the architecture,
  and a registration form that validates the interface shape.
- **Honesty rules enforced in code and tests**: preview registry entries are
  labelled on every surface and spoken as preview; unknown values stay
  `null` and are spoken as unknown; a failed live read degrades to "I will
  not guess" instead of an invented pot.

## Design direction

The interface takes its cue from the strongest Framer marketplace templates
for this category, checked 14 Dec 2026: LEDGR Money (dark, premium fintech,
live dashboard hero, calm motion) for sophistication and BlockPool (fintech
+ Web3, pooling motif) for theme. The result is original code in that
register: ink-green and cream editorial type, a lime signal colour, bento
data cards, and the call itself as the hero. No template assets are copied.

## Run it

```bash
npm install
npm start          # http://localhost:3000
npm test           # node:test suite, no keys needed
```

Optional environment (see `.env.example`): `ANTHROPIC_API_KEY` +
`ANTHROPIC_MODEL` for the Claude engine, `PUBLIC_HOST` for the deployed
hostname used in TwiML, `BSC_RPC_URL` / `BASE_SEPOLIA_RPC_URL` to override
the public RPC defaults.

## API

| Route | What it does |
|---|---|
| `GET /` | Web front door with live call simulator |
| `GET /api/health` | Service, circle count, active engine |
| `GET /api/circles` | Registry, live-enriched |
| `GET /api/circles/:id` | One circle, live-enriched |
| `GET /api/trending` | Ranking with weights, signals and explanation |
| `GET /api/jobs` | Tracked blockchain job openings, source named |
| `POST /api/ask` | `{ text, history? }` → agent reply (same brain as voice) |
| `POST /api/register` | Verifies the contract on chain, persists the circle (201) |
| `GET /api/ready` | Readiness checklist: what is still missing for a live call |
| `GET /api/calls` | Recent call sessions, numbers masked |
| `POST /api/call-me` | Token-gated judge trigger: outbound call into the agent |
| `POST /twiml` | Twilio voice webhook → ConversationRelay |
| `POST /api/auth/magic` · `GET /auth/verify` · `GET /api/auth/me` | Member accounts by emailed magic link (Brevo, BREVO_API_KEY + MAIL_FROM env). Requesting a link never signs anyone in. Browsing is public; sign-in appears only at moments of value (register a pool, save a circle, set an alert). The dial-in number is returned only to signed-in members |
| `POST /api/me/saved` · `POST /api/me/alerts` | Saved circles and alerts for signed-in members |
| `WS /ws` | ConversationRelay socket |

## Going live on a real number

1. Deploy anywhere with HTTPS/WSS and set `PUBLIC_HOST`.
2. Create a Twilio account, request the hackathon $25 promo code
   (ConversationRelay is not available on trial), and buy a voice number.
3. Point the number's voice webhook at `https://<host>/twiml`.
4. Set `ANTHROPIC_API_KEY` for the Claude engine.
5. Keep the number and server up through judging (4–16 Feb 2027).

## Safety

The chain layer can only call `eth_call`, `eth_getCode` and
`eth_blockNumber`. There is no signing path anywhere in this codebase.
Joining and paying always happen in the circle's own app, by the saver,
with their own wallet.

## Roadmap

- Deploy, wire the Twilio number, live call test with interruptions.
- Next adapters, documented not faked: Solana (Poolver, BitTontine),
  Celo (ChamaVault, CeloSusu).
- Demo video under 3 minutes: live call in the first 15 seconds, one
  interruption handled, two chains, then the pitch.

## License

MIT. Built by Oodo Malachi Victor (ACE), Lagos.
