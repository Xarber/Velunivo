// SPDX-License-Identifier: AGPL-3.0-only
import React,{memo,useCallback,useEffect,useMemo,useState} from 'react';
import {View} from 'react-native';
import {replayCamera} from '../core/replayLayout';
import type {RecordedRide,RideSample} from '../core/recordings';
import {prepareReplay,replayFrameAt,type ReplayFrame} from '../core/rideReplay';
import {ScratchReplay} from '../core/scratchReplay';
import {createVehicle} from '../core/vehicles';
import {distanceLeft,displaySpeed} from '../core/rideView';
import {replayObservations} from '../core/replayPath';
import {useReplayPath} from '../services/useReplayPath';
import {t} from '../i18n/core';
import {goBack} from '../services/navigation';
import {scratchMap} from '../services/scratchMap';
import {presentationRides,rideSamples} from '../services/rideHistory';
import {useReplayClock} from '../services/useReplayClock';
import {useStore} from '../services/store';
import Text from './LocalizedText';
import RideMap from './RideMap';
import MapControls from './MapControls';
import SpeedBadges from './SpeedBadges';
import VehicleTelemetryPanel from './VehicleTelemetryPanel';
import ReplayDock,{ReplayMapLayer,useReplayLayout} from './ReplayDock';
import {ReplayBookmarks,ReplayValue} from './ReplayDetails';
import {Button,usePalette} from './ui';

const ReplayMap=memo(RideMap);
type Recording={ride:RecordedRide;samples:RideSample[];frames:ReplayFrame[]};

