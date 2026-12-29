// SPDX-License-Identifier: AGPL-3.0-only
import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Linking,Platform,ScrollView,StyleSheet,View,useWindowDimensions} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import RideSymbol, {type RideSymbolName} from './RideSymbol';
import {adjacentHour} from '../core/rideWeather';
import type {RideConditions,RideGrade,RideOutlook,VehicleKind,WeatherFactor} from '../core/rideWeather';
import type {Forecast, Sky} from '../core/weatherForecast';
import {languageTag,t} from '../i18n/core';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import MotionView from './MotionView';
import {usePalette} from './ui';

type SymbolName=RideSymbolName|'weather-sunny';
const symbols:Record<Sky,SymbolName>={
  clear:'weather-sunny',partly:'weather-partly-cloudy',cloudy:'weather-cloudy',
  rain:'weather-rainy',fog:'weather-fog',thunder:'weather-lightning-rainy',ice:'weather-hail',snow:'weather-snowy',
};
const reasons:Record<WeatherFactor,string>={
  wind:'Strong wind',gust:'Wind gusts',cold:'Cold',hot:'Heat',rain:'Rain possible',
  fog:'Fog',snow:'Snow or sleet',ice:'Freezing rain',thunder:'Thunderstorms',
};
const summaries:Record<RideGrade,string>={
  good:'Favorable for riding',mixed:'Mixed conditions',poor:'Poor riding conditions',unknown:'Limited forecast',
};
const descriptions:Record<Sky,string>={
  clear:'Clear skies',partly:'Partly cloudy',cloudy:'Overcast',rain:'Rain',fog:'Fog',
  thunder:'Thunderstorms',snow:'Snow or sleet',ice:'Freezing rain',
};
export function weatherTitle(reading:RideConditions){return t(summaries[reading.grade]);}
export function weatherDetail(reading:RideConditions){
  if(reading.factor)return t(reasons[reading.factor]);
  return reading.sky?t(descriptions[reading.sky]):'';
}
function gradeColors(dark:boolean,grade:RideGrade){
  const light={good:'#006852',mixed:'#8B5000',poor:'#B42839',unknown:'#465E69'};
  const night={good:'#69E6BE',mixed:'#FFD176',poor:'#FF8993',unknown:'#BCD0DA'};
  return (dark?night:light)[grade];
}
function weatherIcon(reading?:RideConditions):SymbolName{
  if(!reading)return 'weather-partly-cloudy';
  if(reading.factor==='wind'||reading.factor==='gust')return 'weather-windy';
  if(reading.factor==='rain')return 'weather-rainy';
  if(!reading.sky && reading.factor==='hot')return 'thermometer-high';
  if(!reading.sky && reading.factor==='cold')return 'thermometer-low';
  if(reading.daytime===false && reading.sky==='clear')return 'weather-night';
  if(reading.daytime===false && reading.sky==='partly')return 'weather-night-partly-cloudy';
  return reading.sky?symbols[reading.sky]:'weather-cloudy-clock';
}
function SkyIcon({name,size,color}:{name:SymbolName;size:number;color:string}){
  return name==='weather-sunny'?<Ionicons name="sunny-outline" size={size} color={color}/>:
    <RideSymbol name={name} size={size} color={color}/>;
}
export function WeatherGlyph({reading,size=26,stale=false}:{reading?:RideConditions;size?:number;stale?:boolean}){
  const p=usePalette();
  const grade=stale?'unknown':reading?.grade;
  const shape=grade==='good'?'checkmark':grade==='mixed'?'remove':grade==='poor'?'alert':'time-outline';
  return <View accessible={false} style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
    <SkyIcon name={weatherIcon(reading)} size={size} color={p.text}/>
    {grade && <View style={[s.badge,{backgroundColor:gradeColors(p.dark,grade),borderColor:p.card}]}>
      <Ionicons name={shape} size={11} color={p.card}/>
    </View>}
  </View>;
}

export function WeatherHero({next,kind,stale,sample}:{next:RideConditions;kind:VehicleKind;stale:boolean;sample:boolean}){
  const p=usePalette();
  const grade=gradeColors(p.dark,stale?'unknown':next.grade);
  const title=weatherTitle(next);
  const sub=[sample?t('Sample forecast'):stale?t('Cached forecast'):'',t('Next 3 hours'),weatherDetail(next)].filter(Boolean).join(' · ');
  const name=[t('Ride weather'),t(kind==='escooter'?'E-scooter':'E-bike'),title,sub].join(', ');
  return <View style={s.hero} accessible accessibilityRole="header" accessibilityLabel={name}>
    <SkyIcon name={weatherIcon(next)} size={32} color={grade}/>
    <View style={{flex:1,gap:3}}>
      <Text style={[s.title,{color:p.text}]} translate={false}>{title}</Text>
      <Text style={[s.caption,{color:p.text}]} translate={false}>{sub}</Text>
    </View>
  </View>;
}

