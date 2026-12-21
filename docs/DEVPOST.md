# Devpost submission draft

## Title
Circle Hotline: one phone number for every savings circle on every chain

## Tagline
Dial in and talk to an agent that reads live rotating savings circle state
from BNB Chain and Base Sepolia. No app, no wallet, no seed phrase, ever.

## Inspiration
Rotating savings circles (ajo, susu, chama, tontine, arisan) move roughly a
trillion dollars a year for billions of people, mostly off any app. On chain
they exist as a dozen small protocols with no front door. The savers who run
them can call a phone number long before they install a wallet app, so the
front door should be a voice agent.

## What it does
A caller dials one Twilio number and asks: what circles are hot right now,
what is a circle's pot, whose turn is next, when does my turn come, how do
two circles compare. Every number is read live from chain during the call:
Torntine's vault balances on BNB Chain mainnet, Starosca's factory,
pools, participants and testnet pot on Base Sepolia, and two active
Morpho savings pools on Base mainnet (Gauntlet USDC Prime, about $298
million at 4.33% net APY with no performance fee; Steakhouse USDC, about
$91 million at 3.23% net after a 25% fee), labelled honestly as savings
pools rather than rotating circles. For pools the call also covers the
borrower side: weighted borrower rate, utilisation, market liquidity,
collateral concentration and a stated health verdict. Any ERC-4626 pool
can register and go live immediately through a generic adapter; circles
register contract-verified and join adapter-pending until their adapter
is verified. Trending is measured
(pot, contributions, joins, round-fill speed, volume) with a published
weighting and a spoken explanation. Preview registry entries are labelled
preview on every surface, including out loud. Unknown values are spoken as
unknown. The call is read-only; joining and paying happen in each circle's
own app. The same call also tracks blockchain job openings: ask "what
blockchain jobs are open?" and the agent reads the newest listings aloud
(title, company, pay when listed, location restrictions stated honestly,
source named) from the web3.career catalogue, with Himalayas as automatic
fallback. Openings are recorded with first-seen times in the same durable
database as the registry, so "new" means genuinely new since tracking, and
the Blockchain jobs page carries the apply links.

## How we built it
Twilio ConversationRelay for speech, interruptions and turn-taking; a Node
WebSocket server; an LLM engine (OpenAI by default, Claude fallback) with
five tools (listTrendingCircles, getCircleStatus, getMyTurn,
compareCircles, listBlockchainJobs) and a deterministic fallback
engine with the same tools so a model hiccup never kills a call; a registry
plus adapter architecture (one circle interface, one adapter per protocol,
contract-existence verification before anything is spoken as live); minimal
JSON-RPC chain reads with no signing path anywhere in the codebase; a web
front door running the same brain as the phone line.

## Challenges
There is no universal standard for savings circles on chain, so claiming
universal coverage would be false. The registry and adapter model is the
honest answer, and verifying a second protocol's contracts from its factory
clone pattern, then reading its pools live, proved the model is not a
single-project trick. Keeping the agent honest was the other challenge:
nulls stay null, failed reads degrade to "I will not guess", and testnet
amounts are labelled testnet in speech.

## Accomplishments
Four live adapters on three chains, borrower and health reads, an open
registry with verification tiers backed by durable Postgres storage that
survives redeploys, blockchain job tracking read aloud on the call, a
measured trending ranking that explains itself, barge-in handled by
ConversationRelay, signature-validated webhooks, a token-gated judge call
trigger, and a test suite covering the agent's safety refusal.

## What we learned
Voice is the right interface for informal finance, and honesty is a feature
callers can hear: an agent that says "that read just failed, so I will not
guess" earns more trust than one that always has a number.

## What's next
More adapters (Solana and Celo circles are documented as next), a mainnet
second protocol so both live circle reads carry real value, and a callback
model so savers in countries without a local number are not paying
international rates to reach the hotline.

## Testing instructions for judges
Call [NUMBER - put the real number only in Devpost's private testing
instructions field, never in this public repo or on the public site].
Signed-in members also see the number in the app as a member benefit.
Or use the hosted trigger in the private instructions to receive a call.
The web front door at https://circle-hotline.onrender.com runs the same
agent if you prefer to type, and the Blockchain jobs page there shows
the tracked openings the agent reads on the call. Browsing needs no
account; a free account is only asked for when registering a pool,
saving a circle or setting an alert.
