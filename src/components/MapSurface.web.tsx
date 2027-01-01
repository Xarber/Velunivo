import {launchClock} from '../core/launchTimings';
import {updateWebRoutes} from '../services/webRoutes';
import {validCenter} from '../core/viewportHint';
import {useReducedMotion} from './WebMotion';
import {imagery,type MapToolsProps} from '../core/mapDisplay';
import {setWebImagery,terrainSource} from '../services/webImagery';
import {isAerialSource,updateAerialDetail} from '../services/aerialDetail';
import {useInitialMapLocation} from '../services/initialMapLocation';
import {useMarkerOpacity} from '../services/useMarkerOpacity';
import {useGhostRiders} from '../services/sampleData';
import {readBadges} from '../core/riderBadges';
import {useDisplayCosmetics} from '../services/rewardTesting';
import {useStore} from '../services/store';
import {arrowPath} from '../core/cosmeticRewards';
import ScratchWebGlow from './ScratchWebGlow';
import {useTransitLines} from '../services/useTransitLines';
import {transitGeometryPaint,transitPaint} from '../core/transitLines';
import {scratchBorders} from '../core/scratchBorders';
import {useScratchViewport} from '../services/useScratchViewport';
import {useScratchLayer} from '../services/useScratchLayer';
import {usePalette} from './ui';
import {useGroupRide} from '../groups/GroupProvider';
import {PeopleMarkers} from '../groups/peopleMarkers.web';
import {MapAreaSelection} from '../core/mapArea';
import {useMapArea} from '../services/useMapArea';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import { routeLayers, routeStroke } from '../core/routeLayers';
import { useCameraTarget } from '../services/useCameraTarget';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as maplibregl from 'maplibre-gl';
import {View} from 'react-native';
import { Route, Coord } from '../core/types';
import { routeBounds } from '../core/geo';
import { serverUrl } from '../services/api';
import {loadWebBase,setWebAppearance} from '../services/webMapPalette';
import {webMapGesture} from '../services/webMapGesture';
export interface MapProps extends MapToolsProps {showGhosts?:boolean;bookmarks?:import('../core/recordings').RideBookmark[];mapBounds?:[number,number,number,number];scratchIndexOverride?:import('../core/scratchMap').ScratchIndex;scratchContext?:import('../services/useScratchLayer').ScratchContext;scratchHighlight?:string[];onScratchTile?(id:string):void;groupRiders?:import('../groups/model').GroupMember[]; areaSelection?:MapAreaSelection; transit?: boolean; trace?: import('../core/routeLayers').MapTrace; completedMeters?: number; overview?: boolean; onPan?(): void; routes: Route[]; selected: Route | null; position?: Coord; positionAt?:number;positionLabel?:string; follow?: boolean; heading?: number; navigating?: boolean; recordingFollow?: boolean; followPadding?: MapProps['fitPadding']; tilted?: boolean; overviewRequest?: number; onPick?(p: Coord,resolution?:number): void; traffic?: boolean; startPoint?: Coord; endPoint?: Coord; planningStops?:import('../core/itinerary').RouteStop[]; offlineMap?: string; fitPadding?: { top: number; bottom: number; left: number; right: number }; }
const noRiders:NonNullable<MapProps['groupRiders']>=[];
const noBookmarks:NonNullable<MapProps['bookmarks']>=[];
export default function BrowserMap({ tools, routes, selected, position, follow, onPick, traffic, startPoint, endPoint, fitPadding, heading = 0, navigating = false, recordingFollow=false, followPadding, tilted = false, overviewRequest = 0, overview = false, onPan, trace, completedMeters, transit, positionLabel,positionAt, planningStops, areaSelection,groupRiders=noRiders,showGhosts=false,bookmarks=noBookmarks,scratchContext,scratchHighlight,onScratchTile,mapBounds,scratchIndexOverride }: MapProps) {
 const initial=useInitialMapLocation();
 const reduced=useReducedMotion();
 const preview=tools==='preview';
 const firstFix=useRef(false);
 const cameraDuration=preview||reduced?0:400;
 const positionOpacity=useMarkerOpacity(positionAt,undefined,positionLabel?.includes('Last known')?.45:1);
 const {ready:viewportReady,bounds:scratchBounds,update:setScratchBounds}=useScratchViewport(),scratch=useScratchLayer(scratchContext,scratchBounds,scratchHighlight,scratchIndexOverride,tilted,viewportReady);
 const transitLines=useTransitLines(viewportReady&&!!transit,scratchBounds);
 const ghosts=useGhostRiders(showGhosts?position:undefined),allRiders=useMemo(()=>showGhosts?[...groupRiders,...ghosts]:groupRiders,[showGhosts,groupRiders,ghosts]);
 const {navigationOptions:savedMapOptions}=useStore();const mapOptions=useDisplayCosmetics(savedMapOptions);const groupVideo=useGroupRide(),peoplePalette=usePalette();
  const div = useRef<HTMLDivElement>(null), map = useRef<maplibregl.Map | null>(null);
  const [loaded, setLoaded] = useState(false), [error, setError] = useState(false);
  const reportArea=useMapArea(areaSelection,loaded,async(x,y)=>{if(!map.current)throw new Error('Map unavailable');const c=map.current.unproject([x,y]);return [c.lng,c.lat];});
  useEffect(()=>{const m=map.current;if(!m||!loaded||!areaSelection)return;m.on('moveend',reportArea);reportArea();return()=>{m.off('moveend',reportArea);};},[areaSelection,loaded,reportArea]);
  const user = useRef<maplibregl.Marker | null>(null), people = useRef<PeopleMarkers | null>(null);
  const hasPosition = !!position;
  const cameraTarget = useCameraTarget(position, heading, !!follow && loaded, JSON.stringify([tilted, followPadding || fitPadding]),recordingFollow);
  const pan = useRef(onPan);
  useEffect(() => { pan.current = onPan; }, [onPan]);
  const resolution=useRef(scratch.geometry.resolution);useEffect(()=>{resolution.current=scratch.geometry.resolution;},[scratch.geometry.resolution]);
  const click = useRef(onPick);
  useEffect(() => { click.current = onPick; }, [onPick]);
  useEffect(() => {
    if (!div.current||!initial.ready) return;
    try {
      maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
      const center = validCenter(position) && follow ? position : startPoint ?? initial.coordinate;
      const m = new maplibregl.Map({container:div.current,center:center??[0,0],zoom:center?13:2,
        interactive:!preview,attributionControl:false,fadeDuration:preview ? 0 : 220});
      map.current = m;
      loadWebBase(m,peoplePalette.dark);
      firstFix.current = false;
      m.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-right');
      const manualMove=webMapGesture(()=>{
        firstFix.current=true;
        pan.current?.();
      });
      m.on('movestart',manualMove);
      m.on('move',manualMove);
      // Collapse the default disclosure once, as soon as the style supplies
      // credits. A deliberate tap before load must stay open.
      function collapseInitialCredit() {
        const credit=m.getContainer().querySelector<HTMLDetailsElement>('details.maplibregl-ctrl-attrib.maplibregl-compact');
        if(!credit?.open)return;
        credit.open=false;
        credit.classList.remove('maplibregl-compact-show');
        m.off('sourcedata',collapseInitialCredit);
        m.off('styledata',collapseInitialCredit);
      }
      m.on('styledata',collapseInitialCredit);
      m.on('sourcedata',collapseInitialCredit);
      m.on('load', () => {
        collapseInitialCredit();
        m.off('sourcedata',collapseInitialCredit);
        m.off('styledata',collapseInitialCredit);
        launchClock.mark('mapReady');
        setLoaded(true);
      }); m.on('error', event=>{
        const source=(event as {sourceId?:string}).sourceId;
        if(source===terrainSource||source===imagery.source||isAerialSource(source))return;
        setError(true);
      });
      m.on('click', e => click.current?.([e.lngLat.lng, e.lngLat.lat],resolution.current));
      const observer = new ResizeObserver(() => m.resize()); observer.observe(div.current);
      return () => { observer.disconnect(); people.current?.clear();people.current=null;user.current?.remove(); user.current = null; map.current=null; m.remove(); };
    } catch { queueMicrotask(() => setError(true)); }
  // Initial coordinate is captured once; live camera updates are separate.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.ready]);
  useEffect(()=>{
    if(loaded&&map.current)setWebAppearance(map.current,peoplePalette.dark || savedMapOptions.satellite);
  },[loaded,peoplePalette.dark,savedMapOptions.satellite]);
  // Use the first live fix immediately, including while style tiles load.
  // Never move a preview, a manually explored area or the planned route.
  useEffect(()=>{
    const m=map.current;
    if (!m || !initial.ready || firstFix.current || !follow || mapBounds || selected || preview || !validCenter(position)) return;
    firstFix.current=true;
    m.jumpTo({center:position,zoom:navigating?16.5:15,bearing:heading,pitch:tilted?50:0,padding:followPadding||fitPadding});
  },[initial.ready,position,follow,mapBounds,selected,preview,navigating,heading,tilted,followPadding,fitPadding]);
  useEffect(()=>{
    const m=map.current;
    if(!loaded||!m)return;
    setWebImagery(m,savedMapOptions.satellite,tilted);
  },[loaded,savedMapOptions.satellite,tilted]);
  useEffect(()=>{
    const m=map.current;
    if(!loaded||!m)return;
    const update=()=>updateAerialDetail(m,savedMapOptions.satellite);
    update();
    if(!savedMapOptions.satellite)return;
    m.on('moveend',update);
    return ()=>{m.off('moveend',update);};
  },[loaded,savedMapOptions.satellite]);
  useEffect(()=>{if(mapBounds&&loaded)map.current?.fitBounds([[mapBounds[0],mapBounds[1]],[mapBounds[2],mapBounds[3]]],{padding:fitPadding||(preview?12:80),maxZoom:16,pitch:tilted?50:0,duration:cameraDuration});},[loaded,mapBounds,fitPadding,tilted,preview,cameraDuration]);
  useEffect(()=>{const m=map.current;if(!m||!loaded||(!scratch.visible&&!transit))return;const update=()=>{const b=m.getBounds();setScratchBounds([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()]);};m.on('move',update);m.on('resize',update);m.on('moveend',update);update();return()=>{m.off('move',update);m.off('resize',update);m.off('moveend',update);};},[loaded,scratch.visible,transit,setScratchBounds]);
  useEffect(()=>{const m=map.current;if(!m||!loaded)return;if(!m.getSource('scratch-map')){
    if(!scratch.visible)return;
    const symbol=m.getStyle().layers.find(l=>l.type==='symbol')?.id;
    m.addSource('scratch-map',{type:'geojson',data:scratch.geometry});m.addLayer({id:'scratch-fill',source:'scratch-map',type:'fill',paint:{'fill-color':['case',['get','highlight'],peoplePalette.accentDark,peoplePalette.accentLight],'fill-opacity':['*',['get','opacity'],scratch.opacity,['case',['get','highlight'],.5,1]]}},symbol);m.addLayer({id:'scratch-reveal',source:'scratch-map',type:'fill',filter:['==',['get','highlight'],true],paint:{'fill-color':peoplePalette.accentDark,'fill-opacity':0}},symbol);m.addSource('scratch-boundaries',{type:'geojson',data:scratchBorders(scratch.geometry)});m.addLayer({id:'scratch-border',source:'scratch-boundaries',type:'line',paint:{'line-color':peoplePalette.accentDark,'line-width':2.4,'line-opacity':1}},symbol);}else{(m.getSource('scratch-map') as maplibregl.GeoJSONSource).setData(scratch.geometry);(m.getSource('scratch-boundaries') as maplibregl.GeoJSONSource).setData(scratchBorders(scratch.geometry));}m.setPaintProperty('scratch-fill','fill-color',['case',['get','highlight'],peoplePalette.accentDark,peoplePalette.accentLight]);m.setPaintProperty('scratch-border','line-color',peoplePalette.accentDark);m.setPaintProperty('scratch-reveal','fill-color',peoplePalette.accentDark);const pick=(e:maplibregl.MapLayerMouseEvent)=>{const id=e.features?.[0]?.properties?.cell;if(onScratchTile&&typeof id==='string'){e.originalEvent.stopPropagation();onScratchTile(id);}};m.on('click','scratch-fill',pick);return()=>{m.off('click','scratch-fill',pick);};},[loaded,scratch.geometry,scratch.opacity,onScratchTile,scratch.visible,peoplePalette.accentDark,peoplePalette.accentLight]);
  useEffect(() => { const m = map.current; if (m && loaded && !mapBounds && !selected && (!follow || !hasPosition) && Math.abs(m.getPitch()-(tilted?50:0))>.1) m.easeTo({ pitch: tilted ? 50 : 0, duration: 350 }); }, [loaded, tilted, selected, follow, hasPosition,mapBounds]);
  useEffect(() => { const m = map.current; if (!m || !loaded) return; if (follow || areaSelection) { m.dragRotate.disable(); m.touchZoomRotate.disableRotation(); m.keyboard.disableRotation(); if(areaSelection)m.touchPitch.disable();else m.touchPitch.enable(); } else { m.dragRotate.enable(); m.touchZoomRotate.enableRotation(); m.keyboard.enableRotation(); m.touchPitch.enable(); } }, [follow, loaded, areaSelection]);
  const paths=useMemo(()=>routeLayers(routes, selected, completedMeters, trace,peoplePalette.accentDark),
    [routes,selected,completedMeters,trace,peoplePalette.accentDark]);
  useEffect(() => {
    if (loaded && map.current) updateWebRoutes(map.current,paths,routeStroke(savedMapOptions.satellite,tilted,'maplibre'));
  }, [loaded,paths,savedMapOptions.satellite,tilted]);
  useEffect(() => {
    const m = map.current; if (!m || !loaded) return;
    if (selected && !follow && (!navigating || overview)) { const [w, s, e, n] = routeBounds(selected.coordinates); m.jumpTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 } }); m.fitBounds([[w, s], [e, n]], { padding: fitPadding || 24, duration: cameraDuration, maxZoom: 17, bearing: 0, pitch: tilted ? 50 : 0 }); }
  }, [routes, selected, loaded, follow, fitPadding, overviewRequest, overview, navigating, tilted, cameraDuration]);
  useEffect(()=>{const m=map.current;if(!m||!loaded)return;const markers=(planningStops??selected?.waypoints??[]).filter(s=>s.coordinate.every(Number.isFinite)).map((stop,i)=>{const el=document.createElement('div');el.textContent=String(i+1);el.title=`${t(`Stop ${i+1}`)} · ${stop.label}`;el.setAttribute('role','img');el.setAttribute('aria-label',el.title);el.style.cssText='width:28px;height:28px;display:flex;align-items:center;justify-content:center;background:'+peoplePalette.accentLight+';border:3px solid white;border-radius:50%;color:white;font:700 14px system-ui;box-shadow:0 2px 6px #0006';return new maplibregl.Marker({element:el}).setLngLat(stop.coordinate).addTo(m);});return()=>markers.forEach(marker=>marker.remove());},[loaded,selected,planningStops,peoplePalette.accentLight]);
  useEffect(() => {
    const m = map.current; if (!m || !loaded) return;
    if (!position) { user.current?.remove(); user.current = null; return; }
    if (!user.current) { const element = document.createElement('div'); element.style.cssText = 'width:42px;height:42px;z-index:20;filter:drop-shadow(0 2px 4px #0005);pointer-events:none'; user.current = new maplibregl.Marker({ element, rotationAlignment: 'map', pitchAlignment: 'viewport' }).setLngLat(position).addTo(m); }
    const element = user.current.getElement(); element.setAttribute('role','img');
    element.setAttribute('aria-label', t(positionLabel || (navigating ? 'Navigation position arrow' : 'Current position')));
    // MapLibre owns the marker element opacity and overwrites direct CSS during camera updates.
    user.current.setOpacity(positionOpacity);
    const artwork=navigating?'nav-'+mapOptions.navigationArrow:'pin-'+mapOptions.locationPin;
    if(element.dataset.artwork!==artwork) {
      element.dataset.artwork=artwork;
      element.innerHTML = navigating ? '<svg viewBox="0 0 40 40" width="42" height="42"><path fill-rule="evenodd" d="'+arrowPath(mapOptions.navigationArrow)+'" fill="#287CF5" stroke="white" stroke-width="3" stroke-linejoin="round"/></svg>' : '<svg viewBox="0 0 40 40" width="42" height="42">'+(mapOptions.locationPin==='halo'?'<circle cx="20" cy="20" r="16" fill="#287CF530"/>':'')+(mapOptions.locationPin==='diamond'?'<path d="M20 7L33 20L20 33L7 20Z" fill="#287CF5" stroke="white" stroke-width="3"/>':'<circle cx="20" cy="20" r="9" fill="#287CF5" stroke="white" stroke-width="3"/>')+'</svg>';
    }
    user.current.setLngLat(position).setRotation(navigating ? heading : 0);

  }, [position, loaded, heading, navigating, positionLabel, mapOptions.navigationArrow,mapOptions.locationPin,positionOpacity]);
  useEffect(() => {
    const m = map.current; if (!m || !loaded || !follow || !cameraTarget) return;
    m.easeTo({ center: cameraTarget.position, zoom: navigating ? 16.5 : 15, bearing: cameraTarget.heading, pitch: tilted ? 50 : 0, padding: followPadding || fitPadding, duration: cameraTarget.duration });
    // Camera targets are coalesced independently of raw sensor/marker updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraTarget]);
  useEffect(() => { const m=map.current; if (!m || !loaded || !m.getSource('openmaptiles')) return;
    if (transit && !m.getLayer('velunivo-transit')) m.addLayer({id:'velunivo-transit',type:'line',source:'openmaptiles','source-layer':'transportation',filter:['match',['get','class'],['rail','transit'],true,false],paint:transitPaint},m.getLayersOrder().find(id=>id.startsWith('ride-')));
    if (!transit && m.getLayer('velunivo-transit')) m.removeLayer('velunivo-transit');
  },[transit,loaded]);
  useEffect(()=>{const m=map.current;if(!m||!loaded)return;const id='velunivo-transit-detail';if(!transit&&!m.getSource(id))return;if(!m.getSource(id))m.addSource(id,{type:'geojson',data:transitLines});else (m.getSource(id) as maplibregl.GeoJSONSource).setData(transitLines);if(transit&&!m.getLayer(id))m.addLayer({id,type:'line',source:id,paint:transitGeometryPaint,layout:{'line-cap':'round','line-join':'round'}},m.getLayersOrder().find(id=>id.startsWith('ride-')));else if(!transit&&m.getLayer(id))m.removeLayer(id);},[loaded,transit,transitLines]);
  useEffect(() => {
    const m = map.current; if (!m || !loaded || !serverUrl) return;
    if (traffic && !m.getSource('traffic')) {
      m.addSource('traffic', { type: 'raster', tiles: [`${serverUrl}/traffic/{z}/{x}/{y}.png`], tileSize: 256 });
      m.addLayer({ id: 'traffic', type: 'raster', source: 'traffic', paint: { 'raster-opacity': .7 } }, m.getLayersOrder().find(id=>id.startsWith('ride-')));
    } else if (!traffic && m.getLayer('traffic')) { m.removeLayer('traffic'); m.removeSource('traffic'); }
  }, [traffic, loaded]);
  useEffect(() => {
    const m = map.current; if (!m || !loaded) return;
    const data: GeoJSON.FeatureCollection<GeoJSON.Point> = { type: 'FeatureCollection', features: [startPoint, endPoint].filter((p): p is Coord => !!p).map(p => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } })) };
    const source = m.getSource('planning') as maplibregl.GeoJSONSource | undefined;
    if (source){source.setData(data);m.setPaintProperty('planning','circle-color',peoplePalette.accentLight);} else { m.addSource('planning', { type: 'geojson', data }); m.addLayer({ id: 'planning', source: 'planning', type: 'circle', paint: { 'circle-radius': 7, 'circle-color': peoplePalette.accentLight, 'circle-stroke-width': 3, 'circle-stroke-color': '#fff' } }); }
    if (!selected && startPoint && !follow) { if (endPoint) { const [w, s, e, n] = routeBounds([startPoint, endPoint]); m.fitBounds([[w,s],[e,n]], { padding: fitPadding || 45, maxZoom: 16, bearing: 0, pitch: tilted ? 50 : 0, duration: cameraDuration }); } else m.easeTo({ center: startPoint, zoom: scratchContext==='viewer'?16:13, padding: fitPadding, bearing: 0, pitch: tilted ? 50 : 0, duration: cameraDuration }); }
  }, [startPoint, endPoint, loaded, selected, follow, cameraDuration, fitPadding, tilted,scratchContext,peoplePalette.accentLight]);
  useEffect(()=>{const m=map.current;if(!m||!loaded)return;
    people.current??=new PeopleMarkers((element,position)=>new maplibregl.Marker({element,anchor:'bottom'}).setLngLat(position).addTo(m));
    people.current.update(allRiders.map(r=>r.id===groupVideo.selfId&&mapOptions!==savedMapOptions?{...r,locationPin:mapOptions.locationPin,profileBadges:readBadges(mapOptions.profileBadges,mapOptions.profileBadge)}:r),groupVideo.videoFeeds,groupVideo.videoEnabled,peoplePalette.accent,peoplePalette.dark,navigating?groupVideo.pinVideo:undefined);
  },[mapOptions,savedMapOptions,groupVideo.selfId,allRiders,loaded,groupVideo.videoEnabled,groupVideo.videoFeeds,peoplePalette.accent,peoplePalette.dark,groupVideo.pinVideo,navigating]);
  useEffect(()=>{const m=map.current;if(!m||!loaded)return;const markers=bookmarks.slice(0,1000).map(bookmark=>{const el=document.createElement('div');el.setAttribute('role','img');el.setAttribute('aria-label',bookmark.name);el.title=bookmark.name;el.innerHTML='<svg width="28" height="32" viewBox="0 0 28 32"><path fill-rule="evenodd" d="M5 2H23V29L14 23L5 29Z" fill="'+peoplePalette.accentLight+'" stroke="white" stroke-width="2"/></svg>';return new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat(bookmark.coordinate).addTo(m);});return()=>markers.forEach(marker=>marker.remove());},[bookmarks,loaded,peoplePalette.accentLight]);
  return <View style={{ flex: 1, zIndex: 0 }}><ScratchWebGlow map={map} loaded={loaded} geometry={scratch.geometry} opacity={scratch.opacity} loop={scratch.glowLoop}/><style>{`.velunivo-map .maplibregl-ctrl-top-right { top: 123px; right: 56px; left: 0; }
      .velunivo-map .maplibregl-ctrl-attrib-inner { max-height: 120px; overflow-y: auto; }
      .velunivo-map .maplibregl-ctrl-attrib-button:after { content: ''; position: absolute; inset: -9px; }
      @media (orientation: landscape) {
        .velunivo-map .maplibregl-ctrl-top-right { top: 4px; right: 8px; left: min(45%, 360px); }
        /* The speed sign occupies the upper right. Keep the disclosure and
           its scrollable text in the map lane, above the bottom toolbar. */
        .velunivo-map[data-ride-map] .maplibregl-ctrl-top-right {
          top: min(calc(58% - 22px), 314px);
          right: calc(8px + env(safe-area-inset-right, 0px));
          left: min(61%, calc(380px + env(safe-area-inset-left, 0px)));
        }
        .velunivo-map[data-ride-map] .maplibregl-ctrl-attrib-inner {
          max-height: clamp(36px, calc(42vh - 84px), 120px);
          overflow-wrap: anywhere;
        }
      }
      .velunivo-map.velunivo-preview .maplibregl-ctrl-top-right { top: 0; right: 0; left: 0; }
      .velunivo-map.velunivo-preview .maplibregl-ctrl-attrib { pointer-events: auto; margin: 8px; max-width: calc(100% - 16px); }
      .velunivo-map.velunivo-preview .maplibregl-ctrl-attrib-inner { max-height: 84px; }
      `}</style><div ref={div} className={preview?'velunivo-map velunivo-preview':'velunivo-map'}
       data-ride-map={tools==='toolbar'||undefined} style={{ position: 'absolute', inset: 0 }} />{error && <Text style={{ position: 'absolute', top: 8, left: 8, right: 8, padding: 8, backgroundColor: '#fff', color: '#536671', fontSize: 12 }}>Map resources unavailable. Route geometry and ETA remain available.</Text>}</View>;
}

// Keep thumbnail rendering in the same deferred MapLibre bundle.
export {requestThumbnail} from '../services/webMapThumbnails';
