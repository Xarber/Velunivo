// SPDX-License-Identifier: AGPL-3.0-only
type Movement = {type: string; originalEvent?: Pick<Event, 'type'>};

/** Report each real input once, rather than every frame of its camera animation. */
export function webMapGesture(onInput: () => void) {
  const handled = new WeakSet<Pick<Event, 'type'>>();
  return ({type, originalEvent: input}: Movement) => {
    if (!input || handled.has(input)) return;
    if (input.type === 'resize' || input.type === 'orientationchange') return;
    // MapLibre carries the release event through inertial movement. Even a
    // new Follow tap can interrupt it, emitting the old gesture's final frame.
    // Keep distinct starts, including double-tap and box zoom on release.
    if (type !== 'movestart' && /^(mouse|pointer)up$|^(touchend|touchcancel|pointercancel)$/.test(input.type)) return;
    handled.add(input);
    onInput();
  };
}