function range(lo:number|undefined,hi:number|undefined,miles:boolean){
  if(lo===undefined || hi===undefined)return '—';
  const temp=(n:number)=>Math.round(miles?n*1.8+32:n);
  const a=temp(lo), b=temp(hi);
  return (a===b?String(a):a+'–'+b)+(miles?'°F':'°C');
}

function Metrics({reading,miles}:{reading:RideConditions;miles:boolean}){
  const p=usePalette();
  const speed=(n:number)=>Math.round(miles?n/1.609344:n)+(miles?' mph':' km/h');
  const metrics:[RideSymbolName,string,string][]=[];
  if(reading.low!==undefined)metrics.push(['thermometer',t('Temperature'),range(reading.low,reading.high,miles)]);
  // A low probability from one model must not hide another's rain forecast.
  const showAmount=reading.rain!==undefined && (reading.rain>=1.5 || (reading.rain>=.1 && (reading.chance??0)<30));
  if(!showAmount && reading.chance!==undefined)metrics.push(['water-outline',t('Rain chance'),Math.round(reading.chance)+'%']);
  else if(reading.rain!==undefined){
    const mm=reading.rain;
    const value=miles?(mm>0&&mm<.254?'<0.01':(mm/25.4).toFixed(2))+' in':(mm>0&&mm<.1?'<0.1':mm.toFixed(1))+' mm';
    metrics.push(['weather-rainy',t('Precipitation'),value]);
  }
  // Summarize the relevant wind reading. A provider with gusts may have
  // forecast lower wind than the other provider, which gives only a mean.
  if(reading.gust!==undefined && (reading.factor==='gust' || reading.wind===undefined)){
    metrics.push(['windsock',t('Gusts'),t('Gusts')+' '+speed(reading.gust)]);
  }else if(reading.wind!==undefined)metrics.push(['weather-windy',t('Wind'),speed(reading.wind)]);
  if(!metrics.length)return null;
  return <View style={s.metrics}>
    {metrics.map(([icon,name,value])=><View key={name} accessible accessibilityLabel={value.startsWith(name)?value:name+' '+value} style={s.measure}>
      <RideSymbol name={icon} color={p.accent} size={18}/>
      <Text translate={false} style={[s.measurement,{color:p.text}]}>{value}</Text>
    </View>)}
  </View>;
}

