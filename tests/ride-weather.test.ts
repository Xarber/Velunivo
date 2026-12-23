// SPDX-License-Identifier: AGPL-3.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {HOUR,forecastUrl,nearbyWeatherArea,parseWeather,type ForecastHour} from '../src/core/weatherForecast';
import {adjacentHour,assessHour,rideOutlook,sampleForecasts} from '../src/core/rideWeather';
import {createWeatherClient,type WeatherReport} from '../src/services/weatherClient';
import {transferableKey} from '../src/core/dataStorage';
import {t} from '../src/i18n/core';
import {searchSettings} from '../src/core/settingsSearch';

const start=Date.UTC(2026,3,14,9);
const fix={coordinate:[12.488492,41.914571] as [number,number],timestamp:start,accuracy:40,speed:null};
const area={lat:41.9,lon:12.5};
const basic:ForecastHour={at:start,air:20,wind:12,sky:'clear',rain:0};
function openFixture(at=start){
  return {
    hourly_units:{time:'unixtime',temperature_2m:'°C',apparent_temperature:'°C',precipitation_probability:'%',precipitation:'mm',
      weather_code:'wmo code',wind_speed_10m:'km/h',wind_gusts_10m:'km/h',is_day:''},
    hourly:{time:[at/1000,at/1000+3600,at/1000+7200],
      temperature_2m:[19,20,21],apparent_temperature:[17,20,20],
      precipitation:[4,0,1.3],precipitation_probability:[95,0,55],
      weather_code:[1,61,3],wind_speed_10m:[8,9,10],wind_gusts_10m:[49,12,22],is_day:[0,1,1]},
  };
}
function metFixture(at=start){
  return {properties:{meta:{units:{air_temperature:'celsius',wind_speed:'m/s',wind_speed_of_gust:'m/s',precipitation_amount:'mm'}},
    timeseries:[{time:new Date(at).toISOString(),data:{
      instant:{details:{air_temperature:22,wind_speed:6,wind_speed_of_gust:12}},
      next_1_hours:{summary:{symbol_code:'rainshowers_day'},details:{precipitation_amount:.4}},
    }}]}};
}

