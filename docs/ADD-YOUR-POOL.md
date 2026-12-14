# Bring your pool or circle to the hotline

The proposition: your savers already trust a phone number more than an app.
Register your contract once and the Circle Hotline answers for it with live
numbers, read from chain during every call. You keep your app, your
contracts and your users. The hotline is the voice front door.

## Door one: savings pools go live immediately

If your pool is an ERC-4626 vault (totalAssets, totalSupply, asset,
decimals) on Base, BNB Chain, Celo or Base Sepolia, registration verifies
the contract on chain, probes the ERC-4626 surface, and you are live
through the generic adapter with no bespoke code. Dollar size is spoken
only when the asset is a known USD stablecoin on that chain; anything else
stays in raw units rather than guessed.

Protocol-specific reads (net APY, borrower rates, utilisation, health)
come from a bespoke adapter, the way the Morpho vaults do it. That is the
upgrade path, not the entry ticket.

## Door two: savings circles register, then get verified

Circles have no common standard, so a circle registration verifies the
contract exists on the claimed chain and lists you as adapter-pending.
Live reads (members, pot, round, next recipient) start when your protocol
adapter is written and verified against your contracts, the way Torntine
and Starosca were. Until then the agent says exactly that. Preview entries
are always labelled preview.

## Verification tiers, spoken honestly

1. **Live, bespoke adapter**: full reads, rates and health where the
   protocol exposes them.
2. **Live, generic ERC-4626**: size and share movement, labelled generic.
3. **Verified contract, adapter pending**: listed, not yet read live.
4. **Preview**: illustrative, always labelled, never ranked above live.

## What it costs and earns, honestly

Calls cost roughly $0.08 per minute all-in at Twilio list prices
(ConversationRelay plus voice), so a two-minute call is about 16 cents
before model costs. That only makes economic sense if the call retains or
converts a saver worth more than that, which is why the registry is open:
each added pool or circle brings its own callers, and the number gets more
valuable as the registry grows. Depositing and joining always happen in
your app, never on the call. Money never moves by voice.
