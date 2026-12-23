// SPDX-License-Identifier: AGPL-3.0-only
import type {Vehicle} from './types';
import {HOUR, WEATHER_DAYS, type Forecast, type ForecastHour, type Sky} from './weatherForecast';

export type VehicleKind = Vehicle['kind'];
export type RideGrade = 'unknown' | 'good' | 'mixed' | 'poor';
export type WeatherFactor = 'wind' | 'gust' | 'hot' | 'cold' | 'rain' | 'ice' | 'snow' | 'thunder' | 'fog';
export type RideConditions = {
  grade: RideGrade;
  factor?: WeatherFactor;
  sky?: Sky;
  daytime?: boolean;
  low?: number;
  high?: number;
  wind?: number;
  gust?: number;
  rain?: number;
  chance?: number;
  disagree: boolean;
  compared: boolean;
  incomplete: boolean;
};
export type RideHour = RideConditions & {at:number; tomorrow:boolean};
export type ForecastDay = {
  start: number;
  hours: RideHour[];
  low?: number;
  high?: number;
  incomplete: boolean;
};
export type RideOutlook = {
  next: RideConditions;
  current: number;
  days: ForecastDay[];
};

const grades = {unknown:0,good:1,mixed:2,poor:3};
const severity: Record<Sky,number> = {clear:0,partly:1,cloudy:2,fog:3,rain:4,snow:5,ice:6,thunder:7};
type Value = number | undefined;
function values(list: Value[]) {return list.filter((n): n is number=>n!==undefined && Number.isFinite(n));}
function max(...list: Value[]) {const valid=values(list);return valid.length?Math.max(...valid):undefined;}
function min(...list: Value[]) {const valid=values(list);return valid.length?Math.min(...valid):undefined;}
function spread(...list: Value[]) {const valid=values(list);return valid.length>1?Math.max(...valid)-Math.min(...valid):0;}

// Comfort heuristics for exposed riders, not a safety classification. Evaluate
// adverse values from either forecast instead of averaging a storm away.
export function assessHour(rows: ForecastHour[], kind: VehicleKind): RideConditions {
  const air = rows.map(row=>row.air);
  const low=min(...air), high=max(...air);
  const wind=max(...rows.map(row=>row.wind)), gust=max(...rows.map(row=>row.gust));
  const rain=max(...rows.map(row=>row.rain)), chance=max(...rows.map(row=>row.chance));
  const apparent=rows.map(row=>row.apparent);
  const cold=min(low,...apparent), hot=max(high,...apparent);
  const sky=rows.reduce<Sky|undefined>((worst,{sky:s})=>s && (!worst || severity[s]>severity[worst])?s:worst,undefined);
  const daytime=rows.find(row=>row.daytime!==undefined)?.daytime;
  const incomplete=low===undefined || wind===undefined || (rain===undefined && chance===undefined);
  const compared=rows.length>1 && rows.every(r=>r.air!==undefined && r.wind!==undefined && (r.rain!==undefined || r.chance!==undefined));
  const wet=rows.filter(r=>r.rain!==undefined).map(r=>r.rain!>=0.1);
  const disagree=spread(...air)>=5 || spread(...rows.map(r=>r.wind))>=12 ||
    (wet.includes(true) && wet.includes(false)) || spread(...rows.map(r=>r.rain))>=1;
  const result:RideConditions={grade:incomplete?'unknown':'good',sky,daytime,low,high,wind,gust,rain,chance,incomplete,compared,disagree};
  const scooter=kind==='escooter';
  function rate(factor:WeatherFactor, poor:boolean, mixed=false){
    const grade=poor?'poor':mixed?'mixed':undefined;
    if (grade && grades[grade]>grades[result.grade]) {result.grade=grade;result.factor=factor;}
  }
  rate('thunder',sky==='thunder');
  rate('ice',sky==='ice');
  rate('snow',sky==='snow');
  rate('gust',gust!==undefined && gust>=(scooter?47:54),gust!==undefined && gust>=(scooter?32:38));
  rate('wind',wind!==undefined && wind>=(scooter?30:35),wind!==undefined && wind>=(scooter?19:23));
  rate('rain',(rain!==undefined && rain>=1.5) || (chance!==undefined && chance>=70),
    sky==='rain' || (rain!==undefined && rain>=0.1) || (chance!==undefined && chance>=30));
  rate('cold',cold!==undefined && cold<=0,cold!==undefined && cold<=7);
  rate('hot',hot!==undefined && hot>=36,hot!==undefined && hot>=30);
  rate('fog',false,sky==='fog');
  return result;
}