test('both endpoints use the same coarse cell, without route, location history or consent sync',()=>{
  assert.equal(transferableKey('ride-weather-opt-in-v1'),false);
  assert.deepEqual(nearbyWeatherArea(fix,start),area);
  assert.equal(nearbyWeatherArea(null,start),undefined);
  assert.equal(nearbyWeatherArea(fix,start+600001),undefined);
  assert.equal(nearbyWeatherArea(fix,start-1001),undefined);
  assert.equal(nearbyWeatherArea({...fix,accuracy:NaN},start),undefined);
  assert.equal(nearbyWeatherArea({...fix,coordinate:[-181,89]},start),undefined);
  assert.equal(nearbyWeatherArea({...fix,coordinate:[0,91]},start),undefined);
  assert.throws(()=>forecastUrl('openMeteo',{lat:91,lon:1}),RangeError);
  const met=forecastUrl('metNorway',{lat:41.914571,lon:12.488492});
  assert.equal(met,'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=41.90&lon=12.50');
  const open=forecastUrl('openMeteo',{lat:41.914571,lon:12.488492});
  assert.match(open,/latitude=41\.90&longitude=12\.50/);
  assert.match(open,/timezone=GMT&past_days=1&forecast_days=6/);
});
test('Open-Meteo totals, probabilities and peak gusts use the FOLLOWING endpoint, with instantaneous temperature',()=>{
  const parsed=parseWeather('openMeteo',openFixture(),start)!;
  assert.equal(parsed.received,start);
  assert.deepEqual(parsed.hours[0],{at:start,air:19,apparent:17,daytime:false,wind:8,gust:12,rain:0,chance:0,sky:'partly'});
  assert.equal(parsed.hours[1].rain,1.3);
  assert.equal(parsed.hours[1].sky,'rain');
  assert.equal(parsed.hours[2].rain,undefined);
  assert.equal(parsed.hours[2].chance,undefined);
  const gap=openFixture();
  gap.hourly.time.splice(1,1);
  assert.equal(parseWeather('openMeteo',gap,start)!.hours[0].rain,undefined);
});
test('MET Norway uses the next hour and converts m/s exactly once. Missing gust is unknown',()=>{
  const data=metFixture();
  const hour=parseWeather('metNorway',data,start)!.hours[0];
  assert.deepEqual(hour,{at:start,air:22,wind:21.6,gust:43.2,rain:.4,daytime:true,sky:'rain'});
  data.properties.meta.units.wind_speed_of_gust='km/h';
  assert.equal(parseWeather('metNorway',data,start)!.hours[0].gust,undefined);
  const row=data.properties.timeseries[0];
  row.data.next_1_hours.summary.symbol_code='clearsky_night';
  data.properties.timeseries.push(row,row);
  const clean=parseWeather('metNorway',data,start)!;
  assert.equal(clean.hours.length,1);
  assert.equal(clean.hours[0].daytime,false);
  assert.equal(clean.hours[0].sky,'clear');
});
test('corrupt units, invalid samples, remote time and malformed payloads cannot fabricate a clear hour',()=>{
  const bad=openFixture();
  bad.hourly_units.temperature_2m='°F';
  bad.hourly.is_day[0]=4;
  bad.hourly.precipitation[1]=-5;
  bad.hourly.precipitation_probability[1]=110;
  bad.hourly.wind_speed_10m[0]=NaN;
  bad.hourly.weather_code[0]=999;
  const h=parseWeather('openMeteo',bad,start)!.hours[0];
  for(const key of ['air','daytime','rain','chance','wind','sky'] as const)assert.equal(h[key],undefined);
  assert.equal(assessHour([h],'escooter').grade,'unknown');
  assert.equal(parseWeather('openMeteo',openFixture(start-3*HOUR),start),undefined);
  assert.equal(parseWeather('metNorway',metFixture(start+5*HOUR),start),undefined);
  for(const value of [undefined,null,true,[],{}, {properties:{timeseries:[null,{}]}},{hourly:[]}]){
    assert.equal(parseWeather('openMeteo',value,start),undefined);
    assert.equal(parseWeather('metNorway',value,start),undefined);
  }
});
test('recognizes advisory and storm codes, including freezing rain and sleet',()=>{
  for(const [code,sky] of [[0,'clear'],[2,'partly'],[3,'cloudy'],[48,'fog'],[67,'ice'],[85,'snow'],[63,'rain'],[99,'thunder'],[12,undefined]] as const){
    const data=openFixture();
    data.hourly.weather_code[0]=code;
    assert.equal(parseWeather('openMeteo',data,start)!.hours[0].sky,sky);
  }
  for(const [symbol,sky] of [['snow','snow'],['sleet','snow'],['fog','fog'],['cloudy','cloudy'],['fair','partly'],['lightrainandthunder','thunder'],['unexpected',undefined]] as const){
    const data=metFixture();
    data.properties.timeseries[0].data.next_1_hours.summary.symbol_code=symbol;
    assert.equal(parseWeather('metNorway',data,start)!.hours[0].sky,sky);
  }
});
test('ride comfort uses adverse signals from either forecast and vehicle-specific wind thresholds',()=>{
  const one=(overrides:Partial<ForecastHour>)=>assessHour([{...basic,...overrides}],'escooter');
  assert.equal(one({}).grade,'good');
  assert.equal(one({wind:19}).grade,'mixed');
  assert.equal(one({gust:47}).grade,'poor');
  assert.equal(one({apparent:37}).factor,'hot');
  assert.equal(one({air:0}).factor,'cold');
  assert.equal(one({chance:70}).grade,'poor');
  assert.equal(one({sky:'fog'}).grade,'mixed');
  assert.equal(one({sky:'ice',wind:50}).factor,'ice');
  assert.equal(one({sky:'snow'}).grade,'poor');
  assert.equal(assessHour([{...basic,wind:19,gust:32}],'ebike').grade,'good');
  const both=assessHour([basic,{...basic,rain:2,sky:'thunder'}],'ebike');
  assert.equal(both.factor,'thunder');
  assert.equal(both.disagree,true);
  assert.equal(both.compared,true);
  assert.equal(assessHour([basic,{...basic,air:14}],'ebike').disagree,true);
  assert.equal(assessHour([basic,{...basic,wind:26}],'ebike').disagree,true);
  assert.equal(assessHour([{at:start,sky:'thunder'}],'escooter').grade,'poor');
});
test('three elapsed hours include the last partial slot. No perfect grade with a missing hour',()=>{
  const input={provider:'metNorway' as const,received:start,hours:[0,1,2,3,4].map(i=>({...basic,at:start+i*HOUR,rain:i===3?2:0}))};
  assert.equal(rideOutlook([input],'escooter',start).next.grade,'good');
  const later=rideOutlook([input],'escooter',start+1).next;
  assert.equal(later.grade,'poor');
  assert.equal(later.rain,2);
  assert.equal(later.compared,false);
  input.hours.splice(1,1);
  assert.equal(rideOutlook([input],'escooter',start).next.grade,'unknown');
  assert.equal(rideOutlook([input],'escooter',start+1).next.grade,'poor');
  assert.equal(rideOutlook([],'ebike',start).next.incomplete,true);
});
test('whole local day covers clock changes and after-midnight forecasts without duplicate timestamps',()=>{
  const previous=process.env.TZ;
  try{
    process.env.TZ='Europe/Rome';
    for(const [month,day,count] of [[2,29,23],[5,18,24],[9,25,25]]){
      const late=new Date(2026,month,day,23,30).getTime();
      const model=rideOutlook(sampleForecasts(late),'ebike',late);
      assert.equal(model.days[0].hours.filter(h=>!h.tomorrow).length,count);
      assert.equal(model.days[0].hours.filter(h=>h.tomorrow).length,3);
      assert.equal(new Set(model.days[0].hours.map(h=>h.at)).size,count+3);
      assert.equal(new Date(model.days[0].hours[0].at).getHours(),0);
      assert.equal(model.next.incomplete,false);
      assert.ok(model.days[0].high!>model.days[0].low!);
    }
    process.env.TZ='Asia/Kathmandu';
    const early=new Date(2026,0,1,0,15).getTime();
    const model=rideOutlook(sampleForecasts(early),'ebike',early);
    assert.equal(model.days[0].hours[0].at,model.current);
    assert.equal(model.next.compared,true);
  }finally{if(previous)process.env.TZ=previous;else delete process.env.TZ;}
});
test('weather has a searchable privacy setting and the release is localized',()=>{
  assert.equal(searchSettings('forecast',s=>s)[0].anchor,'rideWeather');
  assert.equal(searchSettings('meteo',s=>t(s,'it'))[0].section,'privacy');
  for(const lang of ['it','es','fr','de','pt'] as const){
    for(const key of ['Ride weather','Next 3 hours','Two forecasts compared','Mixed conditions'])assert.notEqual(t(key,lang),key);
  }
});

