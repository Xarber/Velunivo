import {launchClock} from '../core/launchTimings';
import {imagery,imageryPaint,routeViewport,type MapToolsProps} from '../core/mapDisplay';
import {useInitialMapLocation} from '../services/initialMapLocation';
import {useMarkerOpacity} from '../services/useMarkerOpacity';
import {useGhostRiders} from '../services/sampleData';
import {navigationArrowAssets} from './navigationArrowAssets';
import {useStore} from '../services/store';
import {useDisplayCosmetics} from '../services/rewardTesting';
import {usePalette} from './ui';
import {useTransitLines} from '../services/useTransitLines';
import {transitGeometryPaint,transitPaint} from '../core/transitLines';
import {VectorScratchOverlay} from './ScratchOverlay';
import {useScratchViewport} from '../services/useScratchViewport';
import {useScratchLayer} from '../services/useScratchLayer';
import GroupPin from './GroupPin';
import {type MapAreaSelection,pickerPadding} from '../core/mapArea';
import {useMapArea} from '../services/useMapArea';
import {View} from 'react-native';
import Text from './LocalizedText';
import {t} from '../i18n/core';
import { routeLayers, routeStroke } from '../core/routeLayers';
import { useCameraTarget } from '../services/useCameraTarget';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { Images, Map, Camera, GeoJSONSource, Layer, CameraRef, MapRef, RasterSource, Marker } from '@maplibre/maplibre-react-native';
import { Coord, Route } from '../core/types';
import { routeBounds } from '../core/geo';
import { serverUrl } from '../services/api';
import PositionArrow from './PositionArrow';
import { mapStyle } from './mapConfig';
import {useNativeMapStyle} from '../services/useNativeMapStyle';
export interface MapProps extends MapToolsProps {showGhosts?:boolean;bookmarks?:import('../core/recordings').RideBookmark[];mapBounds?:[number,number,number,number];scratchIndexOverride?:import('../core/scratchMap').ScratchIndex;scratchContext?:import('../services/useScratchLayer').ScratchContext;scratchHighlight?:string[];onScratchTile?(id:string):void;groupRiders?:import('../groups/model').GroupMember[]; areaSelection?:MapAreaSelection; offlineStyle?: string; transit?: boolean; trace?: import('../core/routeLayers').MapTrace; completedMeters?: number; overview?: boolean; onPan?(): void; routes: Route[]; selected: Route | null; position?: Coord; positionAt?:number;positionLabel?:string; follow?: boolean; heading?: number; navigating?: boolean; recordingFollow?: boolean; followPadding?: MapProps['fitPadding']; tilted?: boolean; overviewRequest?: number; onPick?(p: Coord,resolution?:number): void; traffic?: boolean; startPoint?: Coord; endPoint?: Coord; planningStops?:import('../core/itinerary').RouteStop[]; fitPadding?: { top: number; bottom: number; left: number; right: number }; }
export default function RideMap({ routes, selected, position, follow, onPick, traffic, startPoint, endPoint, fitPadding, heading = 0, navigating = false, recordingFollow=false, followPadding, tilted = false, overviewRequest = 0, overview = false, onPan, trace, completedMeters, offlineStyle, transit, positionLabel,positionAt, planningStops, areaSelection,groupRiders=[],showGhosts=false,bookmarks=[],scratchContext,scratchHighlight,onScratchTile,mapBounds,locationPicker,scratchIndexOverride }: MapProps) {
 const initial=useInitialMapLocation();
 const positionOpacity=useMarkerOpacity(positionAt,undefined,positionLabel?.includes('Last known')?.45:1);
  const p=usePalette(),base=useNativeMapStyle(p.dark,offlineStyle),cosmetic=useDisplayCosmetics(useStore().navigationOptions);
  const {ready:viewportReady,bounds:scratchBounds,update:setScratchBounds}=useScratchViewport(),scratch=useScratchLayer(scratchContext,scratchBounds,scratchHighlight,scratchIndexOverride,tilted,viewportReady);
  const transitLines=useTransitLines(viewportReady&&!!transit&&!offlineStyle,scratchBounds);
  const ghosts=useGhostRiders(showGhosts?position??startPoint:undefined),allRiders=showGhosts?[...groupRiders,...ghosts]:groupRiders;
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const [ready, setReady] = useState(false),[viewport,setViewport]=useState({width:0,height:0});
  const reportArea=useMapArea(areaSelection,ready,async(x,y)=>{if(!map.current)throw new Error('Map unavailable');return map.current.unproject([x,y]);});
  const boundsPadding=locationPicker?pickerPadding(viewport,areaSelection?.rect,fitPadding):fitPadding;
  useEffect(()=>{
    if(!mapBounds || !ready || (locationPicker && !boundsPadding))return;
    camera.current?.fitBounds(mapBounds,{
      padding:boundsPadding??{top:120,bottom:120,left:60,right:60},
      pitch:tilted?50:0,duration:locationPicker?0:400,
    });
  },[mapBounds,ready,boundsPadding,tilted,locationPicker]);
  const hasPosition = !!position;
  const cameraTarget = useCameraTarget(position, heading, !!follow && ready, JSON.stringify([tilted, followPadding || fitPadding,viewport.width,viewport.height]),recordingFollow);
  const previousTilt=useRef(tilted);
  useEffect(() => { const changed=previousTilt.current!==tilted;previousTilt.current=tilted;let cancelled = false; if ((!navigating||changed) && ready && !mapBounds && !selected && (!follow || !hasPosition)) void map.current?.getCenter().then(center => { if (!cancelled) camera.current?.easeTo({ center, pitch: tilted ? 50 : 0, duration: 350 }); }).catch(() => {}); return () => { cancelled = true; }; }, [ready, tilted, selected, follow, hasPosition,mapBounds,navigating]);
  const routeView=useMemo(()=>routeViewport(selected?.coordinates,fitPadding),[selected?.coordinates,fitPadding]);
  useEffect(()=>{
    if(ready && routeView && !follow && (!navigating || overview)){
      camera.current?.fitBounds(routeView.bounds,{padding:routeView.padding,duration:500,bearing:0,pitch:tilted?50:0});
    }
  },[ready,routeView,follow,overviewRequest,overview,navigating,tilted]);
  useEffect(() => { if (ready && !selected && startPoint && !follow) { if (endPoint) camera.current?.fitBounds(routeBounds([startPoint, endPoint]), { padding: fitPadding, duration: 400, bearing: 0, pitch: tilted ? 50 : 0 }); else camera.current?.easeTo({ center: startPoint, zoom: scratchContext==='viewer'?16:13, padding: fitPadding, bearing: 0, pitch: tilted ? 50 : 0, duration: 400 }); } }, [ready, selected, startPoint, endPoint, follow, fitPadding, tilted,scratchContext]);
  useEffect(() => {
    if (follow && cameraTarget) camera.current?.easeTo({ center: cameraTarget.position, zoom: navigating ? 16.5 : 15, bearing: cameraTarget.heading, pitch: tilted ? 50 : 0, padding: followPadding || fitPadding, duration: cameraTarget.duration });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraTarget]);
  const stroke=routeStroke(cosmetic.satellite,tilted,'maplibre');
  const paths=useMemo(()=>routeLayers(routes,selected,completedMeters,trace,p.accentDark).map(r=>({...r,data:{type:'Feature' as const,properties:{},geometry:{type:'LineString' as const,coordinates:r.coordinates}}})),[routes,selected,completedMeters,trace,p.accentDark]);
  if(!initial.ready||(!base&&!ready))return <View style={{flex:1,backgroundColor:p.bg}}/>;
  return <Map onLayout={e=>{const {width,height}=e.nativeEvent.layout;setViewport(old=>old.width===width&&old.height===height?old:{width,height});}} onRegionIsChanging={e=>{if(scratch.visible||transit)setScratchBounds(e.nativeEvent.bounds);if(e.nativeEvent.userInteraction)onPan?.();}} onRegionDidChange={e=>{if(e.nativeEvent.userInteraction)onPan?.();reportArea();setScratchBounds(e.nativeEvent.bounds);}} ref={map} onDidFinishLoadingMap={() => {launchClock.mark('mapReady');setReady(true);}} onRegionWillChange={e => { if (e.nativeEvent.userInteraction) onPan?.(); }} style={{ flex: 1 }} mapStyle={base??mapStyle} touchRotate={!follow&&!areaSelection} touchPitch={!areaSelection} attributionPosition={{ top: 130, right: 16 }} logoPosition={{ top: 170, right: 16 }} onPress={e => onPick?.(e.nativeEvent.lngLat,scratch.geometry.resolution)}>
    <Camera ref={camera} initialViewState={routeView??{ bounds: initial.coordinate?[initial.coordinate[0]-.01,initial.coordinate[1]-.01,initial.coordinate[0]+.01,initial.coordinate[1]+.01]:[-100,-50,100,50], padding: { top: 40, bottom: 40, left: 40, right: 40 } }} />
    {/* Custom and downloaded styles need a stable insertion point even when the scratch index is empty. */}
    <Layer id="velunivo-overlay-start" type="background" paint={{'background-opacity':0}}/>
    {ready&&cosmetic.satellite&&<RasterSource id={imagery.source} tiles={imagery.tiles}
      maxzoom={imagery.maxzoom} tileSize={imagery.tileSize} attribution={imagery.attribution}>
      <Layer id={imagery.layer} type="raster" paint={imageryPaint}
        beforeId={!offlineStyle&&mapStyle.includes('openfreemap.org/styles/liberty')?'building-3d':'velunivo-overlay-start'}/>
    </RasterSource>}
    <VectorScratchOverlay geometry={scratch.geometry} opacity={scratch.opacity} loop={scratch.glowLoop} onPick={onScratchTile}/>
    {ready && transit && !offlineStyle && mapStyle.includes('openfreemap.org') && <Layer beforeId={paths[0]?.id ? `${paths[0].id}-outline` : undefined} id="velunivo-transit" source="openmaptiles" source-layer="transportation" type="line" filter={['match',['get','class'],['rail','transit'],true,false]} paint={transitPaint} />}
    {ready&&transit&&!offlineStyle&&<GeoJSONSource id="velunivo-transit-detail" data={transitLines}><Layer id="velunivo-transit-detail-line" type="line" paint={transitGeometryPaint} layout={{'line-cap':'round','line-join':'round'}} beforeId={paths[0]?.id ? `${paths[0].id}-outline` : undefined}/></GeoJSONSource>}
    {traffic && serverUrl && <RasterSource id="traffic" tiles={[`${serverUrl}/traffic/{z}/{x}/{y}.png`]} tileSize={256}><Layer id="velunivo-traffic" beforeId={paths[0]?.id ? `${paths[0].id}-outline` : undefined} type="raster" paint={{ 'raster-opacity': .7 }} /></RasterSource>}
    {paths.map(r => <GeoJSONSource key={r.id} id={r.id} data={r.data}><Layer id={`${r.id}-outline`} type="line" paint={{ 'line-color': r.outline, 'line-width': stroke.outline }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} /><Layer id={`${r.id}-line`} type="line" paint={{ 'line-color': r.color, 'line-width': stroke.line }} layout={{ 'line-cap': 'round', 'line-join': 'round' }} /></GeoJSONSource>)}
    {selected && <GeoJSONSource id="endpoints" data={{ type: 'FeatureCollection', features: [selected.coordinates[0], selected.coordinates.at(-1)!].map((p, i) => ({ type: 'Feature' as const, properties: { end: i }, geometry: { type: 'Point' as const, coordinates: p } })) }}><Layer type="circle" paint={{ 'circle-radius': 7, 'circle-color': p.accentLight, 'circle-stroke-width': 3, 'circle-stroke-color': '#FFFFFF' }} /></GeoJSONSource>}
    {!!bookmarks.length&&<GeoJSONSource id="ride-bookmarks" data={{type:'FeatureCollection',features:bookmarks.map(b=>({type:'Feature' as const,properties:{name:b.name},geometry:{type:'Point' as const,coordinates:b.coordinate}}))}}><Layer type="circle" paint={{'circle-radius':8,'circle-color':p.accentLight,'circle-stroke-width':2,'circle-stroke-color':'#FFFFFF'}}/></GeoJSONSource>}
    {(startPoint || endPoint) && <GeoJSONSource id="planning" data={{ type: 'FeatureCollection', features: [startPoint, endPoint].filter((p): p is Coord => !!p).map(p => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: p } })) }}><Layer type="circle" paint={{ 'circle-radius': 7, 'circle-color': p.accentLight, 'circle-stroke-width': 3, 'circle-stroke-color': '#FFFFFF' }} /></GeoJSONSource>}
    {(planningStops??selected?.waypoints??[]).filter(s=>s.coordinate.every(Number.isFinite)).map((stop,i)=><Marker key={`stop-${i}`} id={`stop-${i}`} lngLat={stop.coordinate} accessibilityLabel={`${t(`Stop ${i+1}`)} · ${stop.label}`}><View style={{width:30,height:30,alignItems:'center',justifyContent:'center',backgroundColor:p.accentLight,borderWidth:3,borderColor:'#FFFFFF',borderRadius:15}}><Text style={{color:'#FFFFFF',fontWeight:'800'}}>{i+1}</Text></View></Marker>)}
    {allRiders.filter(r=>r.position).map(r=><Marker key={r.id} id={`group-${r.id}`} lngLat={r.position!} anchor="bottom" accessibilityLabel={r.name}><View collapsable={false} style={{width:66,height:70,alignItems:'center'}}><GroupPin rider={r} interactive={navigating}/></View></Marker>)}
        <Images images={{'nav-classic':navigationArrowAssets.classic,'nav-chevron':navigationArrowAssets.chevron,'nav-compass':navigationArrowAssets.compass}}/>
    {position&&navigating&&<GeoJSONSource id="navigation-symbol" data={{type:'FeatureCollection',features:[{type:'Feature',properties:{},geometry:{type:'Point',coordinates:position}}]}}><Layer key={cosmetic.navigationArrow} type="symbol" paint={{'icon-opacity':positionOpacity}} layout={{'icon-image':`nav-${cosmetic.navigationArrow}`,'icon-size':1,'icon-rotate':heading,'icon-rotation-alignment':'map','icon-pitch-alignment':'viewport','icon-allow-overlap':true,'icon-ignore-placement':true}}/></GeoJSONSource>}
    {position&&!navigating&&<Marker id={`position-${cosmetic.locationPin}`} lngLat={position}><PositionArrow navigating={false} rotation={cosmetic.locationPin==='diamond'?45:0}/></Marker>}
  </Map>;
}
