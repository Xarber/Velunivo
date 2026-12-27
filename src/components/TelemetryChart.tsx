// SPDX-License-Identifier: AGPL-3.0-only
import React,{useMemo,useState} from 'react';
import {Platform,Pressable,StyleSheet,View} from 'react-native';
import Svg,{Circle,Line,Path} from 'react-native-svg';
import {plotHeight,plotInset,telemetryPlot,type ChartField,type ChartPoint} from '../core/telemetryPlot';
import {languageTag,t} from '../i18n/core';
import Text from './LocalizedText';
import {usePalette} from './ui';

type Props={
  title:string;points:ChartPoint[];field:ChartField;unit:string;selected:number|null;
  onSelect(index:number):void;scale?:number;maxGap?:number;
};
const axisStyle=(from:number,to:number):Intl.DateTimeFormatOptions=>{
  const a=new Date(from),b=new Date(to);
  if(a.toDateString()===b.toDateString())return {hour:'2-digit',minute:'2-digit',second:to-from<120000?'2-digit':undefined};
  return {day:'numeric',month:'short',year:a.getFullYear()===b.getFullYear()?undefined:'2-digit'};
};

export default function TelemetryChart({title,points,field,unit,selected,onSelect,scale=1,maxGap=15000}:Props){
  const p=usePalette(),[width,setWidth]=useState(0);
  const locale=languageTag();
  const supported=useMemo(()=>{
    let count=0;
    for(const point of points)if(Number.isFinite(point.at)&&Number.isFinite(point[field])&&++count===2)return true;
    return false;
  },[points,field]);
  const data=useMemo(()=>{
    const plot=telemetryPlot(points,field,width,scale,maxGap);
    if(!plot)return null;
    const axis=new Intl.DateTimeFormat(locale,axisStyle(plot.from,plot.to));
    const format=new Intl.NumberFormat(locale,{maximumFractionDigits:plot.max-plot.min<1?2:1});
    const range=format.format(plot.min)+(plot.min===plot.max?'':'–'+format.format(plot.max));
    const date=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',
      second:maxGap===Infinity?undefined:'2-digit',year:maxGap===Infinity?'numeric':undefined});
    return {...plot,range,format,date,start:axis.format(plot.from),end:axis.format(plot.to)};
  },[points,field,width,scale,maxGap,locale]);
  // Use the actual card width including split-screen and tablet constraints.
  if(!supported||(width&&!data))return null;
  const position=data?.cursor(selected);
  const value=position ? position.value===undefined?t('No reading'):data!.format.format(position.value)+' '+unit
    : data?data.range+' '+unit:'';
  const date=position?data!.date.format(position.at):'';
  const current=position?.position??0;
  const last=(data?.valid.length??1)-1;
  function select(index:number){
    if(data)onSelect(data.valid[Math.max(0,Math.min(last,index))]);
  }
  function step(delta:number){
    if(!position){select(delta>0?0:last);return;}
    if(data&&position.value===undefined){
      const offset=points[data.valid[current]].at-position.at;
      if(offset*delta>0){select(current);return;}
    }
    select(current+delta);
  }
  const web=Platform.OS==='web'?{
    tabIndex:0 as const,'aria-valuemin':1,'aria-valuemax':last+1,'aria-valuenow':current+1,
    'aria-valuetext':date?date+' · '+value:value,
    onKeyDown:(event:React.KeyboardEvent)=>{
      if(event.metaKey||event.ctrlKey||event.altKey)return;
      switch(event.key){
        case 'ArrowRight':case 'ArrowUp':step(1);break;
        case 'ArrowLeft':case 'ArrowDown':step(-1);break;
        case 'Home':select(0);break;
        case 'End':select(last);break;
        default:return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
  }:{};
  return <View style={[s.card,{backgroundColor:p.card}]}>
    <View style={s.heading}>
      <Text style={{color:p.text,fontSize:16,fontWeight:'600',flexShrink:1}}>{title}</Text>
      <Text translate={false} style={[s.value,{color:p.accent}]}>{value}</Text>
    </View>
    <Pressable {...web} accessible accessibilityRole="adjustable" accessibilityLabel={t(title)}
      accessibilityValue={{min:1,max:last+1,now:current+1,text:date?date+' · '+value:value}}
      accessibilityActions={[{name:'increment'},{name:'decrement'}]}
      onAccessibilityAction={({nativeEvent})=>step(nativeEvent.actionName==='increment'?1:-1)}
      onLayout={({nativeEvent})=>{if(nativeEvent.layout.width>plotInset*2)setWidth(nativeEvent.layout.width);}}
      onPress={({nativeEvent})=>{if(data&&Number.isFinite(nativeEvent.locationX))onSelect(data.pick(nativeEvent.locationX));}}
      style={s.graph}>
      {data && <View pointerEvents="none" aria-hidden>
        <Svg width="100%" height={plotHeight}>
          {[plotInset,plotHeight/2,plotHeight-plotInset].map(y=>
            <Line key={y} x1={plotInset} x2={width-plotInset} y1={y} y2={y} stroke={p.line}/>)}
          <Path d={data.path} fill="none" stroke={p.accent} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round"/>
          {position && <Line x1={position.x} x2={position.x} y1={2} y2={plotHeight-2} stroke={p.muted} strokeDasharray="3 3"/>}
          {position?.y!==undefined && <Circle cx={position.x} cy={position.y} r={5} fill={p.card} stroke={p.accent} strokeWidth={3}/>}
        </Svg>
      </View>}
    </Pressable>
    <View style={[s.axis,{justifyContent:date?'center':'space-between'}]}>
      <Text translate={false} style={[s.caption,{color:date?p.text:p.muted}]}>{date||data?.start}</Text>
      {!date&&data?.end!==data?.start&&<Text translate={false} style={[s.caption,{color:p.muted}]}>{data?.end}</Text>}
    </View>
  </View>;
}

const s=StyleSheet.create({
  card:{padding:16,borderRadius:20,gap:9},
  heading:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',alignItems:'baseline',gap:6},
  value:{fontWeight:'600',fontSize:15,fontVariant:['tabular-nums']},
  graph:{height:plotHeight,borderRadius:6},
  axis:{flexDirection:'row',flexWrap:'wrap',gap:4,minHeight:18},
  caption:{fontSize:13,fontVariant:['tabular-nums']},
});