function reply(url:string,now=start,headers:Record<string,string>={}){
  return Response.json(url.includes('open-meteo')?openFixture(now):metFixture(now),{headers});
}
test('requests compare providers concurrently, expose partial answers, omit credentials and honor cache expiry',async()=>{
  let now=start;
  const calls:string[]=[];
  const request:typeof fetch=async (url,options)=>{
    calls.push(String(url));
    assert.equal(options?.credentials,'omit');
    assert.equal(options?.referrerPolicy,'no-referrer');
    assert.equal(options?.redirect,'error');
    assert.match(new Headers(options?.headers).get('User-Agent')??'',/^Velunivo\/[\d.]+ \(https:\/\/github.com\/Xarber\/Velunivo\)$/);
    return reply(String(url),start,{'Expires':new Date(start+HOUR).toUTCString()});
  };
  const client=createWeatherClient(true,request,()=>now);
  const changes:WeatherReport[]=[];
  const run=()=>client.read(area,new AbortController().signal,r=>changes.push(r));
  await run();
  assert.ok(changes.some(r=>r.loading && r.forecasts.length===1));
  assert.equal(changes.at(-1)?.forecasts.length,2);
  assert.equal(changes.at(-1)?.loading,false);
  assert.equal(changes.at(-1)?.stale,false);
  now=start+45*60000;await run();assert.equal(calls.length,2);
  now=start+HOUR+60001;await run();assert.equal(calls.length,4);
  client.clear();
  await run();assert.equal(calls.length,6);
});
test('failed sources do not wipe out a valid result. Stale data is labeled, expires and stays local to the area',async()=>{
  let now=start,offline=false,repeat=0;
  const client=createWeatherClient(false,async (url,options)=>{
    assert.equal(options?.headers,undefined);
    repeat++;
    if(offline)throw new Error('offline');
    return reply(String(url));
  },()=>now);
  async function run(target=area,manual=false){
    const changes:WeatherReport[]=[];
    await client.read(target,new AbortController().signal,r=>changes.push(r),manual);
    return changes.at(-1)!;
  }
  assert.equal((await run()).forecasts.length,2);
  now+=35*60000;offline=true;
  const last=await run();
  assert.equal(last.stale,true);
  assert.equal(last.forecasts.length,2);
  assert.equal(last.forecasts[0].received,start);
  await run();
  assert.equal(repeat,4);
  assert.equal((await run({lat:30,lon:12.5})).forecasts.length,0);
  offline=false;
  assert.equal((await run(area,true)).stale,false);
  offline=true;
  now+=2*HOUR;
  assert.equal((await run()).forecasts.length,0);
});
test('when only one service works the result uses that service. Bounded retries respect rate limiting',async()=>{
  let calls=0;
  const client=createWeatherClient(false,async url=>{
    calls++;
    return String(url).includes('open-meteo')?new Response(null,{status:429}):reply(String(url));
  },()=>start);
  const data:WeatherReport[]=[];
  for(let i=0;i<2;i++)await client.read(area,new AbortController().signal,r=>data.push(r),true);
  assert.equal(calls,2);
  const last=data.at(-1)!;
  assert.equal(last.forecasts.length,1);
  assert.equal(last.forecasts[0].provider,'metNorway');
  assert.equal(last.stale,false);
});
test('request failure, non-JSON and oversized responses fail closed',async()=>{
  for(const respond of [()=>new Response('invalid'),()=>Response.json({}),()=>new Response('X'.repeat(500001)),()=>new Response('X',{headers:{'Content-Length':'500001'}})]){
    const client=createWeatherClient(true,async()=>respond(),()=>start);
    const data:WeatherReport[]=[];
    await client.read(area,new AbortController().signal,r=>data.push(r));
    assert.equal(data.at(-1)!.forecasts.length,0);
    assert.equal(data.at(-1)!.loading,false);
  }
});
test('aborted, blurred or disabled fetches do not repopulate cache. A timeout ends the loading state',async()=>{
  let aborted=0;
  const client=createWeatherClient(true,(_url,options)=>new Promise((_,reject)=>{
    options?.signal?.addEventListener('abort',()=>{aborted++;reject(new Error());});
  }),()=>start,20);
  let emitted=0;
  const controller=new AbortController();
  const work=client.read(area,controller.signal,()=>emitted++);
  controller.abort();
  await work;
  await client.read(area,controller.signal,()=>emitted++);
  assert.equal(emitted,1);
  assert.equal(aborted,2);
  const work2=client.read(area,new AbortController().signal,()=>emitted++);
  client.clear();
  await work2;
  assert.equal(emitted,2);
  assert.equal(aborted,4);
  const data:WeatherReport[]=[];
  await client.read(area,new AbortController().signal,r=>data.push(r));
  assert.equal(data.at(-1)!.loading,false);
  assert.equal(data.at(-1)!.forecasts.length,0);
  assert.equal(aborted,6);
});
test('only four rounded areas are kept in process memory',async()=>{
  let calls=0;
  const client=createWeatherClient(false,async url=>{calls++;return reply(String(url));},()=>start);
  for(const lat of [1,2,3,4,1,5,1,2])await client.read({lat,lon:0},new AbortController().signal,()=>{});
  assert.equal(calls,12);
});

