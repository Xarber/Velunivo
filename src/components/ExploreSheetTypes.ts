// SPDX-License-Identifier: AGPL-3.0-only
import type {ReactNode,Ref} from 'react';
import type {SheetStop} from '../core/sheetGesture';

export type SheetHandle={snap(stop:SheetStop):void};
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
    bottom:number;
    insetBottom:number;
  };
  onBegin():void;
  onSettle(stop:SheetStop):void;
}
