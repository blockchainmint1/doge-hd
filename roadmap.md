# Roadmap

- [x] Route 100% of DOGE traffic through NowNodes (drop Blockchair/BlockCypher/SoChain)
- [x] Wire CoinMarketCap key in for the USD price display
- [x] Update changelog + bump version (v3.3.0)
- [ ] User to publish, then retry consolidation on doge.honest.money
- [ ] If the ≈$ price doesn't show after publish, the CMC key may need re-saving for the live environment
- [x] HME Vault support (pair, balances, send by QR) — v3.5.0; needs a real Vault test send after publish

- [x] Import DOGE private keys (WIF/hex), single-address balances, local Send and Consolidate
- [x] Verify private-key validation/signatures and import/clear in the running wallet (16 tests passed; Send and Consolidate exercised with simulated coins)

- [x] Apply security audit fixes (send review, 10 DOGE/kB fee ceiling, Ledger verify path, page wording) — v3.7.0
- [x] Audit follow-ups: coin values proven against parent transactions, failed lookups stop scans, Vault spent-coin check, framing protection, dependency updates, git-history scan (nothing found) — v3.8.0
- [x] MIT licence added; basic per-visitor request limit on the relay (v3.9.0)
- [ ] Waiting on Bobby: read the privacy page; confirm the copyright name in the licence
- [x] Safe package updates after the auditor's follow-up: 79 advisories down to 40, no criticals left (v3.9.1)
- [ ] 40 advisories remain (15 high, 18 moderate, 7 low) in build tooling and Ledger packages — need new releases or a major-version jump