test('forecast pages follow calendar dates, year rollover and both daylight-saving days',()=>{
  const previous=process.env.TZ;
  try{
    process.env.TZ='Europe/Rome';
    for(const [month,day,count] of [[2,28,23],[9,24,25],[11,30,24]]){
      const late=new Date(2026,month,day,22,57).getTime();
      const model=rideOutlook(sampleForecasts(late),'escooter',late);
      assert.equal(model.days.length,5);
      assert.equal(model.days[1].hours.length,count);
      assert.equal(model.days[4].start,new Date(2026,month,day+4).getTime());
      assert.equal(model.days[0].hours.at(-1)?.at,model.days[1].hours[1].at);
      for(const date of model.days){
        assert.ok(date.hours.every(h=>h.high!==undefined && h.low!==undefined));
        assert.equal(date.incomplete,false);
      }
    }
  }finally{if(previous)process.env.TZ=previous;else delete process.env.TZ;}
});

test('coverage extends to the last local day, including the final precipitation interval',()=>{
  const fixture=openFixture();
  const base=Date.UTC(2026,11,22);
  const values=fixture.hourly;
  values.time=Array.from({length:168},(_,i)=>(base+i*HOUR)/1000);
  values.temperature_2m=values.time.map(()=>15);
  values.precipitation=values.time.map((_,i)=>i===156?2:0);
  values.wind_speed_10m=values.time.map(()=>15);
  const previous=process.env.TZ;
  try{
    for(const zone of ['Etc/GMT+12','Pacific/Kiritimati','Asia/Kathmandu','Europe/Rome']){
      process.env.TZ=zone;
      const now=Date.UTC(2026,11,23,12,30);
      const parsed=parseWeather('openMeteo',fixture,now)!;
      const outlook=rideOutlook([parsed],'ebike',now);
      assert.equal(outlook.days.length,5,zone);
      assert.equal(outlook.days[4].incomplete,false,zone);
      if(zone==='Etc/GMT+12')assert.equal(outlook.days[4].hours.at(-1)?.rain,2);
    }
  }finally{if(previous)process.env.TZ=previous;else delete process.env.TZ;}
});
test('hourly strip stops at provider coverage and distinguishes sparse slots from a dry forecast',()=>{
  const overnight=new Date(2026,11,23,23,5).getTime();
  const slot=Math.floor(overnight/HOUR)*HOUR;
  const report={provider:'metNorway' as const,received:overnight,hours:[
    {...basic,at:slot,air:12},{...basic,at:slot+HOUR,air:19},{...basic,at:slot+HOUR*7,air:23,rain:undefined},
  ]};
  const {days,next}=rideOutlook([report],'ebike',overnight);
  assert.equal(days.length,2);
  assert.equal(days[0].high,12);
  assert.equal(days[1].high,23);
  assert.equal(days[1].incomplete,true);
  assert.equal(days[1].hours.at(-1)?.grade,'unknown');
  assert.equal(days[1].hours.at(-1)?.rain,undefined);
  assert.equal(next.grade,'unknown');
  assert.equal(next.high,19);
  for(const lang of ['it','es','fr','de','pt'] as const){
    for(const key of ['Previous day','Next day','Today','Tomorrow'])assert.notEqual(t(key,lang),key);
  }
});
test('hour arrows use the visible end after a manual swipe past the earlier selection',()=>{
  assert.equal(adjacentHour(24,5,19,3,1),23);
  assert.equal(adjacentHour(24,5,19,3,-1),19);
  assert.equal(adjacentHour(24,5,18.999,23,1),23);
  assert.equal(adjacentHour(24,5,0,0,-1),0);
  assert.equal(adjacentHour(24,5,0,21,1),4);
  assert.equal(adjacentHour(24,5,0,2,-1),1);
  assert.equal(adjacentHour(24,5,15.4,17,1),18);
  assert.equal(adjacentHour(24,1,1.3,-1,1),1);
});
