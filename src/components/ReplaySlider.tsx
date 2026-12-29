// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import Slider from '@react-native-community/slider';
import {replayTime} from '../core/playback';
import {t} from '../i18n/core';
import {usePalette} from './ui';

export type SliderProps={elapsed:number;duration:number;start():void;seek(at:number):void};
export default function ReplaySlider({elapsed,duration,start,seek}:SliderProps) {
  const p=usePalette();
  return <Slider tapToSeek={duration>0} accessibilityLabel={t('Replay timeline')}
    accessibilityValue={{min:0,max:Math.round(duration/1000),now:Math.round(elapsed/1000),text:replayTime(elapsed)}}
    minimumValue={0} maximumValue={Math.max(1,duration)} value={elapsed} disabled={duration<=0}
    minimumTrackTintColor={p.accent} maximumTrackTintColor={p.line} thumbTintColor={p.accent}
    onSlidingStart={start} onSlidingComplete={seek} style={{width:'100%',height:44}}/>;
}
