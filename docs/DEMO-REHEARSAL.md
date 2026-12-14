# Demo rehearsal transcript

Generated 2026-12-14T21:05:32.524Z against http://127.0.0.1:3107 with live chain reads.
If a line here sounds wrong, fix the agent before recording, not the script.

## Caller: What is hot right now?

Agent (deterministic): Here is what is moving. 1. Gauntlet USDC Prime Pool on Base (live savings pool), pot $297,928,870.09, score 0.424. 2. Steakhouse USDC Pool on Base (live savings pool), pot $90,944,846.52, score 0.376. 3. Torntine on BNB Chain, pot $1.4, score 0.013. Gauntlet USDC Prime Pool ranks first, driven by the largest pot. Live measured entries rank ahead of preview entries. It leads Steakhouse USDC Pool, Torntine, Starosca, Nairobi Chama Circle, Accra Susu Circle, Lagos Ajo Circle. Which one do you want to hear about?

## Caller: Show me an active pool with real activity

Agent (deterministic): Steakhouse USDC Pool is an active savings pool on Base mainnet, run through Morpho. It is not a rotating circle; it is the live pool this hotline anchors on so you can hear real activity. Right now it holds $90,944,846.52 in USDC, read live from the vault contract. One share is worth about 1.1109 USDC. Depositors currently earn about 3.23 percent net APY, paid from borrower interest. At that rate, 1,000 USDC left for a year would earn roughly 32 USDC. The rate moves and is not guaranteed. On the borrower side, it supplies 4 lending markets. Borrowers there pay about 4.88 percent, and utilisation is about 89 percent, meaning most supplied USDC is actually lent out, with about $135,108,965.05 of liquidity still available in those markets. Health check: healthy, with concentration to watch. Its largest collateral is cbBTC at about 83 percent of allocations, and I flag this: concentrated: 83 percent in cbBTC collateral. That is a live read, not a guarantee. The curator takes a 25 percent performance fee, already reflected in the net rate. Want me to compare it with a savings circle, or explain how depositing works off the call?

## Caller: What would 5000 USDC earn in the best pool?

Agent (deterministic): Gauntlet USDC Prime Pool currently pays about 4.32 percent net APY. On $5,000 left for a year at that rate, that is roughly $216.23 earned, before any change in the rate, which is not guaranteed. For comparison, Steakhouse USDC Pool pays about 3.23 percent, roughly $161.32 on the same amount. Depositing happens off the call, in the pool's own app.

## Caller: Is the Steakhouse pool healthy? What do borrowers pay?

Agent (deterministic): Steakhouse USDC Pool is an active savings pool on Base mainnet, run through Morpho. It is not a rotating circle; it is the live pool this hotline anchors on so you can hear real activity. Right now it holds $90,944,846.52 in USDC, read live from the vault contract. One share is worth about 1.1109 USDC. Depositors currently earn about 3.23 percent net APY, paid from borrower interest. At that rate, 1,000 USDC left for a year would earn roughly 32 USDC. The rate moves and is not guaranteed. On the borrower side, it supplies 4 lending markets. Borrowers there pay about 4.88 percent, and utilisation is about 89 percent, meaning most supplied USDC is actually lent out, with about $135,108,965.05 of liquidity still available in those markets. Health check: healthy, with concentration to watch. Its largest collateral is cbBTC at about 83 percent of allocations, and I flag this: concentrated: 83 percent in cbBTC collateral. That is a live read, not a guarantee. The curator takes a 25 percent performance fee, already reflected in the net rate. Want me to compare it with a savings circle, or explain how depositing works off the call?

## Caller: Compare Steakhouse USDC Pool and Gauntlet USDC Prime Pool

Agent (deterministic): Steakhouse USDC Pool on Base: pot $90,944,846.52, net APY about 3.23 percent after a 25 percent performance fee, trending score 0.376. Gauntlet USDC Prime Pool on Base: pot $297,928,870.09, net APY about 4.32 percent after a 0 percent performance fee, trending score 0.424. Want the full story on either one?

## Caller: Tell me about Torntine

Agent (deterministic): Torntine is on BNB Chain, and it is live. Its pot right now is $1.4. That is 0.4 USDC and 1 USDT in the vault, read live from the chain. Want me to compare it with another circle, or explain how joining works?

## Caller: Tell me about Starosca

Agent (deterministic): Starosca is on Base Sepolia, and it is live. Its pot right now is $0. Each member puts in 100 testnet USDC per round. A round lasts about 30 days. It runs 4 pools on testnet, read live from its factory contract, so those are testnet dollars, not real ones. No one has joined its pools yet, which is exactly the kind of thing this hotline exists to surface honestly. Want me to compare it with another circle, or explain how joining works?

## Caller: How do I add my pool or circle contract?

Agent (deterministic): Two doors in. If you run a savings pool that answers ERC-4626, register it on the web front door and it goes live immediately through the generic adapter, size read from chain on every call. If you run a savings circle, register its contract and it joins verified but adapter-pending until your protocol adapter is checked, because circles have no common standard. Either way your savers get a number that answers with live numbers, and joining still happens in your own app.

## Caller: Can I pay in on this call?

Agent (deterministic): This hotline is read-only, so money never moves on a call, and I will never ask for a seed phrase, a private key or a password. I can read a circle's live state and explain the joining step, which you then do in the circle's own app.
