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
- [ ] Audit follow-ups waiting on Bobby: pick a licence, confirm the privacy page wording, decide on framing protection / security headers
- [ ] Audit follow-ups (lower priority): check each coin's value against its parent transaction before local signing; treat failed balance lookups as errors in deep scans; Vault signed-tx check should confirm which coins are spent; dependency advisories; stale .lovable/plan.md and template names