export default function RecordedRideReplay({id}:{id:string}){
  const p=usePalette(),{navigationOptions:n,updateNavigationOptions}=useStore();
  const [recording,setRecording]=useState<Recording>();
  const [error,setError]=useState(''),[attempt,retry]=useState(0);
  const [showScratch,setShowScratch]=useState(n.scratchEnabled);
  const [scratchReplay,setScratchReplay]=useState<ScratchReplay>();
  const [scratchFailed,setScratchFailed]=useState(false);
  const [follow,setFollow]=useState(true),[overview,setOverview]=useState(false),[overviewRequest,setOverviewRequest]=useState(0);
  const onPan=useCallback(()=>setFollow(false),[]);
  const {ride,frames}=recording??{};
  const duration=frames?.at(-1)?.at??0;
  const clock=useReplayClock(duration);
  const {elapsed,focused}=clock;
  const layout=useReplayLayout('ride-replay',focused);
  const {panel,insets,padding,expanded}=layout;

  useEffect(()=>{
    if(!focused||recording)return;
    let current=true;
    async function read(){
      const ride=(await presentationRides()).find(r=>r.id===id);
      if(!current)return;
      if(!ride){setError('Recorded ride not found.');return;}
      const samples=await rideSamples(ride);
      if(!current)return;
      const frames=await prepareReplay(ride,samples,()=>current);
      if(frames&&current)setRecording({ride,samples,frames});
    }
    void read().catch(()=>{if(current)setError('Could not load this replay.');});
    return ()=>{current=false;};
  },[id,focused,recording,attempt]);

  // A slow or unavailable exploration archive must never block the replay.
  useEffect(()=>{
    if(!recording||!showScratch||scratchReplay||!focused)return;
    let current=true;
    async function prepare({ride,samples}:Recording){
      await scratchMap.load();
      if(!current)return;
      const prepared=await ScratchReplay.create(ride,samples,scratchMap.getSnapshot().index,()=>current);
      if(current)setScratchReplay(prepared);
    }
    void prepare(recording).catch(()=>{if(current)setScratchFailed(true);});
    return ()=>{current=false;};
  },[recording,showScratch,scratchReplay,focused]);
  const scratched=useMemo(()=>showScratch?scratchReplay?.seek(elapsed):undefined,[scratchReplay,elapsed,showScratch]);
  const frame=frames&&replayFrameAt(frames,elapsed);
  const vehicle=useMemo(()=>ride&&{...createVehicle(ride.vehicle.kind,ride.vehicle.id),...ride.vehicle},[ride]);
  const points=useMemo(()=>replayObservations(frames??[]),[frames]);
  const fallback=useMemo(()=>ride?.trace?.length?ride.trace:ride?.preview.length?[ride.preview]:undefined,[ride]);
  const {route,routes,trace,path}=useReplayPath(points,fallback,id,ride?.name??'',focused&&!id.startsWith('sample-'));
  const position=useMemo(()=>path.positionAt(elapsed)??frame?.fix?.coordinate,[path,elapsed,frame]);
  const camera=replayCamera(follow,overview,!!position);
  const historicalNow=(ride?.startedAt??0)+elapsed;
  const tools=focused&&<MapControls inline={panel.inlineTools} right={12+insets.right} top={insets.top+68}
    follow={follow} compass={n.compass} tilted={n.tilted} overview={overview}
    resume={()=>{setOverview(false);setFollow(true);}} toggleCompass={()=>updateNavigationOptions({compass:!n.compass})}
    toggleTilt={()=>updateNavigationOptions({tilted:!n.tilted})} onOverview={()=>{setOverview(true);setOverviewRequest(v=>v+1);}}/>;

  return <View style={{flex:1,backgroundColor:p.bg}} onLayout={layout.onLayout}>
    <ReplayMapLayer covered={layout.covered}>
      {focused&&ride&&<ReplayMap tools="toolbar" bookmarks={ride.bookmarks} scratchContext={scratched?'ride':undefined}
        scratchIndexOverride={scratched?.index} scratchHighlight={scratched?.highlight} routes={routes} selected={route}
        position={position} trace={trace} follow={camera.follow} onPan={onPan}
        heading={(n.compass?frame?.compassHeading:frame?.travelHeading)??0} navigating tilted={n.tilted}
        overview={camera.overview} overviewRequest={overviewRequest} fitPadding={padding} followPadding={padding}/>}
      {frame&&vehicle&&<View style={{position:'absolute',top:insets.top+(panel.side?12:72),
        left:panel.side?undefined:12+insets.left,right:panel.side?insets.right+16:undefined}}>
        <SpeedBadges route={null} profile={vehicle} fix={frame.fix} now={historicalNow} unit={n.unit} simulation recorded={frame.telemetry}/>
      </View>}
      {!panel.inlineTools&&tools}
    </ReplayMapLayer>
    <ReplayDock title={ride?.name||t('Ride replay')} layout={layout} clock={clock}
      backLabel="Back to recorded rides" onBack={()=>goBack('/offline/rides')}
      controls={panel.inlineTools&&tools} distance={frame?distanceLeft(frame.meters,n.unit):undefined}
      loading={!ride&&!error} error={error} retry={()=>{setError('');retry(v=>v+1);}}>
      {expanded&&ride&&vehicle&&<>
        {(path.local>0||path.guided>0)&&<Text style={{color:p.muted,fontSize:13}}>Street alignment is estimated. Your recorded distance is unchanged.</Text>}
        {ride.estimatedSpeed&&<Text style={{color:p.dark?'#FFBF71':'#924D0B',fontSize:13}}>GPS speed estimates may be inaccurate.</Text>}
        {!!ride.groupRiders?.length&&<View>
          <ReplayValue icon="people-outline" label="Group riders" value={String(ride.groupRiders.length)}/>
          <Text translate={false} style={{color:p.text,fontSize:14}}>{ride.groupRiders.map(r=>r.name).join(' · ')}</Text>
        </View>}
        <Button title={t('Scratch map')} icon="grid-outline" secondary={!showScratch}
          onPress={()=>{setScratchFailed(false);setShowScratch(v=>!v);}}/>
        {scratchFailed&&showScratch&&<Text accessibilityRole="alert" style={{color:p.muted}}>Scratch map could not be loaded.</Text>}
        <ReplayBookmarks ride={ride} duration={duration} seek={ms=>clock.send({type:'seek',ms})}/>
        {frame?.telemetry&&<VehicleTelemetryPanel rideFix={frame.fix} vehicleId={vehicle.id} snapshot={frame.telemetry} timestamp={historicalNow}/>}
        <View>
          <ReplayValue icon="speedometer-outline" label="GPS speed" value={frame?.fix?.speed!=null?
            displaySpeed(frame.fix.speed*3.6,n.unit).toFixed(1)+' '+(n.unit==='mi'?'mph':'km/h'):t('Not recorded')}/>
          <ReplayValue icon="compass-outline" label="Compass" value={frame?.sample.compass?
            Math.round(frame.sample.compass.heading)+'°':t('Not recorded')}/>
          {n.developerMode&&(['accelerometer','gyroscope'] as const).map(metric=>{
            const value=frame?.sample[metric];
            return <ReplayValue key={metric} icon={metric==='accelerometer'?'pulse-outline':'sync-outline'}
              label={metric==='accelerometer'?'Acceleration':'Rotation'}
              value={value?[value.x,value.y,value.z].map(v=>v.toFixed(2)).join(', '):t('Not recorded')}/>;
          })}
        </View>
      </>}
    </ReplayDock>
  </View>;
}
