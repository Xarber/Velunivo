// SPDX-License-Identifier: AGPL-3.0-only
import type {RefObject} from 'react';
import type {View} from 'react-native';
import type {SharedValue} from 'react-native-reanimated';

export type WeatherSize = { width:number; height:number };
export type WeatherGlassProps = {
  compact:WeatherSize;
  panel:WeatherSize;
  expanded:boolean;
  progress:SharedValue<number>;
  reduced:boolean;
  blurTarget:RefObject<View|null>;
};
export const weatherTiming={
  enter:250, exit:200, fade:150,
  curve:[.77,0,.175,1] as const,
  pillRadius:19, panelRadius:26,
};
