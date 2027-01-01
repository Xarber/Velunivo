import OptimizeStops from '../../components/OptimizeStops';
import {phoneForm,usePanelKeyboard} from '../../components/KeyboardPage';
import {useM365RideControls} from '../../bluetooth/plugins/useM365RideControls';
import ShfwRideControls from '../../components/ShfwRideControls';
import VehicleLockControls from '../../components/VehicleLockControls';
import PluginCards from '../../plugins/PluginCards';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import InfoButton from '../../components/InfoButton';
import {retainedMapFix, maneuverDistance, arrivalTime , forwardHeading, freshFix, distanceLeft, displaySpeed , displayableFix} from '../../core/rideView';
import {setRideScreen,getRideScreen} from '../../services/rideLock';
import {browserSidePanel,browserToolbar,exploreBottomInset,rideSheetLayout} from '../../core/adaptiveChrome';
import {useMapHeaderTop} from '../../services/useMapHeaderTop';
import VehicleBatteryBadge from '../../components/VehicleBatteryBadge';
import JoinRequestBanner from '../../components/JoinRequestBanner';
import BatteryPlanWarning from '../../components/BatteryPlanWarning';
import RegroupWarning from '../../components/RegroupWarning';
import RideBookmarkButton from '../../components/RideBookmarkButton';
import {useMapBrowsing} from '../../services/useMapBrowsing';
import {exploreAlternatives} from '../../services/explorationRouting';
import VehicleCareNotice from '../../components/VehicleCareNotice';
import GroupCameraPreview from '../../components/GroupCameraPreview';
import {useGroupActivity} from '../../groups/useGroupActivity';
import {subscribeGroupNavigation,takeGroupNavigation} from '../../groups/navigationRequest';
import GroupRiding from '../../components/GroupRiding';
import {useRideGroup} from '../../groups/useRideGroup';
import ArrivalScreen from '../../components/ArrivalScreen';
import RidingPrompt from '../../components/RidingPrompt';
import {coordinateLabel} from '../../services/coordinateLabels';
import {subscribeRideSimulation,takeRideSimulation} from '../../services/developerRide';
import ReorderRows from '../../components/ReorderRows';
import {nearestSavedPlace} from '../../core/tripNames';
import {useRideHeading} from '../../services/useRideHeading';
import {profileActivityFields} from '../../services/profileActivity';
import {activityExtras} from '../../core/activityTelemetry';
import {getHostPresence,subscribeHostPresence} from '../../sharing/hostPresence';
import {publicError} from '../../core/publicErrors';
import {t} from '../../i18n/core';
import Text from '../../components/LocalizedText';
import {useRememberMapPosition} from '../../services/initialMapLocation';
import {minimumRideDistance} from '../../core/recordings';
import TripSharing from '../../components/TripSharing';
import {routeLink} from '../../sharing/routeLinks';
import {useGroupRide} from '../../groups/GroupProvider';
import {shareLink} from '../../sharing/shareLink';
import MapControls from '../../components/MapControls';
import {receiveMapLink} from '../../sharing/mapInbox';
import { router, useLocalSearchParams, useIsFocused } from 'expo-router';
import screenshotRoute from '../../../scripts/screenshot-route.json';
import { useNavigationActivity } from '../../services/useNavigationActivity';
import React, { useCallback, useLayoutEffect, useState, useEffect, useEffectEvent, useMemo, useRef, useSyncExternalStore } from 'react';
import {View, ScrollView, Pressable, Modal, Platform, StyleSheet, useWindowDimensions} from 'react-native';
import { SafeAreaView, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import {getCurrentPositionAsync} from '../../services/positionSource';
import * as Haptics from 'expo-haptics';
import {useScreenWake} from '../../services/useScreenWake';
import TurnDirection from '../../components/TurnDirection';
import { RouteActions, RouteDirections, RouteTabs } from '../../components/RoutePicker';
import ActionMenu, { MenuAction } from '../../components/ActionMenu';
import { Journey } from '../../core/places';
import { cumulative , parseCoordinate } from '../../core/geo';
import RideMap from '../../components/RideMap';
import SpeedBadges from '../../components/SpeedBadges';
import MotionView from '../../components/MotionView';
import SwipeArea from '../../components/SwipeArea';
import ExploreSheet, {SheetBody,SheetScroll} from '../../components/ExploreSheet';
import {SheetGrip,dragSurface} from '../../components/SheetGrip';
import {sheetBounds,sheetCommand,stopHeight,type SheetStop} from '../../core/sheetGesture';
import type {SheetHandle} from '../../components/ExploreSheetTypes';
import NativeTabSafeOverlay, { BottomInsetApplied, usesLiquidGlassTabs } from '../../components/NativeTabSafeOverlay';
import RouteWarning from '../../components/RouteWarning';
import ExternalMapsWarning from '../../components/ExternalMapsWarning';
import { ExternalNavigation } from '../../core/externalMaps';
import GlassSurface from '../../components/GlassSurface';
import { useLocation } from '../../services/useLocation';
import {useDeferredHomeMap} from '../../services/introduction';
import Brand from '../../components/Brand';
import {BlurTargetView} from 'expo-blur';
import RideWeather from '../../components/RideWeather';
import VehicleTelemetryPanel from '../../components/VehicleTelemetryPanel';
import RideDashboard from '../../components/RideDashboard';
import { requestWebCompass, useHeading } from '../../services/useHeading';
import FrequentRides from '../../components/FrequentRides';
import VehicleSelector from '../../components/VehicleSelector';
import {useBluetoothLease,useBluetoothPreferences,useBluetoothDisplay} from '../../bluetooth/react';
import {routeEnergyLabel} from '../../core/energy';
import ScheduleControl from '../../components/ScheduleControl';
import { scheduleSummary } from '../../core/schedule';
import EndpointPicker from '../../components/EndpointPicker';
import PlannerPanel from '../../components/PlannerPanel';
import {InlineAction} from '../../components/InsetRows';
import {DirectionVolume, RideControlSummary} from '../../components/RideControlSummary';
import { Button, IconButton, usePalette, PaletteProvider } from '../../components/ui';
import { useStore, useRoutePace } from '../../services/store';
import { serverUrl, fetchItinerary, enrichElevation } from '../../services/api';
import { shareTrack } from '../../services/files';
import { useRideRecorder } from '../../services/useRideRecorder';
import { useDownloadedMaps } from '../../services/useDownloadedMaps';
import { useRide } from '../../services/useRide';
import { useMotion } from '../../services/useSensors';
import { estimate, minutes } from '../../core/eta';
import {remainingStops,RouteStop,reorderPoints} from '../../core/itinerary';
import { Coord, Fix, Route } from '../../core/types';
function SummaryArea({limit,children}:{limit?:number;children:React.ReactNode}){
  // At large text sizes the whole summary may need to scroll. The header
  // still owns the expand gesture and tap action.
  return limit===undefined ? <View style={dragSurface}>{children}</View>
    : <ScrollView style={{maxHeight:limit,flexShrink:1}} keyboardShouldPersistTaps="handled">{children}</ScrollView>;
}
function Awake() { useScreenWake(); return null; }
export default function Explore() {
  const weatherBackdrop=useRef<View>(null);
  const focused=useIsFocused();
  const p = usePalette(), { height, width, fontScale } = useWindowDimensions();

  const landscape=width>height;const wide = width >= 700||landscape, insets = useSafeAreaInsets();
  const [sheetStop,setSheetStop]=useState<SheetStop>(()=>Platform.OS==='web' && wide ? 1:0);
  const [sheetTracking,setSheetTracking]=useState(false);
  const sheetRef=useRef<SheetHandle>(null);
  const beginSheetDrag=useCallback(()=>setSheetTracking(true),[]);
  const settleSheet=useCallback((stop:SheetStop)=>{
    setSheetStop(stop);
    setSheetTracking(false);
  },[]);
  const setPanelOpen=useCallback((open:boolean)=>settleSheet(open?1:0),[settleSheet]);
  const panelOpen=sheetStop!==0;
  const [plannerDragging,setPlannerDragging]=useState(false);
  const labelRequests=useRef(new Map<string,number>());
  function cancelLabel(key:string){labelRequests.current.set(key,(labelRequests.current.get(key)||0)+1);}
  function cancelLabels(){for(const key of labelRequests.current.keys())cancelLabel(key);}
  const [externalJourney, setExternalJourney] = useState<ExternalNavigation | null>(null);
  const warningSimulation = useRef(false);
  const [warningRoute, setWarningRoute] = useState<Route | null>(null);
  const focusedPoint = useRef<import('react-native').TextInput | null>(null);
  const [mapHeight, setMapHeight] = useState(height);
  const [overlayHeight, setOverlayHeight] = useState(height);
  const glassTabs = usesLiquidGlassTabs();
  const controlsHeight = Math.min(mapHeight, overlayHeight);
  const bottomObstruction = Math.max(0, mapHeight - controlsHeight);
  const [panelHeaderHeight,setPanelHeaderHeight]=useState(72);
  const [panelFooterHeight,setPanelFooterHeight]=useState(66);
  const [plannerContentHeight,setPlannerContentHeight]=useState(0);

  const [trafficAvailable, setTrafficAvailable] = useState(Platform.OS === 'ios');
  const [departure, setDeparture] = useState('');
  const [scheduleMode, setScheduleMode] = useState<'depart' | 'arrive'>('depart');
  useEffect(() => { if (serverUrl) fetch(`${serverUrl}/health`).then(r => r.json()).then(r => setTrafficAvailable(!!r.trafficConfigured)).catch(() => {}); }, []);
  const { routes, selected, select, setRoutes, profile, save, ready, lockVehicle, vehicleLocked, navigationOptions, updateNavigationOptions, pendingJourney, requestJourney, places } = useStore();
  const [actions, setActions] = useState<MenuAction[] | null>(null), [turnList, setTurnList] = useState(false), [previewPin, setPreviewPin] = useState<Coord | undefined>();
  const [notice, setNotice] = useState('');
  const [planner, setPlanner] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const explorationCache=useRef(new Map<string,Route>()),explorationAttempts=useRef(new Map<string,number>()),explorationRequest=useRef(0);const [exploring,setExploring]=useState(false),[retryingExploration,setRetryingExploration]=useState(false);
  const [optimizing,setOptimizing]=useState(false);
  const [optimized,setOptimized]=useState<{stops:RouteStop[];mode:'bike'|'car'}>();
  const [stops,setStops]=useState<RouteStop[]>([]),[stopPick,setStopPick]=useState<number|null>(null);
  const selectedRef=useRef(selected);useEffect(()=>{selectedRef.current=selected;},[selected]);
  const activeRef=useRef(false);
  const reroutePending=useRef<Route|null>(null);
  const [start, setStart] = useState('Current location'), [end, setEnd] = useState('');
  const [startPoint, setStartPoint] = useState<Coord | undefined>(), [endPoint, setEndPoint] = useState<Coord | undefined>();
  const [gpsStart, setGpsStart] = useState(true), [locating, setLocating] = useState(false), [optionsOpen, setOptionsOpen] = useState(false);
  const [turnCardHeight,setTurnCardHeight]=useState(0);
  const [overview, setOverview] = useState(false), [overviewRequest, setOverviewRequest] = useState(0);
  const locationRequest = useRef(0), planRequest = useRef(0);
  const overviewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow] = useState(Date.now());
  const headerTop=useMapHeaderTop();const webLeft=insets.left,webRight=insets.right;
  const cancelRecording=useRef<()=>void>(()=>{});
  const recordingAccept = useRef<(fix: Fix, arrived?: boolean, guide?:Coord[]) => void | Promise<void>>(() => {});
  const pickerTouched=useRef(false),[pickerFocus,setPickerFocus]=useState<Coord>();
  const [picking, setPicking] = useState<'start' | 'end' | null>(null), [follow, setFollow] = useState(true);
  const groupCode = useGroupRide().code;
  const ride = useRide(selected, profile, navigationOptions, (fix,arrived,guide) => recordingAccept.current(fix,arrived,guide),()=>cancelRecording.current(),groupCode || selected?.kind==='track' ? undefined : reroute), motion = useMotion((navigationOptions.motion && (ride.mode === 'gps'||ride.mode==='simulation')) || (navigationOptions.recordRides && ride.mode === 'gps'));
  const active = ride.mode === 'gps'||ride.mode==='simulation', g = ride.progress;
  const mapBrowsing=useMapBrowsing(active,resumeFollowing);
  const { capture,plan:plannerIntent } = useLocalSearchParams<{capture?:string;plan?:string}>();
  useEffect(()=>{if(plannerIntent==='1'&&focused){openPlanner();router.setParams({plan:undefined});}},[plannerIntent,focused]); // eslint-disable-line react-hooks/exhaustive-deps
  const capturePrepared=useRef(false),captureStarted=useRef(false);
  useEffect(()=>{
    // Simulator QA builds only. Production IPA/APK/web ignore this URL.
    if(process.env.EXPO_PUBLIC_CAPTURE_FIXTURES!=='1'||capture!=='navigation'||!ready||capturePrepared.current)return;
    capturePrepared.current=true;
    const route=screenshotRoute as unknown as Route;setRoutes([route]);select(route);
    updateNavigationOptions({voice:false,volume:'off',liveActivities:false,recordRides:false});
    setPanelOpen(false);setFollow(true);
  },[capture,ready,select,setRoutes,updateNavigationOptions,setPanelOpen]);
  useEffect(()=>{
    if(process.env.EXPO_PUBLIC_CAPTURE_FIXTURES!=='1'||capture!=='navigation'||!capturePrepared.current||captureStarted.current||selected?.id!==screenshotRoute.id)return;
    captureStarted.current=true;ride.start(true);
  },[capture,selected,ride]);

  useRoutePace(!!selected||!!pendingJourney||planner||busy);
  const expandedPanel=panelOpen || sheetTracking;
  const previewing=!!selected&&!active&&!busy&&!pendingJourney&&!planner;
  const panelP = p;
  const deferMap = useDeferredHomeMap() && !active && !planner && !pendingJourney && !selected && !picking;
  const live = useLocation(focused&&ride.mode === 'idle');
  useEffect(()=>{if(!picking||pickerTouched.current||pickerFocus||!live.fix)return;const coordinate=live.fix.coordinate;const timer=setTimeout(()=>setPickerFocus(coordinate),0);return()=>clearTimeout(timer);},[picking,pickerFocus,live.fix]);
  const pickerBounds=useMemo<[number,number,number,number]|undefined>(()=>picking&&pickerFocus?[pickerFocus[0]-.006,pickerFocus[1]-.004,pickerFocus[0]+.006,pickerFocus[1]+.004]:undefined,[picking,pickerFocus]);
  const mapFix = active ? ride.fix : live.fix;
  const mapPosition = retainedMapFix(mapFix,now) ? mapFix!.coordinate : undefined;
  useRememberMapPosition(active && ride.mode!=='gps'?undefined:mapPosition);
  const visibleRoutes = useMemo(() => active && selected ? [selected] : routes, [active, selected, routes]);
  const keyboardPanel=usePanelKeyboard(focused && expandedPanel && !picking && !active,
    Math.min(mapHeight,overlayHeight),insets.top,12,planner);
  const expandedMax=active?(landscape?Math.max(100,controlsHeight-insets.top-100):Math.min(controlsHeight*.6,480)):Math.max(180,controlsHeight-insets.top-112);
  const narrowBrowser=Platform.OS==='web'&&!wide&&!active&&!picking;
  const sheet=rideSheetLayout(width-webLeft-webRight,Math.min(mapHeight,overlayHeight),headerTop,fontScale,landscape,wide,width<380?14:20);
  const sheetLimit=active?expandedMax:narrowBrowser?Math.min(expandedMax,Math.max(128,controlsHeight-headerTop-134)):Math.min(expandedMax,sheet.limit);
  const stackActions=!active&&sheet.stack;
  const homePair=!active&&!selected&&!endPoint&&!end.trim();
  const inlinePair=homePair&&!stackActions;
  const bottomInset=exploreBottomInset(insets.bottom,glassTabs,active||vehicleLocked);
  const overlay=Math.min(mapHeight,overlayHeight);
  const floating=Platform.OS==='web' && browserSidePanel(width,height);
  const desktopTop=active?insets.top+32+turnCardHeight:headerTop+64;
  const sheetTop=keyboardPanel ? overlay-keyboardPanel.height-keyboardPanel.bottom :
    floating && desktopTop+sheet.bottom+260<=overlay ? desktopTop : Math.max(insets.top+6,headerTop);
  const fullHeight=keyboardPanel?.height??Math.max(100,overlay-sheetTop-sheet.bottom);
  const screen=planner?'planner':previewing?'preview':active?'navigation':'home';
  const unavailable=!!keyboardPanel||plannerDragging||busy||!!pendingJourney||!focused||!!picking;
  // Both resting and moving geometry use the actual pinned rows. The
  // compact stop is independent of the scroll view's content and offset.
  const minimum=Math.min(fullHeight,panelHeaderHeight+(planner?0:panelFooterHeight));
  const summaryLimit=Math.max(54,fullHeight-panelHeaderHeight-60);
  const preferred=previewing?Math.min(sheetLimit,Math.max(220,controlsHeight*(wide ? .78 : .55)))
    :planner?Math.min(sheetLimit,panelHeaderHeight+(plannerContentHeight||sheetLimit))
    :Math.min(sheetLimit,Math.max(minimum+136,fullHeight*.54));
  const bounds=sheetBounds(minimum,preferred,fullHeight);
  const twoStops=bounds.middle===bounds.full;
  const visibleStop=twoStops&&sheetStop===1?2:sheetStop;
  const snapSheet=useCallback((next:SheetStop)=>{
    sheetRef.current?.snap(sheetCommand(next,visibleStop,twoStops));
  },[visibleStop,twoStops]);
  const target=keyboardPanel?.height??(!planner&&!active&&(busy||pendingJourney)?minimum:stopHeight(sheetStop,bounds));
  const visiblePanelHeight=panelOpen||keyboardPanel?target:undefined;
  const sheetWidth=wide&&active?(landscape?Math.min(340,width*.42):390):sheet.column;
  const covered=!floating && panelOpen && target===fullHeight && !sheetTracking && !picking && !keyboardPanel;
  // A new task, keyboard or rotation takes ownership of its own available frame.
  useLayoutEffect(()=>()=>setSheetTracking(false),[screen,fullHeight,unavailable,floating]);
  const toolbar=narrowBrowser?browserToolbar(headerTop,controlsHeight,visiblePanelHeight??176):undefined;
  const following = follow && !overview && !previewPin && (active || (!selected && !startPoint && !picking));
  const freeLook = !active && focused && following && !covered && navigationOptions.compass;
  const compass = useHeading(!!mapPosition && (freeLook || (active && (navigationOptions.compass ||
    (navigationOptions.recordRides && ride.mode === 'gps')))),freeLook);
  const direction = forwardHeading(selected, g?.index, freshFix(mapFix, now) ? mapFix : null);
  const {preferences:bluetoothPreferences}=useBluetoothPreferences();
  useBluetoothLease(profile.id,ride.mode==='gps' || (ride.mode==='simulation' && navigationOptions.developerMode && bluetoothPreferences.simulateTelemetry));
  useM365RideControls(ride.mode==='gps',profile.id,ride.fix);
  const recorder = useRideRecorder(ride.mode === 'gps', navigationOptions.recordRides, g?.arrived === true, selected, profile, motion, compass, navigationOptions.askBatteryUsage,minimumRideDistance(selected)); useEffect(() => { recordingAccept.current = recorder.accept;cancelRecording.current=recorder.cancel; }, [recorder.accept,recorder.cancel]);
  const offlineMap = useDownloadedMaps(navigationOptions.downloadedMaps, mapPosition, selected);
  activeRef.current=ride.mode==='gps';
  const compassFresh = navigationOptions.compass && compass.heading !== null;
  const resolvedHeading=useRideHeading(mapFix,compass,navigationOptions.compass,direction,now,`${selected?.id||'map'}-${ride.mode}`,freeLook);
  const heading=resolvedHeading.heading,headingSource=ride.mode==='simulation'?'Demo travel direction':resolvedHeading.source;
  const precise = freshFix(ride.fix, now);
  useEffect(() => {if(!focused&&!active)return; const clock = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(clock); }, [focused,active]);
  useEffect(() => () => { if (overviewTimer.current) clearTimeout(overviewTimer.current); }, []);
  useEffect(() => { if(!active)return;setRideScreen('/');lockVehicle(true);return()=>{if(getRideScreen()==='/')lockVehicle(false);}; }, [active, lockVehicle]);
  const fitPadding = useMemo(() => {
    if (picking) return { top: 100, bottom: 55 + bottomObstruction, left: 24, right: 24 };
    if(wide&&active)return {top:insets.top+12,bottom:insets.bottom+12,left:Math.min(width*.42,364)+insets.left,right:72+insets.right};
    if (wide && !active) return { top: 90, bottom: 45 + bottomObstruction, left: insets.left + sheet.mapLeft, right: insets.right + 60 };
    return { top: active ? 145 : 115, bottom: bottomObstruction + (active ? 205 : Math.min((visiblePanelHeight ?? 176) + 25, controlsHeight * .5)), left: 24, right: 70 };
  }, [insets.top,insets.bottom,insets.left,insets.right,width,wide,sheet.mapLeft, active, picking, visiblePanelHeight, controlsHeight, bottomObstruction]);
  const followPadding = useMemo(() => ({ ...fitPadding, top: fitPadding.top + (landscape?0:Math.max(0, (mapHeight - fitPadding.top - fitPadding.bottom) * .42)) }), [fitPadding, mapHeight,landscape]);
  const along = active && g && !g.offRoute ? g.along : 0;
  const eta = useMemo(() => selected ? estimate(selected, profile, along) : null, [selected, profile, along]);
  const energyLabel = useMemo(() => selected && eta ? routeEnergyLabel(selected, profile, along) : null, [selected, profile, along, eta]);
  useGroupActivity(active,async()=>{if(await recorder.finish()===false)return false;ride.stop();lockVehicle(false);return true;});
  const groupRide=useRideGroup(active,mapPosition??null,selected,mapFix?.timestamp);
  useLayoutEffect(()=>{
    // Cancel a solo detour already in flight when the leader creates a
    // group. Everyone keeps the geometry distributed at admission.
    if(!groupCode)return;
    planRequest.current++;
    if (reroutePending.current) {
      reroutePending.current=null;
      setWarningRoute(null);
    }
  },[groupCode]);
  const activityEnabled = active && !g?.arrived && navigationOptions.liveActivities;
  const bluetoothSnapshot = useBluetoothDisplay(profile.id, activityEnabled && Platform.OS !== 'web' && 'activity');
  const sharingPresence=useSyncExternalStore(subscribeHostPresence,getHostPresence,getHostPresence);
  const activityProps = useMemo<import('../../core/liveActivity').NavigationActivity>(()=>({...(ride.mode==='gps'?profileActivityFields(profile.id,now):{}),...activityExtras(bluetoothSnapshot,bluetoothPreferences,profile.id,sharingPresence,now),...(groupRide.code?{groupCount:groupRide.snapshot?.members.length}:{}),updatedAt:ride.mode==='simulation'?now:ride.fix?.timestamp,turn:(ride.mode === 'simulation' ? 'Simulation · ' : '') + (g?.offRoute ? 'Off route · stop safely to replan' : g?.next?.text || 'Follow the route'),symbol:g?.next?.sign === 4 || g?.next?.sign===5 ? 'flag.fill' : g?.next?.sign && g.next.sign < 0 ? 'arrow.turn.up.left' : g?.next?.sign && g.next.sign > 0 ? 'arrow.turn.up.right' : 'arrow.up',distance:g?.maneuverMeters === undefined ? '—' : maneuverDistance(g.maneuverMeters,navigationOptions.unit),arrival:eta ? arrivalTime(eta.seconds,now) : '—',minutes:eta ? minutes(eta.seconds) : '—',remaining:eta ? distanceLeft(eta.meters,navigationOptions.unit) : '—'}),[g,eta,now,navigationOptions.unit,ride.mode,bluetoothSnapshot,bluetoothPreferences,profile.id,sharingPresence,ride.fix?.timestamp,groupRide.code,groupRide.snapshot]);
  const activity = useNavigationActivity(activityEnabled, activityProps);
  const run = async (task: () => Promise<unknown>) => { try { await task(); } catch (e) { setNotice(e instanceof Error ? e.message : String(e)); } };
  async function plan(journey?: Journey) {
    const request = ++planRequest.current;explorationRequest.current++;explorationCache.current.clear();explorationAttempts.current.clear();setExploring(false); setError(''); setExternalJourney(null); setBusy(true);
    try {
      const plannedStops=journey ? journey.stops??[] : stops;
      if(plannedStops.some(s=>s.coordinate.some(n=>!Number.isFinite(n))))throw new Error('Choose a location for every stop.');
      let a: Coord, b: Coord;
      if (journey) a = journey.startCurrent ? await resolveCurrentLocation() : journey.start;
      else if (gpsStart) a = await resolveCurrentLocation();
      else { try { a = startPoint || parseCoordinate(start); } catch { throw new Error('Search your start address and choose a result, or pick your start on the map.'); } }
      try { b = journey?.end || (end === 'Current location' ? await currentArrival() : endPoint || parseCoordinate(end)); } catch { throw new Error('Search your destination and choose a result, or pick it on the map.'); }
      const readable=(label:string,c:Coord)=>{try{parseCoordinate(label);return coordinateLabel(c,places);}catch{return Promise.resolve(label);}};
      const [firstLabel,lastLabel,itinerary]=await Promise.all([readable(journey?.startLabel||start,a),readable(journey?.endLabel||end,b),Promise.all(plannedStops.map(async s=>({...s,label:await readable(s.label,s.coordinate)})))]);
      if(request!==planRequest.current)return;
      const results = await Promise.allSettled([fetchItinerary(a, b, itinerary, 'bike', profile), fetchItinerary(a, b, itinerary, 'car', profile)]);
      if (request !== planRequest.current) return;
      const good: Route[] = [], failures: string[] = [];
      results.forEach((r, i) => r.status === 'fulfilled' ? good.push({ ...r.value, startLabel:firstLabel,endLabel:lastLabel }) : failures.push(`${i === 0 ? 'Bicycle' : 'Car-road'}: ${r.reason.message}`));
      if (good.length) { void Promise.all(good.map(enrichElevation)).then(enriched=>{if(request===planRequest.current&&!activeRef.current){setRoutes(enriched);const current=selectedRef.current;if(!current?.exploration)select(enriched.find(r=>r.id===current?.id)||enriched[0]);}});setPreviewPin(undefined);setRoutes(good);select(good.find(r=>r.kind===(journey?journey.preferredKind:optimized?.stops===stops?optimized.mode:undefined))??good[0]);setPlanner(false);setPanelOpen(true); }
      else { setExternalJourney({ start: a, end: b, stops:itinerary.map(s=>s.coordinate), errors: failures }); setPlanner(false); }
      setError(failures.join('\n'));
    } catch (e) { if (request === planRequest.current) {
      setError(e instanceof Error ? e.message : String(e));
      if(journey){setPlanner(true);setPanelOpen(true);}
    } }
    finally { if (request === planRequest.current) setBusy(false); }
  }
  const receiveJourney=useEffectEvent((j:Journey)=>{
    if(active || pendingJourney!==j)return;
    requestJourney(null);
    cancelLabels();cancelPendingLocation();setPicking(null);setStopPick(null);
    setPlanner(false);setPanelOpen(false);setRoutes([]);select(null);setWarningRoute(null);
    setStart(j.startLabel); setEnd(j.endLabel); setStartPoint(j.startCurrent ? undefined : j.start); setEndPoint(j.end); setGpsStart(!!j.startCurrent); setDeparture('');setStops(j.stops||[]); setPreviewPin(undefined);
    if(j.sharedTrack){
      planRequest.current++;
      explorationRequest.current++;
      setExploring(false);setBusy(false);setError('');setNotice('');setExternalJourney(null);
      setRoutes([j.sharedTrack]);select(j.sharedTrack);setPanelOpen(true);
      return;
    }
    void plan(j);
  });
  useEffect(()=>{
    if(!pendingJourney||active)return;
    // Let the pending state paint. Cleanup also prevents a duplicate GPS
    // request on a Strict Mode remount or when a newer share arrives.
    const handoff=setTimeout(()=>receiveJourney(pendingJourney),0);
    return ()=>clearTimeout(handoff);
  },[pendingJourney,active]);
  function normalCandidate(){return routes.find(r=>r.id===selected?.id||r.id===selected?.explorationBaseId||explorationCache.current.get(r.id)?.id===selected?.id)??selected;}
  async function chooseExploration(retry=false){const base=normalCandidate();if(!base||active||exploring)return;if(selected?.exploration&&!retry){explorationRequest.current++;select(base);return;}const cached=explorationCache.current.get(base.id);if(cached&&!retry){select(cached);return;}const request=++explorationRequest.current,planToken=planRequest.current;setRetryingExploration(retry);setExploring(true);try{const attempt=explorationAttempts.current.get(base.id)||0;explorationAttempts.current.set(base.id,attempt+1);const extra=await exploreAlternatives([base],profile,()=>request===explorationRequest.current&&planToken===planRequest.current&&!activeRef.current,attempt,cached);if(request!==explorationRequest.current||planToken!==planRequest.current)return;if(extra[0]){const result={...extra[0],explorationBaseId:base.id};explorationCache.current.set(base.id,result);select(result);}else setNotice('No different exploration route found. Your current route is kept.');}catch{if(request===explorationRequest.current)setNotice('No different exploration route found. Your current route is kept.');}finally{if(request===explorationRequest.current)setExploring(false);}}
  useEffect(()=>()=>{explorationRequest.current++;},[]);
  function shareRoute() { if (!selected) return; const r=selected; setActions([{title:'Save to Library',icon:'bookmark-outline',onPress:()=>void run(async()=>{await save(r);setNotice('Saved to your Library.');})},{title:'Share route link',icon:'link-outline',onPress:()=>void run(()=>shareLink(routeLink(r),'Shared route'))},{title:'Open external maps',icon:'open-outline',onPress:()=>{setActions(null);setExternalJourney({start:r.coordinates[0],end:r.coordinates.at(-1)!,stops:r.waypoints?.map(s=>s.coordinate),errors:[]});}},...(navigationOptions.developerMode?[{title:'Export GPX',icon:'share-outline' as const,onPress:()=>void run(()=>shareTrack(r.coordinates))}]:[])]); }
  async function resolveCurrentLocation(updateStart=true) {
    const request = ++locationRequest.current;
    if (ride.mode === 'simulation' && freshFix(ride.fix, Date.now())) { const coordinate = ride.fix!.coordinate; if(!updateStart)return coordinate; setStart('Simulation location'); setStartPoint(coordinate); setGpsStart(false); return coordinate; }
    if (live.fix && live.fix.accuracy <= 100 && Date.now() - live.fix.timestamp <= 15000) { if(!updateStart)return live.fix.coordinate; setStart('Current location'); setStartPoint(live.fix.coordinate); setGpsStart(true); return live.fix.coordinate; }
    const permission = Platform.OS === 'web' ? null : await Location.requestForegroundPermissionsAsync();
    if (permission && permission.status !== 'granted') throw new Error('Allow precise location to use your current position.');
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pos: Location.LocationObject;
    try { pos = await Promise.race([getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('GPS took too long. Try again or choose a start on the map.')), 20000); })]); } finally { if (timer) clearTimeout(timer); }
    if (pos.coords.accuracy === null || pos.coords.accuracy > 100) throw new Error('GPS is too approximate. Enable precise location or choose a start on the map.');
    if (request !== locationRequest.current) throw new Error('Location request cancelled after the start changed.');
    const coordinate: Coord = [pos.coords.longitude, pos.coords.latitude]; if(!updateStart)return coordinate; setStart('Current location'); setStartPoint(coordinate); setGpsStart(true); return coordinate;
  }
  async function currentArrival() { const old={start,startPoint,gpsStart}; const c=await resolveCurrentLocation(); setStart(old.start);setStartPoint(old.startPoint);setGpsStart(old.gpsStart);return c; }
  function picked(c:Coord){if(!picking)return;const target=picking,index=stopPick,key=index!==null?`stop-${index}`:target;
    const initial=nearestSavedPlace(c,places)?.name||`${c[1].toFixed(6)}, ${c[0].toFixed(6)}`;
    if(index!==null)setStops(v=>v.map((s,i)=>i===index?{coordinate:c,label:initial}:s));else if(target==='start'){manualStart();setStart(initial);setStartPoint(c);}else{setEnd(initial);setEndPoint(c);}
    cancelLabel(key);const request=labelRequests.current.get(key);setStopPick(null);setPicking(null);setPlanner(true);
    void coordinateLabel(c,places).then(label=>{if(labelRequests.current.get(key)!==request)return;if(index!==null)setStops(v=>v.map((s,i)=>i===index?{...s,label}:s));else if(target==='start')setStart(label);else setEnd(label);});
  }
  function cancelPendingLocation() { locationRequest.current++; setLocating(false); }
  function manualStart() {cancelLabel('start'); cancelPendingLocation();setError(''); setGpsStart(false); }
  useEffect(()=>subscribeGroupNavigation(()=>{if(selected&&takeGroupNavigation(selected.id)){
    planRequest.current++;explorationRequest.current++;
    cancelPendingLocation();cancelLabels();requestJourney(null);setBusy(false);setExploring(false);
    setStart(selected.startLabel||'Ride start');setEnd(selected.endLabel||'Destination');
    setStartPoint(selected.coordinates[0]);setEndPoint(selected.coordinates.at(-1));setGpsStart(false);
    setStops(selected.waypoints||[]);setPicking(null);setPreviewPin(undefined);setPlanner(false);
    setOptionsOpen(false);setWarningRoute(null);setExternalJourney(null);setError('');setNotice('');
    setPanelOpen(false);resumeFollowing();ride.start();if(active)ride.retryGPS();}}),[selected]); // eslint-disable-line react-hooks/exhaustive-deps
  function beginRide(simulate = false, confirmed = false) {if(exploring||busy)return; if (vehicleLocked && !active) {setNotice('Finish your trip recording in Library before starting navigation.');return;} if (!confirmed && selected?.safetyWarnings?.length) { warningSimulation.current = simulate; setWarningRoute(selected); return; } setNow(Date.now()); setPanelOpen(false); resumeFollowing(); ride.start(simulate); }
  useEffect(()=>subscribeRideSimulation(()=>{if(takeRideSimulation()&&navigationOptions.developerMode&&selected&&!active)beginRide(true);}),[navigationOptions.developerMode,selected,active]); // eslint-disable-line react-hooks/exhaustive-deps
  function openPlanner() {if(exploring)return;
    setPreviewPin(undefined); setPlanner(true); setPanelOpen(true);
    if (gpsStart && !locating) { setLocating(true); const pending = resolveCurrentLocation(), request = locationRequest.current; void pending.catch(e => { if (request === locationRequest.current) setError(e.message); }).finally(() => { if (request === locationRequest.current) setLocating(false); }); }
  }
  async function openExternalMaps(){try{const a=active&&ride.fix?ride.fix.coordinate:gpsStart?await resolveCurrentLocation():startPoint||selected?.coordinates[0]||parseCoordinate(start),b=endPoint||selected?.coordinates.at(-1)||parseCoordinate(end);setExternalJourney({start:a,end:b,stops:stops.map(s=>s.coordinate),errors:[]});}catch{openPlanner();}}
  async function beforeExternalRedirect(){if(active){if(await recorder.finish()===false)return false;ride.stop();lockVehicle(false);}return true;}
  function showOverview() {
    if (overviewTimer.current) clearTimeout(overviewTimer.current);
    setPanelOpen(false); setOverview(true); setOverviewRequest(n => n + 1);
    overviewTimer.current = setTimeout(() => { setOverview(false); overviewTimer.current = null; }, 15000);
  }
  function resumeFollowing() { mapBrowsing.cancel(); if (overviewTimer.current) clearTimeout(overviewTimer.current); overviewTimer.current = null; setOverview(false); setFollow(true); }
  const groupPins=useMemo(()=>navigationOptions.groupPins&&groupRide.code?groupRide.snapshot?.members.filter(m=>m.id!==groupRide.selfId):undefined,[navigationOptions.groupPins,groupRide.code,groupRide.snapshot?.members,groupRide.selfId]);
  const planningStops=useMemo(()=>stops.filter(s=>s.coordinate.every(Number.isFinite)),[stops]);
  function useGroupRoute(route:Route){setRoutes([route]);select(route);setPanelOpen(false);resumeFollowing();setTimeout(()=>ride.start(false),0);}
  function endNavigation(){const returnHome=!!g&&g.valid&&g.total>0&&g.along/g.total>=.5;ride.stop();if(returnHome)clearRide();}
  function clearRide() {cancelLabels();explorationRequest.current++;explorationCache.current.clear();explorationAttempts.current.clear();setExploring(false);
    setPreviewPin(undefined); setTurnList(false); setExternalJourney(null); setWarningRoute(null); planRequest.current++; setBusy(false); locationRequest.current++; setLocating(false); ride.stop(); setRoutes([]); select(null); setStart('Current location'); setStartPoint(undefined); setGpsStart(true); setEnd(''); setEndPoint(undefined); setStops([]); setDeparture(''); setScheduleMode('depart'); setOptionsOpen(false);  setPicking(null); setPlanner(false); setPanelOpen(false); setError(''); resumeFollowing();
  }
  async function reroute(fix:Fix,index:number){
    const original=selected;if(groupCode||!original||original.kind==='track')return;
    const request=++planRequest.current;
    const replacement=await fetchItinerary(fix.coordinate,original.coordinates.at(-1)!,remainingStops(original,index),original.kind,profile);
    if(request!==planRequest.current||!activeRef.current)return;
    const next={...replacement,id:original.id,startLabel:'Current location',endLabel:original.endLabel};
    setStart('Current location');setStartPoint(fix.coordinate);setGpsStart(true);
    if(next.safetyWarnings?.length){reroutePending.current=next;setWarningRoute(next);return;}
    setRoutes([next]);select(next);setNotice('Route updated from your current position.');
  }
  const plannerPoints=[{label:start,coordinate:startPoint,current:gpsStart},...stops.map(s=>({...s,current:s.label==='Current location'})),{label:end,coordinate:endPoint,current:end==='Current location'}];
  const pointLabel=(i:number)=>t(i===0?'Start':i===plannerPoints.length-1?'Destination':`Stop ${i}`);
  function reorderPlanner(from:number,to:number){cancelLabels();const points=reorderPoints(plannerPoints,from,to),first=points[0],last=points.at(-1)!;cancelPendingLocation();setStart(first.label);setStartPoint(first.coordinate);setGpsStart(first.current);setError('');setEnd(last.label);setEndPoint(last.coordinate);setStops(points.slice(1,-1).map(s=>({label:s.label,coordinate:s.coordinate||(s.current?live.fix?.coordinate:undefined)||[NaN,NaN]})));}
  function changePlannerPoint(i:number,label:string){cancelLabel(i===0?'start':i===plannerPoints.length-1?'end':`stop-${i-1}`);if(i===0){manualStart();setStart(label);setStartPoint(undefined);}else if(i===plannerPoints.length-1){setEnd(label);setEndPoint(undefined);}else setStops(v=>v.map((s,j)=>j===i-1?{...s,label,coordinate:[NaN,NaN]}:s));}
  function choosePlannerPoint(i:number,label:string,coordinate:Coord){cancelLabel(i===0?'start':i===plannerPoints.length-1?'end':`stop-${i-1}`);if(i===0){manualStart();setStart(label);setStartPoint(coordinate);}else if(i===plannerPoints.length-1){setEnd(label);setEndPoint(coordinate);}else setStops(v=>v.map((s,j)=>j===i-1?{label,coordinate}:s));}
  // Restore complete saved itineraries when the selected route changes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{if(!selected||active)return;const original=normalCandidate()??selected;cancelLabels();setStops(original.waypoints||[]);setStart(original.startLabel||'Current location');setEnd(original.endLabel||'');setStartPoint(original.coordinates[0]);setEndPoint(original.coordinates.at(-1));setGpsStart(original.startLabel==='Current location');},[selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const plannerContent=planner&&<View style={{gap:12}}>

      <View>
        <InlineAction title={t(departure ? scheduleSummary(departure, eta?.seconds, scheduleMode) : optionsOpen ? 'Depart now' : 'Schedule departure')}
          expanded={optionsOpen} disabled={busy} icon="calendar-outline" onPress={() => setOptionsOpen(v => !v)} />
        {optionsOpen && <MotionView style={{gap:12,padding:12,borderRadius:16,backgroundColor:panelP.bg}}><View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Button title={t("Depart at")} icon="time-outline" secondary={scheduleMode !== 'depart'} onPress={() => setScheduleMode('depart')} /></View><View style={{ flex: 1 }}><Button title={t("Arrive by")} icon="flag-outline" secondary={scheduleMode !== 'arrive'} onPress={() => setScheduleMode('arrive')} /></View></View><ScheduleControl value={departure} onChange={setDeparture} /><Text accessibilityRole="alert" style={{ color: '#C75A36', fontSize: 12 }}>Scheduled trips do not use traffic conditions or traffic simulation. Allow extra time for delays.</Text><Button title={t(navigationOptions.traffic ? 'Hide live traffic' : 'Show live traffic')} icon="car-outline" secondary disabled={!trafficAvailable} onPress={() => updateNavigationOptions({traffic:!navigationOptions.traffic})} />{!trafficAvailable && <Text style={{ color: panelP.muted, fontSize: 12 }}>Live traffic needs a configured TomTom server key. It is never included in ETA.</Text>}</MotionView>}</View>
      <View style={{backgroundColor:panelP.bg,borderRadius:18,paddingHorizontal:10,paddingTop:3}}><ReorderRows onDraggingChange={setPlannerDragging} items={plannerPoints} disabled={busy||locating} label={(_,i)=>pointLabel(i)} onReorder={reorderPlanner} render={(point,i)=><View style={{flexDirection:'row',alignItems:'flex-start',gap:4}}><View style={{width:24,minHeight:48,alignItems:'center',justifyContent:'center'}}>{i===0||i===plannerPoints.length-1?<Ionicons name={i===0?'radio-button-on-outline':'flag'} color={panelP.accent} size={19}/>:<Text style={{color:panelP.accent,fontWeight:'800'}}>{i}</Text>}</View><View style={{flex:1,minWidth:0}}><EndpointPicker compact origin={freshFix(live.fix)?live.fix?.coordinate:undefined} onFocus={input=>{focusedPoint.current=input;}} onMapsLink={url=>router.push(receiveMapLink(url) as '/share/maps')} disabled={busy} label={pointLabel(i)} value={point.label} onChange={value=>changePlannerPoint(i,value)} onSelect={(label,coordinate)=>choosePlannerPoint(i,label,coordinate)} onLocation={()=>void run(async()=>{const coordinate=await currentArrival();choosePlannerPoint(i,'Current location',coordinate);if(i===0)setGpsStart(true);})} onMap={()=>{pickerTouched.current=false;setPickerFocus(live.fix?.coordinate);setFollow(false);cancelPendingLocation();setStopPick(i>0&&i<plannerPoints.length-1?i-1:null);setPicking(i===0?'start':'end');setPlanner(false);}}/></View>{i>0&&i<plannerPoints.length-1&&<Pressable accessibilityRole="button" accessibilityLabel={t('Remove stop')} disabled={busy} onPress={()=>{cancelLabels();setStops(v=>v.filter((_,j)=>j!==i-1));}} style={{width:36,minHeight:48,alignItems:'center',justifyContent:'center'}} hitSlop={{left:4,right:4}}><Ionicons name="remove-circle-outline" color={panelP.muted} size={20}/></Pressable>}</View>}/>
        <View style={{height:StyleSheet.hairlineWidth,backgroundColor:panelP.line}}/>
        <InlineAction title={t('Add stop')} icon="add-circle-outline"  disabled={busy||stops.length>=12} onPress={()=>setStops(v=>[...v,{label:'',coordinate:[NaN,NaN]}])}/>
        {stops.length>=2 && <OptimizeStops
          key={JSON.stringify([start,startPoint,gpsStart,end,endPoint,profile.id,profile.maxSpeed,profile.ridingLimit,navigationOptions.preferQuietRoads,navigationOptions.preferBikeLanes,navigationOptions.preferFewerHills])}
          stops={stops} profile={profile} options={navigationOptions} disabled={busy||locating||plannerDragging}
          pending={optimizing} onBusy={setOptimizing}
          endpoints={async()=>{
            const current=gpsStart||end==='Current location'?await resolveCurrentLocation(false):undefined;
            return [gpsStart?current!:startPoint??parseCoordinate(start),end==='Current location'?current!:endPoint??parseCoordinate(end)];
          }}
          onChange={(next,mode)=>{cancelLabels();setError('');setStops(next);setOptimized(mode?{stops:next,mode}:undefined);}}/>}
      </View>
      <VehicleSelector outlined disabled={busy} />

      {locating && <Text style={{ color: panelP.muted }}>Finding your current GPS location…</Text>}
      {!!error && <Text style={{ color: '#C75A36' }}>{publicError(error,navigationOptions.developerMode)}</Text>}
  </View>;
  const plannerActions = planner && (
      <View style={{gap:3}}>
        <Button title={t('Plan bicycle & car routes')} icon="navigate" loading={busy} disabled={locating||optimizing} onPress={() => void plan()} />
        <InlineAction title={t('Open external maps')} icon="open-outline" disabled={busy||locating} onPress={()=>void openExternalMaps()}/>
      </View>
  );
  return <TripSharing active={ride.mode==='gps' && !g?.arrived} route={selected} position={mapPosition} seconds={eta?.seconds||0} meters={eta?.meters||0} now={now}>{shareControls=><SafeAreaView edges={[]} onLayout={e => setMapHeight(e.nativeEvent.layout.height)} style={{ flex: 1, backgroundColor: p.bg }}>
      <ArrivalScreen visible={ride.mode==='arrived'} destination={selected?.endLabel||end} meters={recorder.record?.meters??ride.completedMeters} startedAt={recorder.record?.startedAt} endedAt={recorder.record?.endedAt} unit={navigationOptions.unit} onDone={clearRide}/>
    {active && <Awake />}<RidingPrompt fix={live.fix} enabled={focused&&ready&&!active&&!planner&&!selected&&!vehicleLocked&&!picking} onPlan={openPlanner}/>

    <BlurTargetView ref={weatherBackdrop} style={StyleSheet.absoluteFill} pointerEvents={covered?'none':'auto'}
      {...(Platform.OS==='web'?{inert:covered}:{})}
      accessibilityElementsHidden={covered} importantForAccessibility={covered?'no-hide-descendants':'auto'} aria-hidden={covered}>
      <BottomInsetApplied value={bottomInset===0}>
      {deferMap ? <View style={{flex:1,backgroundColor:panelP.bg}}/> : <RideMap tools="toolbar" positionAt={mapFix?.timestamp} positionLabel={mapPosition&&!displayableFix(mapFix,now)?'Last known location · waiting for GPS':undefined} showGhosts bookmarks={active?recorder.record?.bookmarks:undefined} scratchContext={active?'ride':'home'} groupRiders={groupPins} completedMeters={active ? ride.completedMeters : undefined} mapBounds={pickerBounds} routes={picking||previewPin ? [] : visibleRoutes} selected={picking||previewPin ? null : selected} position={mapPosition} follow={following} recordingFollow={freeLook} onPan={() => {pickerTouched.current=true;setFollow(false);mapBrowsing.touch();}} heading={heading} tilted={navigationOptions.tilted} overviewRequest={overviewRequest} overview={overview} onPick={picked} transit={navigationOptions.transit} traffic={navigationOptions.traffic} startPoint={picking?undefined:previewPin || startPoint} endPoint={picking||previewPin ? undefined : endPoint} offlineMap={offlineMap} planningStops={planningStops} fitPadding={fitPadding} followPadding={followPadding} navigating={active} />}
      {!active && !keyboardPanel && toolbar?.showStatus!==false && (!planner || wide || picking || (visiblePanelHeight??0)<controlsHeight-headerTop-140) && <View pointerEvents="none" style={[s.mapBadge, { backgroundColor: p.card,right:16+webRight,maxWidth:Math.max(120,width-webLeft-webRight-32-(landscape&&!picking?sheet.column+24:0)), top: Math.max(insets.top+12,headerTop+76) }]}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: p.accent }} /><Text style={{ color: p.text, fontSize: 12, fontWeight: '700' }}>{picking ? `Tap your ${picking === 'start' ? 'start location' : 'destination'}` : selected?.source === 'gpx' ? 'GPX · TRACK PREVIEW' : !selected ? live.fix && !displayableFix(live.fix,now) ? 'Last known location · waiting for GPS' : live.status : 'ROUTE COMPARISON'}</Text></View>}
      {active && <><GlassSurface onLayout={e=>setTurnCardHeight(e.nativeEvent.layout.height)} style={{ position:'absolute',top:insets.top+20,left:24+webLeft,right:wide ? undefined : 24+webRight,width:wide ? landscape?Math.min(340,width*.42):420 : undefined,borderRadius:24 }}><SwipeArea onSwipe={open=>setTurnList(!open)}><Pressable accessibilityRole="button" accessibilityLabel={t("Show upcoming directions")} onPress={()=>setTurnList(true)}><TurnDirection unit={navigationOptions.unit} sign={g?.next?.sign} meters={g?.maneuverMeters} arrived={g?.arrived} text={g?.offRoute ? 'Off route · stop safely to replan' : g?.next?.text || (selected?.source === 'gpx' ? 'GPX track · turns unavailable' : 'Turn instructions unavailable · follow the mapped route')} status={ride.mode === 'simulation' ? 'Simulation · no live GPS' : ride.status} /></Pressable></SwipeArea><RegroupWarning/><JoinRequestBanner/></GlassSurface><View style={{ position: 'absolute', left:landscape?undefined:12+webLeft,right:landscape?12+webRight:undefined,top:landscape?insets.top+12:insets.top+Math.max(156,turnCardHeight+24) }}><SpeedBadges meters={recorder.record?.meters??ride.completedMeters} route={selected} profile={profile} fix={ride.fix} index={g?.index} offRoute={g?.offRoute} now={now} unit={navigationOptions.unit} simulation={ride.mode === 'simulation'} /></View></>}

      {!active&&!picking&&toolbar?.showStatus!==false&&<View pointerEvents="none" style={{position:'absolute',left:12+webLeft,top:insets.top+(wide?70:126)}}><VehicleBatteryBadge vehicleId={profile.id} now={now}/></View>}
      <MapControls rowTop={toolbar?.rowTop} onSearch={!active&&!(narrowBrowser&&planner)?openPlanner:undefined} onSettings={active?()=>router.push('/settings'):undefined} top={active?insets.top+(landscape?230:162):Math.max(insets.top+110,headerTop+154)} right={16+webRight} follow={follow} compass={navigationOptions.compass} tilted={navigationOptions.tilted} overview={overview} resume={resumeFollowing} webCompass={!active} toggleCompass={()=>{if(!navigationOptions.compass&&!active)requestWebCompass();updateNavigationOptions({compass:!navigationOptions.compass});}} toggleTilt={()=>updateNavigationOptions({tilted:!navigationOptions.tilted})} onOverview={selected && active?showOverview:undefined} />

      </BottomInsetApplied>
    </BlurTargetView>
    {!active && !keyboardPanel && (picking?<View pointerEvents="box-none" style={[s.header,{top:headerTop,left:16+webLeft,right:16+webRight}]}>
      <GlassSurface style={s.brandCard}><Brand/></GlassSurface>
    </View>:<RideWeather fix={live.fix} kind={profile.kind} blurTarget={weatherBackdrop}
      compact={width-webLeft-webRight<148+124*fontScale} miles={navigationOptions.unit==='mi'} now={now}
      covered={covered} focused={focused && ready} top={headerTop} capture={process.env.EXPO_PUBLIC_CAPTURE_FIXTURES==='1' && !!capture}/>)}
    <NativeTabSafeOverlay bottomInset={bottomInset} onHeight={setOverlayHeight}><GroupCameraPreview active={active} right={12+webRight} bottom={wide?16:(visiblePanelHeight??176)+24}/>
      {previewPin && <View style={{position:'absolute',bottom:195,left:12}}><Button title={t("Back to Where to")} icon="search" onPress={openPlanner} /></View>}
      {picking && <View style={{ position: 'absolute', bottom: 12, left: 12 }}><Button title={t("Cancel map selection")} secondary onPress={() => { setPicking(null); setPlanner(true); }} /></View>}
    {!picking && <ExploreSheet ref={sheetRef} screen={screen} stop={visibleStop} tracking={sheetTracking}
      target={target} preferred={preferred} minimum={minimum} full={fullHeight}
      frame={{floating,left:(width<380?14:20)+webLeft,width:sheetWidth,screenWidth:width,top:sheetTop,
        bottom:keyboardPanel?.bottom??sheet.bottom,insetBottom:bottomInset}}
      grabHeight={!expandedPanel&&!planner&&!previewing&&panelFooterHeight<summaryLimit?fullHeight:panelHeaderHeight}
      allowPull={expandedPanel&&!planner} disabled={unavailable}
      onBegin={beginSheetDrag} onSettle={settleSheet}>
      {planner?<PaletteProvider value={panelP}>
        <PlannerPanel stop={visibleStop} compact={!expandedPanel} onStop={snapSheet} pointCount={plannerPoints.length} busy={busy} actions={plannerActions} available={keyboardPanel?.height??(visibleStop===2?fullHeight:sheetLimit)} editing={!!keyboardPanel} focusedPoint={focusedPoint} close={()=>setPlanner(false)} measure={setPanelHeaderHeight} measureContent={setPlannerContentHeight} dragging={plannerDragging}>
          {plannerContent}
        </PlannerPanel>
      </PaletteProvider>:<PaletteProvider value={panelP}>
      <SheetBody>
      <View style={dragSurface} onLayout={e=>setPanelHeaderHeight(e.nativeEvent.layout.height)}>
      <SheetGrip stop={visibleStop} onChange={snapSheet}/>
      {previewing && selected ? <RouteTabs routes={routes} selected={selected} baseId={normalCandidate()?.id??selected.id}
        profile={profile} unit={navigationOptions.unit} disabled={exploring} expanded={panelOpen}
        onSelect={route=>{select(route);void Haptics.selectionAsync();}}
        onBack={()=>{clearRide();setPlanner(true);setPanelOpen(true);}}
        onToggle={()=>snapSheet(panelOpen?0:1)}/> : <>
      <View style={{ paddingStart: 16, paddingEnd: 8, paddingBottom: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Text accessibilityRole="header" maxFontSizeMultiplier={landscape&&!active?1.6:undefined} style={{ flexShrink:1,color: panelP.text, fontWeight: '700', fontSize: 21,letterSpacing:-.35 }}>{active ? 'Trip' : 'Your ride'}</Text><Pressable accessibilityRole="button" accessibilityLabel={t(panelOpen ? 'Collapse ride controls' : 'Expand ride controls')} onPress={() => snapSheet(panelOpen?0:1)} aria-expanded={panelOpen} accessibilityState={{expanded:panelOpen}} style={{width:44,minHeight:44,alignItems:'center',justifyContent:'center'}}><Ionicons name={panelOpen ? 'chevron-down' : 'chevron-up'} color={panelP.accent} size={22} /></Pressable></View>
      </>}
      </View>
      {expandedPanel && (active||(!busy&&!pendingJourney)) && <SheetScroll key={previewing ? selected?.id : "ride"} {...phoneForm} keyboardShouldPersistTaps="handled" style={{ flex: 1,minHeight:0 }} contentContainerStyle={previewing ? {paddingHorizontal:20,paddingTop:12,paddingBottom:20,gap:16} : {padding:16,paddingTop:0,gap:14}}>
      {active ? <View style={{gap:14}}>
        <RideControlSummary profile={profile} unit={navigationOptions.unit} energy={energyLabel} heading={headingSource}
          compassStatus={navigationOptions.compass && !compassFresh ? compass.status : undefined} precise={precise}/>
        {ride.mode==='gps'&&<ShfwRideControls vehicleId={profile.id}/>}<PluginCards slot="ride"/><RideBookmarkButton fix={ride.fix} onBookmark={recorder.bookmark}/><VehicleTelemetryPanel timestamp={now} rideFix={ride.fix} simulation={ride.mode==='simulation'} vehicleId={profile.id} meters={recorder.record?.meters}/>
        <VehicleCareNotice vehicleId={profile.id}/><GroupRiding active={active} onRoute={useGroupRoute}/>{shareControls}{ride.mode==='gps' && !displayableFix(ride.fix,now) && <Button title={t("Retry GPS")} icon="locate-outline" secondary onPress={ride.retryGPS} />}
        {navigationOptions.developerMode && navigationOptions.motion && motion.status !== 'Off' && <Text style={{ color: panelP.muted, fontSize: 12 }}>Motion: {motion.status} · {motion.acceleration.toFixed(2)} g · {motion.rotation.toFixed(2)} rad/s</Text>}
        {g?.offRoute && <Button title={t("End ride & replan")} secondary onPress={() => { ride.stop(); setGpsStart(true); setStart('Current location'); setStartPoint(undefined); setPlanner(true); }} />}
        <DirectionVolume value={navigationOptions.volume} onChange={volume=>updateNavigationOptions({volume})}/>
        {!navigationOptions.voice && <Text style={{ color: panelP.muted }}>Spoken directions are off in Settings.</Text>}{!!recorder.error && <Text accessibilityRole="alert" style={{ color: '#D75451' }}>{publicError(recorder.error,navigationOptions.developerMode)}</Text>}<Text style={{ color: panelP.muted, fontSize: 11 }}>{navigationOptions.recordRides ? 'Ride recording on · saved locally to Library' : 'Ride recording off'}</Text>{navigationOptions.developerMode && !!activity.status && Platform.OS==='ios' && <Text style={{color:panelP.muted,fontSize:12}}>{publicError(activity.status,navigationOptions.developerMode)}</Text>}<Button title={t("End ride")} icon="stop-circle-outline" onPress={endNavigation} />
      </View> : <>

        <VehicleSelector outlined />
        {selected && eta && <View style={{gap:12}}>
          <View style={{flexDirection:'row',alignItems:'flex-start',columnGap:12,rowGap:8,flexWrap:'wrap'}}>
            <View style={{flexGrow:1,flexShrink:1,flexBasis:154,gap:6}}>
              {selected.source==='gpx' && <Text style={{color:panelP.text,fontWeight:'600'}}>{selected.name}</Text>}
              <BatteryPlanWarning route={selected} vehicle={profile}/>
              <View style={{flexDirection:'row',alignItems:'center',gap:4}}>
                <Text style={{color:panelP.muted,fontSize:13,flexShrink:1}}>{selected.source==='gpx'?'Track only':'Access unverified'}</Text>
                {!!selected.warnings.length && <InfoButton title={t('Route information')}>{selected.warnings.join('\n\n')}</InfoButton>}
              </View>
            </View>
            <View style={{marginStart:'auto',alignItems:'flex-end',maxWidth:'100%',gap:3}}>
              <Text style={{color:panelP.text,fontSize:26,fontWeight:'800',letterSpacing:-.6,fontVariant:['tabular-nums']}}>{minutes(eta.seconds)}</Text>
              <Text style={{color:panelP.muted,fontSize:12,textAlign:'right'}}>{t('minimum')} {minutes(eta.minimumSeconds)}</Text>
            </View>
          </View>
          {selected.source !== 'gpx' && selected.plannedCap !== Math.min(profile.maxSpeed, profile.ridingLimit) && <Text style={{ color: '#C75A36', fontSize: 12 }}>Speed settings changed. Replan to update road speeds, alternatives and ETA.</Text>}
        </View>}
        {error !== '' && <Text accessibilityRole="alert" style={{ color: '#C75A36', lineHeight: 20 }}>{publicError(error,navigationOptions.developerMode)}</Text>}
        {(!!selected||!!departure||!!profile.learnedSpeedKmh)&&<Text style={{ color: panelP.muted, fontSize: 12 }}>{departure ? scheduleSummary(departure, eta?.seconds, scheduleMode) : 'Depart now'} · ETA excludes traffic.{profile.learnedSpeedKmh ? ` Learned from ${profile.learnedRideCount} rides · ${displaySpeed(profile.learnedSpeedKmh, navigationOptions.unit).toFixed(1)} ${navigationOptions.unit === 'mi' ? 'mph' : 'km/h'} overall pace.` : ''}</Text>}
        {selected && <RouteDirections steps={selected.steps} unit={navigationOptions.unit}/>}
        {selected && <VehicleLockControls vehicleId={profile.id} inset/>}
        <GroupRiding active={false} onRoute={useGroupRoute}/>
        <PluginCards slot="home"/>
        {routes.length === 0 && <FrequentRides fix={live.fix} onSelect={r=>requestJourney({start:r.start,end:r.end,startCurrent:true,startLabel:r.startLabel,endLabel:r.endLabel,requestedAt:Date.now()})}/>}
      </>}
      {!!notice && <Text style={{ color: panelP.accent }}>{publicError(notice,navigationOptions.developerMode)}</Text>}
      {!!recorder.error && !active && <Text accessibilityRole="alert" style={{ color: '#D75451' }}>{publicError(recorder.error,navigationOptions.developerMode)}</Text>}
      {active && selected && <View style={{ gap: 10 }}><Button title={t(overview ? 'Return to navigation' : 'Show full route · 15 seconds')} secondary icon="expand-outline" onPress={overview ? resumeFollowing : showOverview} /><Button title={t("Clear ride & start new")} secondary icon="refresh" disabled={busy} onPress={clearRide} /></View>}

      {selected?.source === 'gpx' && !active && <><Button title={t("Compare routes between track endpoints")} secondary onPress={() => { manualStart(); const a = selected.coordinates[0], b = selected.coordinates.at(-1)!; setStartPoint(a); setEndPoint(b); setStart(`${a[1]}, ${a[0]}`); setEnd(`${b[1]}, ${b[0]}`); setPlanner(true); }} /><Text style={{ color: panelP.muted, fontSize: 11 }}>Creates new road routes between the endpoints. It does not preserve or upload the original GPX track.</Text></>}

    </SheetScroll>}
    </SheetBody>
    <View testID="explore-sheet-actions" onLayout={e=>setPanelFooterHeight(e.nativeEvent.layout.height)}
      style={{flexShrink:0,borderTopWidth:previewing?0:StyleSheet.hairlineWidth,borderTopColor:expandedPanel?panelP.line:'transparent'}}>
      {!active && (busy||pendingJourney) ? <View accessibilityLiveRegion="polite" style={{paddingHorizontal:16,paddingTop:12,paddingBottom:16,gap:8}}>
        <Text numberOfLines={2} style={{color:panelP.muted}}>{pendingJourney?.endLabel||end}</Text>
        <Button loading title={t('Finding routes…')} icon="search" onPress={openPlanner}/>
      </View> : previewing && selected ? <RouteActions ready={ready} exploring={exploring} retrying={retryingExploration}
        allowExploration={selected.kind!=='track'} exploration={!!selected.exploration} start={()=>beginRide()} share={shareRoute} explore={retry=>void chooseExploration(retry)}/>
      : <SummaryArea limit={fontScale>1.3||summaryLimit<210||landscape?summaryLimit:undefined}>
        <View style={{paddingHorizontal:16,paddingTop:12,paddingBottom:16,gap:10}}>
          <VehicleLockControls vehicleId={profile.id}/>
          {active && <RideDashboard etaOnly compact simulation={ride.mode === 'simulation'} profile={profile} route={selected}
            fix={ride.fix} index={g?.index} offRoute={g?.offRoute} seconds={eta?.seconds} meters={eta?.meters} now={now} unit={navigationOptions.unit}/>}
          <View style={{flexDirection:stackActions?'column':'row',alignItems:'stretch',gap:10}}>
            <View style={stackActions?undefined:{flex:inlinePair?1.26:1}}>
              <Button paired={inlinePair} fillRow={!stackActions} loading={busy} disabled={locating||exploring}
                title={t(active?'Ride controls':panelOpen?'Plan bicycle & car routes':'Plan a ride')} icon={active?(panelOpen?'chevron-down':'navigate'):'search'}
                onPress={()=>active?snapSheet(panelOpen?0:1):openPlanner()}/>
            </View>
            {homePair && <View style={stackActions?undefined:{flex:1}}>
              <Button paired={inlinePair} fillRow={!stackActions} title={t('Record trip')} secondary icon="radio-button-on-outline"
                disabled={vehicleLocked||busy} onPress={()=>router.push('/offline/record-trip')}/>
            </View>}
          </View>
        </View>
      </SummaryArea>}
    </View>
    </PaletteProvider>}</ExploreSheet>}
    </NativeTabSafeOverlay>
    <ActionMenu title={t("Share route")} actions={actions} onClose={()=>setActions(null)} />
    <Modal supportedOrientations={['portrait','portrait-upside-down','landscape-left','landscape-right']} visible={turnList && active} presentationStyle="fullScreen" animationType="slide" onRequestClose={()=>setTurnList(false)}><GestureHandlerRootView style={{flex:1}}><SafeAreaProvider><SafeAreaView style={{flex:1,padding:16,backgroundColor:p.bg}}><View style={{flex:1,width:'100%',alignSelf:'center',backgroundColor:p.bg,borderRadius:24,overflow:'hidden'}}><SwipeArea onSwipe={open=>{if(open)setTurnList(false);}}><View style={{padding:16,flexDirection:'row',alignItems:'center',gap:12}}><Text style={{flex:1,color:p.text,fontSize:22,fontWeight:'800'}}>Upcoming directions</Text><IconButton label={t("Close directions")} icon="close" onPress={()=>setTurnList(false)} /></View></SwipeArea><ScrollView contentContainerStyle={{padding:10,gap:8}}>{selected?.steps.filter(step=>!g?.next || step.index >= g.next.index).map((step,i)=><View key={`${i}-${step.index}`} style={{backgroundColor:p.card,borderRadius:20}}><TurnDirection unit={navigationOptions.unit} sign={step.sign} text={step.text} meters={Math.max(0,(cumulative(selected.coordinates)[step.index] || 0)-(g?.along || 0))} /></View>)}</ScrollView></View></SafeAreaView></SafeAreaProvider></GestureHandlerRootView></Modal>
    {externalJourney && <ExternalMapsWarning journey={externalJourney} beforeRedirect={beforeExternalRedirect} onCancel={() => { setExternalJourney(null); setPlanner(true); }} />}
    <RouteWarning key={warningRoute?.id ?? 'closed'} route={warningRoute} onCancel={() => {reroutePending.current=null;setWarningRoute(null);}} onConfirm={route => {if(reroutePending.current===route){if(!activeRef.current){reroutePending.current=null;setWarningRoute(null);return;}setRoutes([route]);select(route);reroutePending.current=null;setWarningRoute(null);return;} if (route.id === selected?.id) { setWarningRoute(null); beginRide(warningSimulation.current, true); } }} />

  </SafeAreaView>}</TripSharing>;
}
const s = StyleSheet.create({ header: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'flex-start' }, brandCard: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, boxShadow: '0 3px 16px #00000020' }, brand: { fontSize: 26, letterSpacing: -1.3, fontWeight: '800' }, mapBadge: { position: 'absolute', right: 16, top: 16, padding: 10, borderRadius: 12, flexDirection: 'row', gap: 8, alignItems: 'center' }, recenter: { position: 'absolute', right: 12, top: 70, borderRadius: 14, padding: 12 }, metrics: { flexDirection: 'row', paddingVertical: 10 } });
