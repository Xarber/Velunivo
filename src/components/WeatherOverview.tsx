// SPDX-License-Identifier: AGPL-3.0-only
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Linking,ScrollView,StyleSheet,View,useWindowDimensions} from 'react-native';
import {Ionicons,MaterialCommunityIcons as Symbols} from '@expo/vector-icons';
import type {RideConditions,RideGrade,RideOutlook,VehicleKind,WeatherFactor} from '../core/rideWeather';
import type {Forecast, Sky} from '../core/weatherForecast';
import {languageTag,t} from '../i18n/core';
import Text from './LocalizedText';
import PressMotion from './PressMotion';
import {usePalette} from './ui';

type SymbolName=keyof typeof Symbols.glyphMap;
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
  if(reading.factor==='hot')return 'thermometer-high';
  if(reading.factor==='cold')return 'thermometer-low';
  if(reading.daytime===false && reading.sky==='clear')return 'weather-night';
  if(reading.daytime===false && reading.sky==='partly')return 'weather-night-partly-cloudy';
  return reading.sky?symbols[reading.sky]:'weather-cloudy-clock';
}
export function WeatherGlyph({reading,size=26,stale=false}:{reading?:RideConditions;size?:number;stale?:boolean}){
  const p=usePalette();
  const grade=stale?'unknown':reading?.grade;
  const shape=grade==='good'?'checkmark':grade==='mixed'?'remove':grade==='poor'?'alert':'time-outline';
  return <View accessible={false} style={{width:size,height:size,alignItems:'center',justifyContent:'center'}}>
    <Symbols name={weatherIcon(reading)} size={size} color={p.text}/>
    {grade && <View style={[s.badge,{backgroundColor:gradeColors(p.dark,grade),borderColor:p.card}]}>
      <Ionicons name={shape} size={11} color={p.card}/>
    </View>}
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
  const metrics:[SymbolName,string,string][]=[];
  if(reading.chance!==undefined)metrics.push(['water-outline',t('Rain chance'),Math.round(reading.chance)+'%']);
  if(reading.rain!==undefined && (reading.rain>0 || reading.chance===undefined)){
    const mm=reading.rain;
    const value=miles?(mm>0&&mm<.254?'<0.01':(mm/25.4).toFixed(2))+' in':(mm>0&&mm<.1?'<0.1':mm.toFixed(1))+' mm';
    metrics.push(['weather-rainy',t('Precipitation'),value]);
  }
  if(reading.wind!==undefined)metrics.push(['weather-windy',t('Wind'),speed(reading.wind)]);
  if(reading.gust!==undefined)metrics.push(['windsock',t('Gusts'),speed(reading.gust)]);
  if(!metrics.length)return null;
  return <View style={s.metrics}>
    {metrics.map(([icon,name,value])=><View key={name} accessible accessibilityLabel={name+' '+value} style={s.measure}>
      <View style={s.field}><Symbols name={icon} color={p.accent} size={16}/><Text translate={false} style={[s.caption,{color:p.text}]}>{name}</Text></View>
      <Text translate={false} style={[s.measurement,{color:p.text}]}>{value}</Text>
    </View>)}
  </View>;
}

function Hourly({outlook,miles}:{outlook:RideOutlook;miles:boolean}){
  const p=usePalette();
  const {fontScale}=useWindowDimensions();
  const [picked,pick]=useState<number>();
  const [width,setWidth]=useState(0);
  const {hours,current}=outlook;
  const chosen=hours.some(row=>row.at===picked)?picked:current;
  const idx=Math.max(0,hours.findIndex(h=>h.at===chosen));
  const selected=hours[idx];
  const hourWidth=Math.ceil(70*Math.max(1,fontScale));
  const strip=useRef<ScrollView>(null);
  const language=languageTag();
  const hourFormatter=useMemo(()=>new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),[language]);
  const label=(index:number)=>{
    const row=hours[index];
    return row.at===current?t('Now'):hourFormatter.format(row.at)+(row.tomorrow?' +1':'');
  };
  useEffect(()=>{
    if(width>0)strip.current?.scrollTo({x:Math.max(0,idx*hourWidth-(width-hourWidth)/2),animated:false});
  },[idx,width,hourWidth]);
  return <View style={s.stack}>
    <View style={s.between}>
      <View style={{flex:1}}>
        <Text style={[s.section,{color:p.text}]}>Today</Text>
        <Text translate={false} style={[s.caption,{color:p.text}]}>{range(outlook.low,outlook.high,miles)}</Text>
      </View>
      {[-1,1].map(delta=>{
        const target=hours[idx+delta];
        return <PressMotion key={delta} accessibilityRole="button" disabled={!target}
          accessibilityLabel={t(delta<0?'Previous hour':'Next hour')} onPress={()=>pick(target.at)} style={s.arrow}>
          <Ionicons name={delta<0?'chevron-back':'chevron-forward'} size={19} color={target?p.text:p.muted}/>
        </PressMotion>;
      })}
    </View>
    <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator onLayout={e=>setWidth(e.nativeEvent.layout.width)}
      contentContainerStyle={{paddingBottom:6}}>
      {hours.map((row,index)=>{
        const title=label(index);
        const temp=range(row.low,row.high,miles);
        const focused=idx===index;
        const accessibility=[row.tomorrow?t('Tomorrow'):'',title,temp,weatherTitle(row),weatherDetail(row)].filter(Boolean).join(', ');
        return <PressMotion key={row.at} onPress={()=>pick(row.at)} accessibilityRole="button"
          accessibilityLabel={accessibility} accessibilityState={{selected:focused}}
          style={[s.hour,{width:hourWidth,backgroundColor:focused?p.accent+'1C':'transparent',borderColor:focused?p.accent:'transparent'}]}>
          <Text translate={false} style={[s.caption,{color:p.text,fontWeight:focused?'800':'500'}]}>{title}</Text>
          <WeatherGlyph size={23} reading={row}/>
          <Text translate={false} style={[s.caption,{color:p.text,fontWeight:'700',textAlign:'center'}]}>{temp}</Text>
        </PressMotion>;
      })}
    </ScrollView>
    <View accessibilityLiveRegion="polite" style={s.stack}>
      <Text translate={false} style={[s.detail,{color:p.text}]}>
        {[selected.tomorrow?t('Tomorrow'):'',hourFormatter.format(selected.at),weatherDetail(selected),weatherTitle(selected)].filter(Boolean).join(' · ')}
      </Text>
      <Metrics reading={selected} miles={miles}/>
    </View>
  </View>;
}

