// SPDX-License-Identifier: AGPL-3.0-only
import type {ReactNode} from 'react';
import type {StyleProp,ViewStyle} from 'react-native';
import type {SheetStop} from '../core/sheetGesture';

export interface ExploreSheetProps {
  children:ReactNode;
  style:StyleProp<ViewStyle>;
  screen:string;
  stop:SheetStop;
  target?:number;
  full:number;
  preferred:number;
  minimum:number;
  grabHeight:number;
  allowPull:boolean;
  tracking:boolean;
  disabled:boolean;
  onBegin():void;
  onSettle(stop:SheetStop):void;
}
