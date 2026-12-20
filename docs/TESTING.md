# Verification
Use Node 24, npm ci, npm run lint, npm run typecheck, npm test and python3 -m unittest discover -s tests -p 'test_*.py'. Run node scripts/validate-uads.mjs for structural checks. See [inspection](M365_INSPECTION.md) for the separate, stationary Pro 2 procedure. Fixtures must not open real BLE sessions. Never substitute captured data for a new physical check.
