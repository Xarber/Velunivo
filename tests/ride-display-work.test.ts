// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {displaySnapshot} from '../src/bluetooth/displaySnapshot';
import type {BridgeSnapshot} from '../src/bluetooth/types';
import {batteryCosts, batteryPlan, batteryReserve, connectedPlanningCharge} from '../src/core/batteryPlan';
import {dashboardReading} from '../src/bluetooth/policy';
import type {Route} from '../src/core/types';
import {createVehicle} from '../src/core/vehicles';

const vehicle = {...createVehicle('escooter','v'),rangeKm:20,maxSpeed:25,ridingLimit:25,cruiseFactor:.8};
const route:Route = {id:'r',name:'Route',kind:'bike',source:'gpx',coordinates:[[12.49,41.89],[12.59,41.89]],elevation:[1,60],steps:[],details:{},warnings:[]};
const now = 1_000_000;
const initial:BridgeSnapshot = {state:'connected',message:'',vehicleId:vehicle.id,connectedAt:now-50,extensions:{},fields:{
  batteryPercent:{source:'vehicle',unit:'%',timestamp:now,value:77},
  speed:{source:'vehicle',unit:'m/s',timestamp:now,value:3},
  charging:{source:'vehicle',unit:'boolean',timestamp:now,value:false}
}};

test('speed and battery tiles ignore unrelated packets while activity reads keep the complete snapshot',()=>{
  let live = initial;
  const speed = displaySnapshot(()=>live, vehicle.id,'speed');
  const battery = displaySnapshot(()=>live,vehicle.id,'battery');
  const activity = displaySnapshot(()=>live,vehicle.id,'activity');
  const silent = displaySnapshot(()=>{throw Error('replay consulted live data');},vehicle.id,false);
  const oldSpeed = speed(), oldBattery = battery();
  assert.equal(silent().state,'idle');
  assert.equal(oldSpeed.fields.batteryPercent,undefined);
  assert.equal(oldBattery.fields.speed,undefined);
  for(let i=0;i<10000;i++){
    live={...live,message:String(i),fields:{...live.fields, speed:{...initial.fields.speed!},
      signal:{source:'vehicle',timestamp:now+i,value:-40-i%35,unit:'dBm'}}};
    assert.equal(speed(),oldSpeed);
    assert.equal(battery(),oldBattery);
    assert.equal(activity(),live);
  }
  live={...live,fields:{...live.fields,speed:{...live.fields.speed!,timestamp:now+3001}}};
  assert.equal(dashboardReading(oldSpeed,vehicle.id,'speed',now+3001),undefined);
  assert.equal(dashboardReading(speed(),vehicle.id,'speed',now+3001)?.value,3);
  assert.equal(battery(),oldBattery);
  const refreshed = speed();
  live={...live,fields:{...live.fields,charging:{...live.fields.charging!,value:true}}};
  assert.notEqual(battery(),oldBattery);
  assert.equal(speed(),refreshed);
});

test('same-value changes in provenance and freshness, reconnects and missing data are significant',()=>{
  let live = initial;
  const battery = displaySnapshot(()=>live,vehicle.id,'battery');
  let previous=battery();
  const changed=(value:BridgeSnapshot)=>{
    live=value;
    assert.notEqual(battery(),previous);
    previous=battery();
    assert.equal(previous,battery());
  };
  assert.equal(connectedPlanningCharge(previous,vehicle.id,now+30001),null);
  const original=initial.fields.batteryPercent!;
  changed({...live,fields:{batteryPercent:{...original,timestamp:now+30001}}});
  assert.equal(connectedPlanningCharge(previous,vehicle.id,now+30001),77);
  changed({...live,fields:{batteryPercent:original}});
  changed({...live,fields:{batteryPercent:{...original,source:'simulator'}}});
  assert.equal(connectedPlanningCharge(previous,vehicle.id,now),null);
  changed({...live,fields:{batteryPercent:original}});
  changed({...live,fields:{batteryPercent:{...original,unit:'V'}}});
  assert.equal(connectedPlanningCharge(previous,vehicle.id,now),null);
  changed({...live,fields:{batteryPercent:original}});
  changed({...live,fields:{batteryPercent:{...original,value:0}}});
  assert.equal(connectedPlanningCharge(previous,vehicle.id,now),0);
  changed({...live,simulated:true});
  assert.equal(connectedPlanningCharge(previous,vehicle.id,now),null);
  changed({...live,simulated:false,state:'disconnected'});
  assert.equal(connectedPlanningCharge(previous,vehicle.id,now),null);
  changed(initial);
  changed({...live,connectedAt:now});
  changed({...live,fields:{}});
  changed({...initial,vehicleId:'another'});
  assert.deepEqual(battery().fields,{});
  assert.equal(battery().state,'idle');
  changed(initial);
});

test('changing available charge and reserve no longer revisit route geometry',()=>{
  let reads=0;
  const trip={...route,get coordinates(){reads++;return route.coordinates;}};
  const cost=batteryCosts(trip,vehicle,true)!;
  const count=reads;
  assert.ok(count>0);
  for(let i=0;i<1000;i++){
    const available=i%101;
    const reserve=i%51;
    const current=batteryReserve(cost,available,reserve)!;
    assert.equal(current.warning,current.needed+reserve>available);
    assert.equal(current.remaining,available-current.needed);
  }
  assert.equal(reads,count);
  assert.deepEqual(batteryReserve(cost,78),batteryPlan(route,vehicle,78,15,true));
  assert.equal(batteryReserve(cost,-1)?.available,null);
  assert.equal(batteryReserve(cost,NaN)?.remaining,null);
  assert.equal(batteryReserve(cost,105)?.available,null);
  assert.equal(batteryReserve(cost,null,99)?.reserve,50);
  assert.equal(batteryReserve(cost,33,-2)?.reserve,0);
  assert.equal(batteryCosts(trip,{...vehicle,id:'sharing-scooter'}),null);
  assert.equal(reads,count);
  assert.equal(batteryPlan(route,{...vehicle,rangeKm:0},60),null);
  const custom=batteryCosts(route,vehicle,true,{...route,coordinates:[[12.59,41.89],[12.58,41.89]],elevation:undefined});
  assert.ok(custom && custom.returnNeeded < cost.returnNeeded);
  assert.equal(batteryCosts(route,vehicle)?.returnNeeded,0);
});
