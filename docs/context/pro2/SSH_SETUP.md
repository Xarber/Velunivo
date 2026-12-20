# Restricted SSH handoff for Pro 2 work

## Current supported scope

The local inspection page contains fixed authenticated reads plus an experimental single-request SHFW UART path for raw reads and settings writes. It reuses the repository's Xiaomi authentication and pairs through the browser's physical device picker. On this Pro 2, writes for two timers, the three profile Always-on bits and the active-profile selector changed state and were restored by independent full readback; write replies timed out, so acknowledgement behavior remains unresolved. The separate SSH gateway remains simulation-only and has no BLE relay. It cannot pair, alter scooter settings, access authentication material, or run arbitrary shell commands.

## Friend's key

The friend creates an Ed25519 keypair on their own computer and sends the owner only the `.pub` file. The private key stays with the friend and is protected by a passphrase. The public key is not a secret, but it should be sent through a trusted channel. Never share the owner's Mac password, Apple ID, SSH private key, BLE pairing secret, or Claude credentials.

## Owner setup

1. Make a separate standard macOS user named `velunivo-probe` in System Settings → Users & Groups. Do not make it an administrator. This manual step is needed because macOS local account creation needs owner authentication and should not be automated from a repository script.
2. From the clean handoff checkout, run `scripts/m365-inspection/install-ssh-gateway.sh /path/to/friend-key.pub` as the owner. It validates an Ed25519 public key and installs it with an SSH forced command and forwarding/PTY disabled.
3. If SSH access is desired, the owner separately enables Remote Login in System Settings and allows only `velunivo-probe`. This installer does not change `sshd`, firewall, router, VPN, or Remote Login state.
4. Keep the Mac reachable only on a trusted private network or VPN. Do not port-forward SSH from the internet. Disable Remote Login and remove the dedicated account/key when collaboration ends.
5. Before sharing connection details, validate the key restriction from a second device. A normal SSH shell request must fail or enter only the gateway, while JSON-lines simulation requests return redacted simulation results.

The script needs administrator authentication only to write SSH files owned by the dedicated account. It never reads or installs the friend's private key. It refuses to enable live BLE access. Node must be installed and available to `/usr/bin/env` for the forced command.

## Gateway protocol

SSH's forced command invokes `scripts/m365-inspection/sshGateway.mjs`. It accepts one JSON object per line, bounded to 4096 characters. Supported IDs are `help`, `status`, `simulate-profile` (values 1–3), `simulate-mode` (0–2), and `simulate-timeout` (normal 0–30, locked 0–300 in steps of ten). Each response labels its provenance as simulation and reports `writesSent: 0`. Arbitrary register numbers, BLE frames, commands, shell input, firmware operations, and live writes are rejected or unavailable.

Example request:

```json
{"command":"simulate-mode","value":2}
```

The user's requested raw path is currently only local: one direct authenticated request from the inspection page after explicit consent, no automatic retry, accepted SHFW UART opcodes 0x31 and 0x32 only. Firmware-transfer access and other GATT characteristics are not exposed. The physical UI approval/notification bridge and SSH-to-browser relay are not implemented. Remote simulation requests must not be presented as physical owner consent. Friend's changes arrive through the shared Git branch and require review before installation; the SSH key must not grant write access to the trusted installed wrapper.

## Live BLE is a separate future task

Do not grant SSH user access to the owner's logged-in account. Do not expose a Web Bluetooth browser session through SSH. A live runner must be designed as a separate narrow local service with its own supported BLE transport, secure pairing storage, fixed operation identifiers, fresh baseline and stationary checks, owner approval through a local UI, serialization/cancellation, recovery logging, and verified before/after state. No arbitrary commands or pairing secrets may cross SSH. The Mac must be physically near the scooter; SSH only transports requests/results.