export function rideOutlook(forecasts: Forecast[], kind: VehicleKind, now: number): RideOutlook {
  // Always advance by elapsed hours. Consecutive local midnights can be 23 or
  // 25 hours apart. Include the UTC slot straddling a fractional-zone midnight.
  const day=new Date(now);
  const midnight=(offset:number)=>new Date(day.getFullYear(),day.getMonth(),day.getDate()+offset).getTime();
  const tomorrow=midnight(1);
  const current=Math.floor(now/HOUR)*HOUR;
  const end=now+3*HOUR;
  const byTime=forecasts.map(f=>new Map(f.hours.map(h=>[h.at,h])));
  const slots=new Map<number,RideHour>();
  function slot(at:number):RideHour {
    const known=slots.get(at);
    if(known)return known;
    const rows=byTime.flatMap(source=>source.get(at)??[]);
    const reading={at,tomorrow:at>=tomorrow,...assessHour(rows,kind)};
    slots.set(at,reading);
    return reading;
  }
  const days:ForecastDay[]=[];
  for(let offset=0;offset<WEATHER_DAYS;offset++){
    const start=midnight(offset),stop=midnight(offset+1);
    // Keep a partial current hour, but do not label yesterday's 23:45
    // as tomorrow when an hourly provider uses UTC rather than local slots.
    const first=offset===0?Math.min(current,Math.ceil(start/HOUR)*HOUR):Math.ceil(start/HOUR)*HOUR;
    const hours:RideHour[]=[];
    for(let at=first;at<stop;at+=HOUR)hours.push(slot(at));
    // A provider can switch from hourly to six-hour intervals. Don't invent
    // temperatures or precipitation between them or show empty future dates.
    if(offset && !hours.some(h=>byTime.some(source=>source.has(h.at))))break;
    const low=min(...hours.map(h=>h.low)),high=max(...hours.map(h=>h.high));
    const incomplete=hours.some(h=>h.incomplete);
    // Retain today's existing post-midnight preview without counting
    // tomorrow's weather in today's temperature range.
    if(offset===0)for(let at=Math.ceil(stop/HOUR)*HOUR;at<end;at+=HOUR)hours.push(slot(at));
    days.push({start,hours,low,high,incomplete});
  }
  // A 10:45 start includes the part of the 13:00 forecast before 13:45.
  const window=days[0].hours.filter(h=>h.at>=current && h.at<end);
  const worst=window.reduce((a,b)=>grades[b.grade]>grades[a.grade]?b:a,window[0]);
  const incomplete=window.some(h=>h.incomplete);
  const next:RideConditions={
    ...worst,
    grade:incomplete && worst.grade==='good'?'unknown':worst.grade,
    low:min(...window.map(h=>h.low)),high:max(...window.map(h=>h.high)),
    wind:max(...window.map(h=>h.wind)),gust:max(...window.map(h=>h.gust)),
    chance:max(...window.map(h=>h.chance)),rain:max(...window.map(h=>h.rain)),
    disagree:window.some(h=>h.disagree),compared:window.every(h=>h.compared),incomplete,
  };
  return {days,current,next};
}

// The isolated preview never calls a provider, asks for GPS or writes a cache.
export function sampleForecasts(now: number): Forecast[] {
  const current=Math.floor(now/HOUR)*HOUR;
  return (['openMeteo','metNorway'] as const).map((provider,i)=>({
    provider,received:now,hours:Array.from({length:WEATHER_DAYS*24+29},(_,idx):ForecastHour=>{
      const at=current+(idx-26)*HOUR;
      const hour=new Date(at).getHours(), daytime=hour>=7 && hour<=18;
      const shift=(new Date(at).getDate()%3)*2;
      const wet=hour===16-shift || hour===17-shift;
      return {at,daytime,sky:wet?'rain':hour%3?'partly':'clear',
        air:Math.round(16+shift+6*Math.cos((hour-14)*Math.PI/12))+i,
        rain:wet?1.1:0,chance:i?undefined:wet?75:10,wind:(wet?19:9)+i*2,gust:i?undefined:wet?34:17};
    }),
  }));
}

/** Step from a visible selection, or from the visible edge after a swipe.
 * A previous offscreen selection must never snap the strip across the day. */
export function adjacentHour(count:number,columns:number,offset:number,selected:number,delta:number) {
  const first=Math.max(0,Math.ceil(offset-0.01));
  const last=Math.min(count-1,Math.floor(offset+columns+0.01)-1);
  const active=selected>=first && selected<=last;
  return Math.max(0,Math.min(count-1,active?selected+delta:delta<0?first:last));
}
