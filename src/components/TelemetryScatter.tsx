// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo,useState} from 'react';
import {Pressable,StyleSheet,View} from 'react-native';
import Svg,{Circle,Line,Path} from 'react-native-svg';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import type {AnalyticsPoint} from '../core/advancedTelemetry';
import {scatterPlot,type ScatterField} from '../core/scatterPlot';
import {plotHeight,plotInset} from '../core/telemetryPlot';
import {languageTag,t} from '../i18n/core';
import {chartAdjustments} from './chartAdjustments';
import Text from './LocalizedText';
import {usePalette} from './ui';

type Props={
  title:string;points:AnalyticsPoint[];xField:ScatterField;yField:ScatterField;
  xUnit:string;yUnit:string;selected:number|null;onSelect(index:number):void;yScale?:number;
};
const fieldFor=(f:ScatterField)=>f==='battery'?'batteryPercent':f==='temperature'?'batteryTemperature':f==='speedKmh'?'speed':f;

export default function TelemetryScatter(props:Props){
  const {preferences}=useBluetoothPreferences();
  if(!metricVisible(preferences,fieldFor(props.xField))||!metricVisible(preferences,fieldFor(props.yField)))return null;
  return <VisiblePlot {...props}/>;
}

function VisiblePlot({title,points,xField,yField,xUnit,yUnit,selected,onSelect,yScale=1}:Props){
  const p=usePalette(),[width,setWidth]=useState(0),locale=languageTag();
  const data=useMemo(()=>{
    const plot=scatterPlot(points,xField,yField,width,yScale);
    if(!plot)return null;
    const number=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
    const range=(min:number,max:number,unit:string)=>number.format(min)+(min===max?'':'–'+number.format(max))+' '+unit;
    const summary=range(plot.minX,plot.maxX,xUnit)+' · '+range(plot.minY,plot.maxY,yUnit);
    const time=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit'});
    return {...plot,number,time,summary};
  },[points,xField,yField,width,yScale,xUnit,yUnit,locale]);
  if(!data&&width)return null;
  const point=data?.cursor(selected);
  const last=(data?.valid.length??1)-1;
  const position=data&&selected!==null?data.position(selected):0;
  const value=point&&data?data.number.format(point.x)+' '+xUnit+' · '+data.number.format(point.y)+' '+yUnit:
    selected!==null?t('No reading'):data?.summary??'';
  const date=point?data!.time.format(point.at):'';
  function select(index:number){
    if(data)onSelect(data.valid[Math.max(0,Math.min(last,index))]);
  }
  function step(delta:number){
    if(selected===null){select(delta>0?0:last);return;}
    select(position+(!point&&delta>0?0:delta));
  }
  return <View style={[s.card,{backgroundColor:p.card}]}>
    <Text style={{color:p.text,fontSize:16,fontWeight:'600'}}>{title}</Text>
    <View style={s.labels}>
      <Text translate={false} style={[s.value,{color:p.accent}]}>{value}</Text>
      {!!date&&<Text translate={false} style={{color:p.muted}}>{date}</Text>}
    </View>
    <Pressable {...chartAdjustments(t(title),date?date+' · '+value:value,Math.min(position,last),last,step,select)}
      onLayout={({nativeEvent})=>{if(nativeEvent.layout.width>2*plotInset)setWidth(nativeEvent.layout.width);}}
      onPress={({nativeEvent:{locationX:x,locationY:y}})=>{
        if(data&&Number.isFinite(x)&&Number.isFinite(y))onSelect(data.pick(x,y));
      }} style={{height:plotHeight}}>
      {data&&<View pointerEvents="none" aria-hidden>
        <Svg height={plotHeight} width="100%">
          {[plotInset,plotHeight/2,plotHeight-plotInset].map(y=>
            <Line key={y} x1={plotInset} x2={width-plotInset} y1={y} y2={y} stroke={p.line}/>)}
          <Path d={data.path} fill="none" stroke={p.accent} strokeWidth={4.5} strokeLinecap="round" opacity={0.65}/>
          {point&&<Circle cx={point.px} cy={point.py} r={5} fill={p.card} stroke={p.accent} strokeWidth={3}/>}
        </Svg>
      </View>}
    </Pressable>
  </View>;
}
const s=StyleSheet.create({
  card:{padding:16,borderRadius:20,gap:9},
  labels:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:6},
  value:{fontWeight:'600',fontSize:15,fontVariant:['tabular-nums']},
});
