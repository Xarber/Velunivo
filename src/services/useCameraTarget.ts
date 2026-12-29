// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
import {useIsFocused} from 'expo-router';
import type {CameraTarget} from '../core/camera';
import {cameraSchedule} from '../core/cameraSchedule';
import type {Coord} from '../core/types';
import {useReducedMotion} from '../components/WebMotion';
import {useForeground} from './useForeground';

export function useCameraTarget(position:Coord|undefined,heading:number,enabled:boolean,mode:string,recording=false) {
  const [target,setTarget]=useState<CameraTarget|null>(null);
  const [camera]=useState(()=>cameraSchedule(setTarget));
  const reduced=useReducedMotion(),focused=useIsFocused(),foreground=useForeground();
  const active=enabled&&focused&&foreground;
  useEffect(()=>()=>camera.reset(),[camera]);
  useEffect(()=>{
    camera.update(active&&position?{position,heading}:null,mode,recording,reduced);
  },[active,camera,heading,mode,position,recording,reduced]);
  return active&&position?target:null;
}