function Hourly({outlook,miles}:{outlook:RideOutlook;miles:boolean}){
  const p=usePalette();
  const {fontScale}=useWindowDimensions();
  const [picked,pick]=useState<number>();
  const [viewing,setViewing]=useState<number>();
  const [width,setWidth]=useState(0);
  const {days,current}=outlook;
  // Anchor the page to a local date rather than a fixed 24-hour offset.
  const dayIndex=Math.max(0,days.findIndex(day=>day.start===viewing));
  const day=days[dayIndex], hours=day.hours;
  const selected=hours.find(h=>h.at===picked);
  const minWidth=64*Math.max(1,fontScale);
  const columns=Math.max(1,Math.floor(width/minWidth));
  const hourWidth=width?width/columns:minWidth;
  const strip=useRef<ScrollView>(null);
  const scrollX=useRef(0);
  const initialized=useRef(false);
  const language=languageTag();
  const hourFormatter=useMemo(()=>new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),[language]);
  const dateFormatter=useMemo(()=>new Intl.DateTimeFormat(language,{month:'long',day:'numeric'}),[language]);
  const dayName=dayIndex===0?t('Today'):dayIndex===1?t('Tomorrow'):dateFormatter.format(day.start);
  const color=p.dark?'#C1D0D6':'#475F6B';
  const position=React.useCallback((index:number)=>Math.max(0,
    Math.min(hours.length-columns,index-Math.floor(columns/2)))*hourWidth,[columns,hourWidth,hours.length]);
  useLayoutEffect(()=>{
    // Only the initial layout owns the scroll position. Tapping, deselecting,
    // a forecast refresh or a clock tick must never pull a manually scrolled
    // strip back to "Now". Wait until native content actually has a width.
    if(!width || initialized.current)return;
    const index=hours.findIndex(h=>h.at===current);
    const frame=requestAnimationFrame(()=>{
      if(!strip.current)return;
      initialized.current=true;
      scrollX.current=position(index);
      strip.current.scrollTo({x:scrollX.current,animated:false});
    });
    return ()=>cancelAnimationFrame(frame);
  },[width,position,hours,current]);
  function browseDay(delta:number){
    const target=days[dayIndex+delta];
    if(!target)return;
    pick(undefined);
    setViewing(target.start);
  }
  function stepHour(delta:number){
    const index=adjacentHour(hours.length,columns,scrollX.current/hourWidth,
      hours.findIndex(h=>h.at===(selected?.at??current)),delta);
    pick(hours[index].at);
    const x=scrollX.current;
    if(index*hourWidth<x || (index+1)*hourWidth>x+width){
      strip.current?.scrollTo({x:position(index),animated:false});
    }
  }
  function hourStep(delta:number){
    return <PressMotion accessibilityRole="button" style={s.hourStep} hitSlop={{top:4,bottom:4}}
      accessibilityLabel={t(delta<0?'Previous hour':'Next hour')} onPress={()=>stepHour(delta)}>
      <Ionicons name={delta<0?'chevron-back':'chevron-forward'} size={16} color={color}/>
    </PressMotion>;
  }
  function dayStep(delta:number){
    const target=days[dayIndex+delta];
    return <PressMotion accessibilityRole="button" disabled={!target} accessibilityState={{disabled:!target}}
      accessibilityLabel={t(delta<0?'Previous day':'Next day')} onPress={()=>browseDay(delta)} style={s.arrow}>
      <Ionicons name={delta<0?'chevron-back':'chevron-forward'} size={19} color={target?p.text:p.muted}/>
    </PressMotion>;
  }
  return <View>
    <View style={s.between}>
      {dayStep(-1)}
      <View style={s.date} accessibilityLiveRegion="polite">
        <Text translate={false} style={[s.section,{color:p.text}]}>{dayName}</Text>
        <Text translate={false} style={[s.caption,{color}]}>{range(day.low,day.high,miles)}</Text>
      </View>
      {dayStep(1)}
    </View>
    <View style={s.between}>
      {Platform.OS==='web' && hourStep(-1)}
      <ScrollView ref={strip} horizontal style={{flex:1,minWidth:0}} showsHorizontalScrollIndicator={false}
        onLayout={e=>setWidth(e.nativeEvent.layout.width)}
        onScroll={Platform.OS==='web'?e=>{scrollX.current=e.nativeEvent.contentOffset.x;}:undefined}
        scrollEventThrottle={32} contentContainerStyle={{paddingVertical:3}}>
        {hours.map(row=>{
          const nextMorning=dayIndex===0 && row.tomorrow;
          const isCurrent=row.at===current;
          const title=isCurrent?t('Now'):hourFormatter.format(row.at)+(nextMorning?' +1':'');
          const temp=range(row.low,row.high,miles);
          const focused=picked===row.at;
          const sky=weatherIcon({...row,factor:row.factor==='rain'?'rain':undefined});
          const accessibility=[nextMorning?t('Tomorrow'):dayName,title,temp,weatherTitle(row),weatherDetail(row)].filter(Boolean).join(', ');
          return <PressMotion key={row.at} onPress={()=>pick(focused?undefined:row.at)} accessibilityRole="button"
            accessibilityLabel={accessibility} accessibilityState={{selected:focused}}
            {...(Platform.OS==='web'?{'aria-pressed':focused}:{})}
            style={[s.hour,{width:hourWidth,backgroundColor:focused?p.accent+'1C':'transparent'}]}>
            <Text translate={false} style={[s.caption,{color:isCurrent?p.accent:color,fontWeight:isCurrent?'800':'500'}]}>{title}</Text>
            <SkyIcon name={sky} size={23} color={row.grade==='poor'?gradeColors(p.dark,'poor'):p.text}/>
            <Text translate={false} style={[s.caption,{color:p.text,fontWeight:'700',textAlign:'center'}]}>{temp}</Text>
          </PressMotion>;
        })}
      </ScrollView>
      {Platform.OS==='web' && hourStep(1)}
    </View>
    {selected && <MotionView accessibilityLiveRegion="polite" style={[s.details,{backgroundColor:p.accent+'0F'}]}>
      <Text translate={false} style={[s.detail,{color:p.text}]}>
        {[dayIndex===0&&selected.tomorrow?t('Tomorrow'):'',hourFormatter.format(selected.at),
          selected.sky?t(descriptions[selected.sky]):'',weatherTitle(selected)].filter(Boolean).join(' · ')}
      </Text>
      <Metrics reading={selected} miles={miles}/>
      {!selected.incomplete && (!selected.compared || selected.disagree) &&
        <Text style={[s.caption,{color}]}>{selected.disagree?'Forecasts differ. Showing the less favorable outlook.':'Limited comparison'}</Text>}
    </MotionView>}
    {day.incomplete && <Text style={[s.caption,{color,alignSelf:'center',marginTop:5}]}>Some hours are incomplete</Text>}
  </View>;
}

