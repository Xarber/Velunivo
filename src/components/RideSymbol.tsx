// SPDX-License-Identifier: AGPL-3.0-only
// Unmodified Material Design Icons paths, see docs/licenses/Pictogrammers.txt
// and docs/licenses/Apache-2.0.txt. Regenerate with scripts/ride-symbols.mjs.
import React from 'react';
import Svg, {Path} from 'react-native-svg';
import paths from './rideSymbolPaths.json';

export type RideSymbolName = keyof typeof paths;

/** Supplemental icon. Its surrounding control owns the accessible name. */
export default React.memo(function RideSymbol({name, size, color}: {
  name: RideSymbolName; size: number; color: string;
}) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden pointerEvents="none">
    <Path d={paths[name]} fill={color}/>
  </Svg>;
});