const credits=[
  ['Open-Meteo','https://open-meteo.com/'],
  ['MET Norway','https://api.met.no/'],
  ['CC BY 4.0','https://creativecommons.org/licenses/by/4.0/'],
];
function Attribution({forecasts}:{forecasts:Forecast[]}){
  const p=usePalette();
  const [error,setError]=useState(false);
  return <View>
    <Text style={[s.caption,{color:p.text}]}>Forecasts adapted from</Text>
    <View style={s.credits}>{credits.map(([name,url],index)=>{
      if(index<2 && !forecasts.some(row=>row.provider===(index===0?'openMeteo':'metNorway')))return null;
      return <PressMotion accessibilityRole="link" key={name} style={s.credit} onPress={()=>void Linking.openURL(url).catch(()=>setError(true))}>
        <Text translate={false} style={[s.caption,{color:p.text,textDecorationLine:'underline'}]}>{name}</Text>
        <Ionicons name="open-outline" size={13} color={p.text}/>
      </PressMotion>;
    })}</View>
    {error && <Text style={{color:p.text}}>Could not open link.</Text>}
  </View>;
}
export default function WeatherOverview({outlook,kind,miles,forecasts,stale,sample,loading}:{
  outlook:RideOutlook;kind:VehicleKind;miles:boolean;forecasts:Forecast[];stale:boolean;sample:boolean;loading:boolean;
}){
  const p=usePalette();
  const next=outlook.next;
  const last=new Date(Math.min(...forecasts.map(f=>f.received))).toLocaleTimeString(languageTag(),{hour:'2-digit',minute:'2-digit'});
  const notice=sample?t('Sample forecast'):stale?t('Cached forecast'):loading?t('Updating forecast…'):next.incomplete?t('Some hours are incomplete'):next.disagree?t('Forecasts differ. Showing the less favorable outlook.'):next.compared?t('Two forecasts compared'):t('Limited comparison');
  return <View style={s.body}>
    <View style={s.stack}>
      <View style={s.field}>
        <Symbols name={kind==='escooter'?'scooter-electric':'bike'} size={18} color={p.text}/>
        <Text translate={false} style={[s.detail,{color:p.text}]}>{[t('Next 3 hours'),t(kind==='escooter'?'E-scooter':'E-bike')].join(' · ')}</Text>
      </View>
      <View style={s.hero}>
        <WeatherGlyph size={34} reading={next} stale={stale}/>
        <View style={{flex:1,gap:3}}>
          <Text style={[s.title,{color:gradeColors(p.dark,stale?'unknown':next.grade)}]} translate={false}>{weatherTitle(next)}</Text>
          <Text translate={false} style={[s.detail,{color:p.text}]}>{[weatherDetail(next),range(next.low,next.high,miles)].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>
      <Metrics reading={next} miles={miles}/>
      <Text translate={false} style={[s.caption,{color:p.text}]}>{[notice,sample?'':last].filter(Boolean).join(' · ')}</Text>
    </View>
    <View style={{backgroundColor:p.line,height:1}}/>
    <Hourly outlook={outlook} miles={miles}/>
    <Text style={[s.caption,{color:p.text}]}>Ride estimates use the strongest wind, rain and temperature extremes. Check local conditions.</Text>
    {!sample && <Attribution forecasts={forecasts}/>}
  </View>;
}

const s=StyleSheet.create({
  badge:{position:'absolute',right:-6,bottom:-4,width:17,height:17,borderRadius:9,borderWidth:1.5,alignItems:'center',justifyContent:'center'},
  stack:{gap:10},
  body:{gap:15},
  between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  field:{flexDirection:'row',alignItems:'center',gap:5,flexWrap:'wrap'},
  metrics:{flexDirection:'row',columnGap:12,rowGap:10,flexWrap:'wrap'},
  measure:{flexGrow:1,flexBasis:80,gap:3},
  measurement:{fontSize:15,fontWeight:'700',fontVariant:['tabular-nums']},
  arrow:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},
  hour:{borderWidth:1,borderRadius:18,alignItems:'center',paddingHorizontal:1,paddingVertical:9,gap:10},
  section:{fontSize:19,fontWeight:'700'},
  title:{fontSize:21,fontWeight:'800',letterSpacing:-.4},
  detail:{fontSize:14,fontWeight:'600',flexShrink:1},
  caption:{fontSize:13,fontWeight:'500',flexShrink:1},
  hero:{flexDirection:'row',gap:16,alignItems:'center',paddingLeft:2},
  credits:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',columnGap:16},
  credit:{flexDirection:'row',alignItems:'center',gap:4,minHeight:44},
});
