// SPDX-License-Identifier: AGPL-3.0-only
import type {ReactNode,Ref,RefObject} from 'react';
import type {ScrollView,ScrollViewProps} from 'react-native';
import type {SheetStop} from '../core/sheetGesture';

export type SheetHandle={snap(stop:SheetStop):void};
export type SheetScrollProps=Omit<ScrollViewProps,'onScroll'> & {
  ref?:Ref<ScrollView>;
  // The planner uses the last visible offset to restore keyboard position.
  offsetRef?:RefObject<number>;
};
export interface SheetBodyProps {
  children:ReactNode;
  pinned?:ReactNode;
  pinnedHeight?:number;
}
export interface ExploreSheetProps {
  ref?:Ref<SheetHandle>;
  children:ReactNode;
  screen:string;
  stop:SheetStop;
  target:number;
  full:number;
  preferred:number;
  minimum:number;
  grabHeight:number;
  allowPull:boolean;
  tracking:boolean;
  disabled:boolean;
  frame:{
    floating:boolean;
    left:number;
    width:number;
    screenWidth:number;
    top:number;
    // Gap above the host's lower edge. The host already excludes any tab bar.
    bottom:number;
    // Extend only the full-height background into the area outside that host.
    insetBottom:number;
  };
  onBegin():void;
  onSettle(stop:SheetStop):void;
}