const credits=[
  ['Open-Meteo','https://open-meteo.com/'],
  ['MET Norway','https://api.met.no/'],
  ['CC BY 4.0','https://creativecommons.org/licenses/by/4.0/'],
];
function Attribution({forecasts,notice,sample}:{forecasts:Forecast[];notice:string;sample:boolean}){
  const p=usePalette();
  const [error,setError]=useState(false);
  const [showInfo,show]=useState(false);
  const color=p.dark?'#C1D0D6':'#475F6B';
  const link=([name,url]:string[])=><PressMotion accessibilityRole="link" key={name} style={s.credit} onPress={()=>void Linking.openURL(url).catch(()=>setError(true))}>
    <Text translate={false} style={[s.caption,{color,textDecorationLine:'underline'}]}>{name}</Text>
  </PressMotion>;
  return <View>
    <View style={s.between}>
      <View style={s.credits}>
        {sample?<Text style={[s.caption,{color}]}>Sample forecast</Text>:forecasts.map(f=>link(credits[f.provider==='openMeteo'?0:1]))}
      </View>
      <PressMotion accessibilityRole="button" accessibilityLabel={t('Weather details')} style={s.arrow}
        accessibilityState={{expanded:showInfo}} aria-expanded={showInfo} onPress={()=>show(!showInfo)}>
        <Ionicons name={showInfo?'information-circle':'information-circle-outline'} size={21} color={color}/>
      </PressMotion>
    </View>
    {showInfo && <MotionView style={{gap:7,paddingBottom:5}}>
      <Text translate={false} style={[s.detail,{color:p.text}]}>{notice}</Text>
      <Text style={[s.caption,{color:p.text}]}>Ride estimates use the strongest wind, rain and temperature extremes. Check local conditions.</Text>
      {!sample && <View style={s.credits}>
        <Text style={[s.caption,{color}]}>Data license</Text>
        {link(credits[2])}
      </View>}
    </MotionView>}
    {error && <Text style={{color:p.text}}>Could not open link.</Text>}
  </View>;
}
export default function WeatherOverview({outlook,miles,forecasts,stale,sample,loading}:{
  outlook:RideOutlook;miles:boolean;forecasts:Forecast[];stale:boolean;sample:boolean;loading:boolean;
}){
  const p=usePalette();
  const next=outlook.next;
  const last=new Date(Math.min(...forecasts.map(f=>f.received))).toLocaleTimeString(languageTag(),{hour:'2-digit',minute:'2-digit'});
  const notice=sample?t('Sample forecast'):stale?t('Cached forecast'):loading?t('Updating forecast…'):next.incomplete?t('Some hours are incomplete'):next.disagree?t('Forecasts differ. Showing the less favorable outlook.'):next.compared?t('Two forecasts compared'):t('Limited comparison');
  return <View>
    <Metrics reading={next} miles={miles}/>
    <View style={{backgroundColor:p.line,height:1,marginTop:12}}/>
    <Hourly outlook={outlook} miles={miles}/>
    <Attribution forecasts={forecasts} sample={sample} notice={[notice,sample?'':last].filter(Boolean).join(' · ')}/>
  </View>;
}

const s=StyleSheet.create({
  badge:{position:'absolute',right:-6,bottom:-4,width:17,height:17,borderRadius:9,borderWidth:1.5,alignItems:'center',justifyContent:'center'},
  between:{flexDirection:'row',alignItems:'center'},
  date:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',columnGap:9,flexWrap:'wrap'},
  hourStep:{width:44,minHeight:64,alignItems:'center',justifyContent:'center'},
  metrics:{flexDirection:'row',columnGap:9,rowGap:7,flexWrap:'wrap',justifyContent:'space-between',paddingVertical:3},
  measure:{flexDirection:'row',alignItems:'center',gap:4},
  measurement:{fontSize:14,fontWeight:'600',fontVariant:['tabular-nums']},
  arrow:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  hour:{borderRadius:15,alignItems:'center',paddingHorizontal:1,paddingVertical:8,gap:7},
  section:{fontSize:17,fontWeight:'700'},
  title:{fontSize:19,fontWeight:'800',letterSpacing:-.35},
  detail:{fontSize:14,fontWeight:'600',flexShrink:1},
  caption:{fontSize:13,fontWeight:'500',flexShrink:1},
  hero:{flex:1,flexDirection:'row',gap:12,alignItems:'center',paddingLeft:2,paddingVertical:3},
  credits:{flex:1,flexDirection:'row',alignItems:'center',flexWrap:'wrap',columnGap:15},
  credit:{justifyContent:'center',minHeight:44},
  details:{gap:8,marginTop:6,marginBottom:2,padding:12,borderRadius:16},
});
