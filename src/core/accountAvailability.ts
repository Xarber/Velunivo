// SPDX-License-Identifier: AGPL-3.0-only
import type {AccountStatus} from '../services/accountSync';

type Handoff = 'idle' | 'pending' | 'connected' | 'expired';
type Callbacks = {
  available(): boolean;
  pickup(): Promise<Handoff>;
  read(): Promise<AccountStatus>;
  onHandoff(result: Handoff): void;
  onStatus(status: AccountStatus): void;
  onFailure(): void;
};

/**
 * One checker per focused account screen. An idle account never needs to
 * inspect secure storage on a timer. The browser handoff is the only poll.
 * A failed check is recoverable without clearing credentials or the verifier.
 */
export function accountAvailability(callbacks: Callbacks) {
  let focused = true;
  let checking = false;
  let waiting = false;

  async function check(pollOnly = false) {
    if (!focused || checking || (pollOnly && !waiting) || !callbacks.available()) return;
    checking = true;
    try {
      const result = await callbacks.pickup();
      if (!focused) return;
      waiting = result === 'pending';
      callbacks.onHandoff(result);
      if (pollOnly && (waiting || result === 'idle')) return;
      const status = await callbacks.read();
      if (!focused) return;
      if (typeof status?.enabled !== 'boolean' || typeof status.signedIn !== 'boolean') {
        callbacks.onFailure();
        return;
      }
      callbacks.onStatus(status);
    } catch {
      // Only a pending browser handoff may keep polling. Other failures wait
      // for an explicit retry or a new focus/foreground event.
      if (focused) callbacks.onFailure();
    } finally {
      checking = false;
    }
  }

  return {
    check,
    setPending(value: boolean) { waiting = value; },
    dispose() { focused = false; },
  };
}
