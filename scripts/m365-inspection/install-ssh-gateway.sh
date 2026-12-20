#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
set -euo pipefail
if [[ "$(uname -s)" != Darwin ]]; then echo "This installer is for macOS." >&2; exit 1; fi
if [[ "$(id -u)" -eq 0 ]]; then echo "Run as the Mac owner, not with sudo." >&2; exit 1; fi
repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
account="${VELUNIVO_SSH_ACCOUNT:-velunivo-probe}"
key_file="${1:-}"
if [[ -z "$key_file" || ! -f "$key_file" ]]; then echo "Usage: $0 /path/to/friend-ed25519.pub" >&2; exit 2; fi
if ! /usr/bin/grep -Eq '^ssh-ed25519 [A-Za-z0-9+/]+={0,3}([[:space:]].*)?$' "$key_file"; then echo "Expected one OpenSSH Ed25519 public key." >&2; exit 2; fi
if [[ "$account" == "$(id -un)" || "$account" == root ]]; then echo "Refusing owner or root account." >&2; exit 2; fi
if ! /usr/bin/dscl . -read "/Users/$account" >/dev/null 2>&1; then
  echo "Missing dedicated account '$account'. Create it locally in System Settings > Users & Groups, standard (not admin), then rerun." >&2; exit 3
fi
uid="$(/usr/bin/dscl . -read "/Users/$account" UniqueID | /usr/bin/awk '{print $2}')"
if [[ ! "$uid" =~ ^[0-9]+$ || "$uid" -lt 500 ]]; then echo "Account UID is not an ordinary local user." >&2; exit 3; fi
home="$(/usr/bin/dscl . -read "/Users/$account" NFSHomeDirectory | /usr/bin/cut -d ' ' -f2-)"
if [[ -z "$home" || "$home" == /var/empty || "$home" == / ]]; then echo "Unsafe account home directory." >&2; exit 3; fi
gateway="$repo_root/scripts/m365-inspection/sshGateway.mjs"
if [[ "$gateway" == *' '* ]]; then echo "Repo path with spaces is unsupported by this forced command." >&2; exit 3; fi
command="/usr/bin/env node $gateway"
key="$(/usr/bin/tr -d '\r\n' < "$key_file")"
ssh_dir="$home/.ssh"
sudo /bin/mkdir -p "$ssh_dir"
sudo /usr/sbin/chown "$account":staff "$ssh_dir"
sudo /bin/chmod 700 "$ssh_dir"
sudo /bin/sh -c 'umask 077; printf "%s\n" "$1" > "$2"' sh "command=\"$command\",no-agent-forwarding,no-port-forwarding,no-X11-forwarding,no-pty $key" "$ssh_dir/authorized_keys"
sudo /usr/sbin/chown "$account":staff "$ssh_dir/authorized_keys"
sudo /bin/chmod 600 "$ssh_dir/authorized_keys"
echo "Installed a forced-command simulation key for $account."
echo "This does not enable Remote Login or live Bluetooth access. The owner must enable SSH and allow only this account in macOS settings."
echo "Use a trusted private network/VPN. Do not expose port 22 to the public internet."
