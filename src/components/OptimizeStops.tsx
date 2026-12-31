// SPDX-License-Identifier: AGPL-3.0-only
import React,{useLayoutEffect,useRef,useState} from 'react';
import {View} from 'react-native';
import type {RouteStop} from '../core/itinerary';
import {routePreferences,type RoutePreferences} from '../core/routePreferences';
import type {TravelMode} from '../core/stopOrder';
import type {Coord,Profile} from '../core/types';
import {t} from '../i18n/core';
import {optimizeStops} from '../services/api';
import {InlineAction} from './InsetRows';
import Text from './LocalizedText';
import MotionView from './MotionView';
import {Button,usePalette} from './ui';

interface Props {
  stops:RouteStop[];
  profile:Profile;
  options:RoutePreferences;
  disabled:boolean;
  pending:boolean;
  endpoints():Promise<[Coord,Coord]>;
  onBusy(busy:boolean):void;
  onChange(stops:RouteStop[],mode?:TravelMode):void;
}

type Outcome={forStops:RouteStop[];message:string;undo?:RouteStop[]};

export default function OptimizeStops({stops,profile,options,disabled,pending,endpoints,onBusy,onChange}:Props) {
  const p=usePalette();
  const [expanded,setExpanded]=useState(false);
  const [result,setResult]=useState<Outcome>();
  const [working,setWorking]=useState<{stops:RouteStop[];mode:TravelMode}>();
  const request=useRef<AbortController|null>(null);
  const current=result?.forStops===stops ? result : undefined;
  const mode=pending && working?.stops===stops && !disabled ? working.mode : undefined;
  // Changing any point, dismissing the planner or starting a drag invalidates the response.
  useLayoutEffect(()=>()=> {
    if (request.current) {
      request.current.abort();
      request.current=null;
      onBusy(false);
    }
  },[stops,disabled,onBusy]);

  async function optimize(kind:TravelMode) {
    if(disabled || request.current) return;
    if(stops.some(s=>!s.coordinate.every(Number.isFinite))) {
      setResult({forStops:stops,message:'Choose a location for every stop.'});
      return;
    }
    const controller=new AbortController();
    request.current=controller;
    setWorking({stops,mode:kind});
    onBusy(true);
    setResult(undefined);
    let resolved=false;
    try {
      const [start,end]=await endpoints();
      if(controller.signal.aborted) return;
      resolved=true;
      const order=await optimizeStops(start,end,stops.map(s=>s.coordinate),kind,profile,routePreferences(options),controller.signal);
      if(controller.signal.aborted) return;
      if(order) {
        const next=order.map(i=>({label:stops[i].label,coordinate:stops[i].coordinate}));
        onChange(next,kind);
        setResult({forStops:next,message:'Stops reordered by estimated travel time.',undo:stops});
      } else {
        setResult({forStops:stops,message:'Stops are already in the fastest estimated order.'});
      }
    } catch {
      if(!controller.signal.aborted) setResult({forStops:stops,message:resolved?
        'Couldn’t compare travel times. Your stop order is unchanged.':'Choose a start and destination with valid locations.'});
    } finally {
      if(request.current===controller) {
        request.current=null;
        setWorking(undefined);
        onBusy(false);
      }
    }
  }

  return <>
    <InlineAction title={t('Optimize stops')} icon="shuffle-outline" expanded={expanded}
      disabled={disabled || !!mode} onPress={()=>setExpanded(v=>!v)}/>
    {expanded && <MotionView style={{gap:8,padding:10,marginBottom:10,borderRadius:14,backgroundColor:p.card}}>
      <Text style={{fontSize:14,color:p.muted}}>{t('Find the fastest order. Start and destination stay fixed.')}</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
        {(['bike','car'] as const).map(kind=><View key={kind} style={{flexGrow:1,flexBasis:120}}>
          <Button title={t(kind==='bike'?'Bicycle':'Car')} icon={kind==='bike'?'bicycle-outline':'car-outline'}
            secondary loading={mode===kind} disabled={disabled || !!mode} onPress={()=>void optimize(kind)}/>
        </View>)}
      </View>
      {!!current && <Text accessibilityLiveRegion="polite" style={{fontSize:14,color:p.text}}>{t(current.message)}</Text>}
      {!!current?.undo && <InlineAction icon="arrow-undo-outline" title={t('Undo')} disabled={disabled}
        onPress={()=>{onChange(current.undo!);setResult(undefined);}}/>}
    </MotionView>}
  </>;
}
