# Verification
Use Node 24, npm ci, npm run lint, npm run typecheck, npm test and python3 -m unittest discover -s tests -p 'test_*.py'. Run node scripts/validate-uads.mjs for structural checks. See [inspection](M365_INSPECTION.md) for the separate, stationary Pro 2 procedure. Fixtures must not open real BLE sessions. Never substitute captured data for a new physical check.

## 2.9.0 candidate

Use the focused coverage command in [.github/workflows/check.yml](../.github/workflows/check.yml) for the controls, account and positioning logic. Run both `npm test` and the Python suite on a clean checkout before starting an artifact build. The Python release fixtures require `hashlib.file_digest` (Python 3.11+). See [scope, results and remaining device checks](reports/compliance/2.9.0.md). Verify the direct native downloads independently of the web bundle. Never test a proximity lock on a moving scooter.
