import {useRememberMapPosition} from '../../../services/initialMapLocation';
import {phoneForm,usePanelKeyboard} from '../../../components/KeyboardPage';
import {useAutomaticRecordingView} from '../../../services/automaticRecordingView';
import {useM365RideControls} from '../../../bluetooth/plugins/useM365RideControls';
import PluginCards from '../../../plugins/PluginCards';
import {retainedMapFix,bearing,displaySpeed,distanceLeft,freshFix,forwardHeading} from '../../../core/rideView';
import {setRideScreen,getRideScreen} from '../../../services/rideLock';
import JoinRequestBanner from '../../../components/JoinRequestBanner';
import {goBack} from '../../../services/navigation';
import {recordingRedirectReady} from '../../../core/recordingRedirect';
import * as Linking from 'expo-linking';
import RouteWarning from '../../../components/RouteWarning';
import ExplorationRideOptions from '../../../components/ExplorationRideOptions';
import RegroupWarning from '../../../components/RegroupWarning';
import RideBookmarkButton from '../../../components/RideBookmarkButton';
import {useMapBrowsing} from '../../../services/useMapBrowsing';
import GroupCameraPreview from '../../../components/GroupCameraPreview';
import {useGroupActivity} from '../../../groups/useGroupActivity';
import {currentActivityExtras} from '../../../services/activityExtras';
import {recordingActivity} from '../../../core/liveActivity';
import {useRecordingActivity,updateRecordingActivity} from '../../../services/useNavigationActivity';
import GroupRiding from '../../../components/GroupRiding';
import {useRideGroup} from '../../../groups/useRideGroup';
import {consumeRecordingStart,subscribeRecordingStart,takeRecordingRedirect} from '../../../services/recordingStartRequest';
import {useRideHeading} from '../../../services/useRideHeading';
import {publicError} from '../../../core/publicErrors';
import {t} from '../../../i18n/core';
import Text from '../../../components/LocalizedText';
import VehicleBatteryBadge from '../../../components/VehicleBatteryBadge';
import {useBluetoothLease,useBluetoothDisplay,useBluetoothPreferences} from '../../../bluetooth/react';
import ShfwRideControls from '../../../components/ShfwRideControls';
import VehicleTelemetryPanel from '../../../components/VehicleTelemetryPanel';
import {rideSpeeds} from '../../../core/rideSpeed';
import {RideSpeedDisplay} from '../../../components/SpeedBadges';
import {recordingDisplaySpeed} from '../../../services/recordingDisplaySpeed';
import Ionicons from '@expo/vector-icons/Ionicons';
import DetailRow from '../../../components/DetailRow';
import MapControls from '../../../components/MapControls';
import ExploreSheet,{SheetBody,SheetScroll} from '../../../components/ExploreSheet';
import {RideSheetTitle,SummaryArea} from '../../../components/RideSheetParts';
import {useRideSheet,useRideSheetStops} from '../../../components/useRideSheet';
import {dragSurface} from '../../../components/SheetGrip';
import React, {useEffect,useMemo,useState,useRef} from 'react';
import {router,useNavigation,useIsFocused} from 'expo-router';
import {View, Pressable, StyleSheet, useWindowDimensions, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useScreenWake} from '../../../services/useScreenWake';
import {exploreBottomInset,ridePanelLayout,rideSummaryLimit} from '../../../core/adaptiveChrome';
import NativeTabSafeOverlay, {usesLiquidGlassTabs} from '../../../components/NativeTabSafeOverlay';
import RideMap from '../../../components/RideMap';
import VehicleSelector from '../../../components/VehicleSelector';
import {Button,usePalette,PaletteProvider} from '../../../components/ui';
import {useStore} from '../../../services/store';
import {useTripRoadLimit} from '../../../services/useTripRoadLimit';
import {useLocation} from '../../../services/useLocation';
import {useTripLocation} from '../../../services/useTripLocation';
import {useHeading,requestWebCompass} from '../../../services/useHeading';
import {useMotion} from '../../../services/useSensors';
import {useRideRecorder} from '../../../services/useRideRecorder';
import {useDownloadedMaps} from '../../../services/useDownloadedMaps';
import {tripDuration,tripAverage} from '../../../core/tripDashboard';
import {batteryLabel} from '../../../core/vehicles';
function KeepAwake(){useScreenWake();return null;}
export default function RecordTrip(){
  const focused=useIsFocused(),automatic=useAutomaticRecordingView();
  const [startRequested]=useState(consumeRecordingStart),autoStarted=useRef(false);
  const [externalLink,setExternalLink]=useState(takeRecordingRedirect),[externalBackground,setExternalBackground]=useState(!!externalLink),[reviewRoute,setReviewRoute]=useState(false),[externalError,setExternalError]=useState(''),externalOpening=useRef<string|null>(null);
  const p=usePalette(),insets=useSafeAreaInsets(),{width,height,fontScale}=useWindowDimensions(),navigation=useNavigation();
  const {profile,navigationOptions:n,lockVehicle,vehicleLocked,updateNavigationOptions}=useStore();
  const controller=useRideSheet(automatic||startRequested?0:1);
  const {panelOpen,expandedPanel,setPanelOpen}=controller;
  const [explorationRoute,setExplorationRoute]=useState<import('../../../core/types').Route|null>(null);
  const [footerHeight,setFooterHeight]=useState(80),[headerHeight,setHeaderHeight]=useState(72);
  const [manualActive,setActive]=useState(false),[saving,setSaving]=useState(false),[now,setNow]=useState(Date.now()),[peak,setPeak]=useState(0),[follow,setFollow]=useState(true);
  const active=manualActive||!!automatic;
  const leaving=useRef(false),savingRef=useRef(false);
  const [controlsHeight,setControlsHeight]=useState(height),nativeTabs=usesLiquidGlassTabs();
  const overlay=Math.min(height,controlsHeight);
  const layout=ridePanelLayout(width,height,overlay,insets,'recording');
  const keyboardPanel=usePanelKeyboard(focused && expandedPanel && !active,overlay,insets.top,12,true);
  const bottomInset=exploreBottomInset(insets.bottom,nativeTabs,active||vehicleLocked);
  const bottomObstruction=Math.max(0,height-overlay);
  const full=keyboardPanel?.height??layout.full;
  const minimum=Math.min(full,headerHeight+footerHeight);
  const summaryLimit=rideSummaryLimit(full,headerHeight,panelOpen);
  const preferred=layout.short?full:Math.min(480,Math.max(minimum+146,full*.6));
  const {visibleStop,snapSheet,target,props:sheetProps}=useRideSheetStops(controller,{
    screen:active?'recording':'record-setup',minimum,preferred,full,floating:layout.floating,
    disabled:!!keyboardPanel||!focused,override:keyboardPanel?.height,
  });
  const covered=!layout.floating&&panelOpen&&target===full&&!controller.tracking&&!keyboardPanel;
  const followPadding=useMemo(()=>layout.floating
    ?{top:layout.top,bottom:bottomObstruction+(layout.toolsOnMap?58:12),left:layout.mapLeft,right:layout.mapRight}
    :{top:insets.top+75+Math.max(0,(height-bottomObstruction-245)*.42),bottom:bottomObstruction+170,left:20,right:20},
    [layout.floating,layout.top,layout.toolsOnMap,layout.mapLeft,layout.mapRight,bottomObstruction,insets.top,height]);
  const metadata=useMemo(()=>explorationRoute??({id:`free-trip-${Date.now()}`,name:`Free ride · ${new Date().toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}`,startLabel:'Trip start',endLabel:'Trip finish'}),[explorationRoute]);
  const mapBrowsing=useMapBrowsing(active,()=>setFollow(true));
  const motion=useMotion(manualActive),compass=useHeading((active||focused&&follow&&!explorationRoute)&&n.compass,!explorationRoute),localRecorder=useRideRecorder(manualActive,true,false,metadata,profile,motion,compass,n.askBatteryUsage),recorder=automatic?.recorder??localRecorder;
  const recordFix=recorder.accept,recordSnapshot=recorder.snapshot;
  const accept=React.useCallback(async (fix:import('../../../core/types').Fix)=>{if(fix.speed!==null)setPeak(v=>Math.max(v,fix.speed!*3.6));await recordFix(fix);const summary=recordSnapshot();if(n.liveActivities&&summary)await updateRecordingActivity({...recordingActivity(fix,summary.meters,summary.startedAt,n.unit,fix.timestamp,recordingDisplaySpeed(n,profile.id,fix)),...currentActivityExtras(profile.id,fix.timestamp)});},[recordFix,recordSnapshot,n,profile.id]);
  const localLocation=useTripLocation(manualActive,n.backgroundNavigation||externalBackground,accept),location=automatic?.location??localLocation,preview=useLocation(focused&&!active);
  const fix=active ? location.fix : preview.fix,valid=freshFix(fix,now),position=retainedMapFix(fix,now)?fix!.coordinate:undefined;
  useRememberMapPosition(position);
  useM365RideControls(manualActive,profile.id,localLocation.fix);
  useBluetoothLease(profile.id,active);
  const bluetooth=useBluetoothDisplay(profile.id,active&&'speed'),{preferences:bluetoothPreferences}=useBluetoothPreferences();
  const speeds=rideSpeeds(n,bluetoothPreferences,profile.id,fix,active?bluetooth:undefined,now);
  const currentSpeed=speeds.primary?.kmh??null;
  useGroupActivity(manualActive,async()=>{if(await recorder.finish()===false)return false;leaving.current=true;setActive(false);lockVehicle(false);return true;});
  const groupRide=useRideGroup(active,valid?position??null:null,null,fix?.timestamp);
  const roadLimit=useTripRoadLimit(active,fix,now);
  const offlineMap=useDownloadedMaps(n.downloadedMaps,position,null);
  const meters=recorder.record?.meters || 0,startedAt=recorder.record?.startedAt || now,unit=n.unit==='mi'?'mph':'km/h';
  useRecordingActivity(manualActive&&n.liveActivities,{...recordingActivity(fix,meters,startedAt,n.unit,now,currentSpeed),...currentActivityExtras(profile.id,now)});
  const trail=recorder.record?.trace;
  const trailHeading=useMemo(()=>{const segment=trail?.at(-1);return segment && segment.length>1?bearing(segment[segment.length-2],segment.at(-1)!):null;},[trail]);
  const heading=useRideHeading(fix,compass,n.compass,fix?.heading!==undefined&&valid?forwardHeading(null,undefined,fix):{heading:trailHeading??0,source:'Travel direction'},now,`${metadata.id}-${active}`,!explorationRoute).heading;
  useEffect(()=>{if(!focused&&!active)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[focused,active]);
  useEffect(()=>{if(manualActive){setRideScreen('/offline/record-trip');lockVehicle(true);return()=>{if(getRideScreen()==='/offline/record-trip')lockVehicle(false);};}},[manualActive,lockVehicle]);
  // Returning to another tab leaves the dashboard mounted; going back ends and checkpoints the recording.
  useEffect(()=>navigation.addListener('beforeRemove',event=>{if(active && !leaving.current){event.preventDefault();void finish();}}),[navigation,active]); // eslint-disable-line react-hooks/exhaustive-deps
  async function finish(){if(savingRef.current)return;savingRef.current=true;setSaving(true);const saved=await recorder.finish();savingRef.current=false;setSaving(false);if(saved!==false){leaving.current=true;setActive(false);router.replace('/offline/rides');}}
  useEffect(()=>{if(startRequested&&!autoStarted.current&&!vehicleLocked){autoStarted.current=true;setActive(true);}},[startRequested,vehicleLocked]);
  useEffect(()=>subscribeRecordingStart(()=>{if(!active&&!vehicleLocked&&consumeRecordingStart()){const redirect=takeRecordingRedirect();setExternalLink(redirect);setExternalBackground(!!redirect);leaving.current=false;setPeak(0);setActive(true);setPanelOpen(false);setFollow(true);}}),[active,vehicleLocked,setPanelOpen]);
  useEffect(()=>{if(!externalLink||!recordingRedirectReady(active,recorder.record?.startedAt,location.fix,location.backgroundReady,Platform.OS==='web'))return;if(externalOpening.current===externalLink)return;const url=externalLink;externalOpening.current=url;void Linking.openURL(url).then(()=>setExternalLink(null)).catch(()=>setExternalError('Could not open that map app. Try the other app or return to the planner.'));},[externalLink,active,recorder.record,location.fix,location.backgroundReady]);
  function startRecording(){if(n.compass&&!explorationRoute)requestWebCompass();leaving.current=false;setPeak(0);setActive(true);setPanelOpen(false);setFollow(true);}
  const panelP = p;
  const displayedRoutes=useMemo(()=>explorationRoute?[explorationRoute]:[],[explorationRoute]);
  const groupPins=useMemo(()=>n.groupPins&&groupRide.code?groupRide.snapshot?.members.filter(m=>m.id!==groupRide.selfId):undefined,[n.groupPins,groupRide.code,groupRide.snapshot?.members,groupRide.selfId]);
  const short=layout.short;
  const metric=(label:string,value:string)=><View key={label} style={{minWidth:0,flex:1,gap:2}}>
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
      style={{color:p.text,fontSize:short?18:20,fontWeight:'800',fontVariant:['tabular-nums']}}>{value}</Text>
    <Text style={{color:p.muted,fontSize:12}}>{label}</Text>
  </View>;
  const canStart=!vehicleLocked&&freshFix(preview.fix,now);
  const topButton=<Pressable accessibilityRole="button" accessibilityLabel={t(active?'Finish recording':'Back to Recorded Rides')}
    disabled={saving} onPress={()=>active?void finish():goBack('/offline/rides')}
    style={{width:44,minHeight:44,alignItems:'center',justifyContent:'center'}}>
    <Ionicons name={active?'stop-circle-outline':'chevron-back'} color={active?'#D85847':p.accent} size={24}/>
  </Pressable>;
  return <View style={{flex:1,backgroundColor:p.bg}}>
    {active && <KeepAwake/>}
    <View style={StyleSheet.absoluteFill} pointerEvents={covered?'none':'auto'}
      {...(Platform.OS==='web'?{inert:covered}:{})} accessibilityElementsHidden={covered}
      importantForAccessibility={covered?'no-hide-descendants':'auto'} aria-hidden={covered}>
      <RideMap tools="toolbar" recordingFollow={!explorationRoute} positionAt={fix?.timestamp}
        positionLabel={position&&!valid?'Last known location · waiting for GPS':undefined}
        showGhosts bookmarks={active?recorder.record?.bookmarks:undefined} scratchContext={active?'ride':'home'}
        groupRiders={groupPins} trace={active?trail:undefined} routes={displayedRoutes} selected={explorationRoute}
        position={position} follow={follow} onPan={()=>{setFollow(false);mapBrowsing.touch();}} heading={heading}
        navigating={active} tilted={n.tilted} offlineMap={offlineMap} transit={n.transit} traffic={n.traffic}
        followPadding={followPadding}/>
    </View>
    <NativeTabSafeOverlay bottomInset={bottomInset} onHeight={setControlsHeight}>
      <View style={StyleSheet.absoluteFill} pointerEvents={covered?'none':'box-none'}
        {...(Platform.OS==='web'?{inert:covered}:{})} accessibilityElementsHidden={covered}
        importantForAccessibility={covered?'no-hide-descendants':'auto'} aria-hidden={covered}>
        <GroupCameraPreview active={active} right={12+insets.right} bottom={layout.floating?(layout.toolsOnMap?68:16):target+24}/>
        {active&&<View style={{position:'absolute',top:layout.top,left:layout.left,
          right:layout.floating?undefined:12+insets.right,width:layout.floating?layout.column:undefined}}>
          <RegroupWarning/><JoinRequestBanner/>
        </View>}
        <MapControls dockRight={layout.toolsOnMap} webCompass={!explorationRoute}
          onSettings={active?()=>router.push('/settings'):undefined} right={12+insets.right}
          top={insets.top+(layout.floating?230:162)} follow={follow} compass={n.compass} tilted={n.tilted}
          resume={()=>{mapBrowsing.cancel();setFollow(true);}}
          toggleCompass={()=>{if(!n.compass)requestWebCompass();updateNavigationOptions({compass:!n.compass});}}
          toggleTilt={()=>updateNavigationOptions({tilted:!n.tilted})}/>
        <View pointerEvents="none" style={{position:'absolute',top:layout.floating?layout.top:insets.top+78,
          left:layout.floating?undefined:16+insets.left,right:layout.floating?12+insets.right:undefined,
          gap:8,alignItems:'center'}}>
          <RideSpeedDisplay speeds={speeds} unit={n.unit} limit={roadLimit} short={short}
            cap={Math.min(profile.maxSpeed,profile.ridingLimit)}>
            {active&&<VehicleBatteryBadge vehicleId={profile.id} now={now} meters={meters}/>}
          </RideSpeedDisplay>
        </View>
      </View>
      <ExploreSheet {...sheetProps} frame={{floating:layout.floating,left:layout.left,width:layout.column,
        screenWidth:width,top:layout.panelTop,bottom:keyboardPanel?.bottom??layout.bottom,insetBottom:bottomInset}}
        grabHeight={!expandedPanel&&footerHeight<summaryLimit?full:headerHeight} allowPull={expandedPanel}>
        <PaletteProvider value={panelP}>
          <SheetBody>
            <View style={dragSurface} onLayout={e=>setHeaderHeight(e.nativeEvent.layout.height)}>
              <RideSheetTitle title={active?'Recording trip':'Record a trip'} recording leading={topButton}
                short={short} stop={visibleStop} onChange={snapSheet}/>
            </View>
            {expandedPanel&&<SheetScroll key={active?'recording':'setup'} {...phoneForm}
              keyboardShouldPersistTaps="handled" style={{flex:1,minHeight:0}}
              contentContainerStyle={{paddingHorizontal:16,paddingTop:short?6:0,paddingBottom:16,gap:14}}>
              {!active ? <>
                <VehicleSelector outlined/>
                <View style={{gap:8}}>
                  <DetailRow icon="recording-outline"><Text style={{color:p.muted,lineHeight:19}}>GPS and sensor data are saved even when auto-recording is off.</Text></DetailRow>
                  <DetailRow icon="location-outline"><Text style={{color:p.muted,lineHeight:19}}>Overpass receives your location to look up speed limits.</Text></DetailRow>
                </View>
                <ExplorationRideOptions fix={preview.fix} vehicle={profile} unit={n.unit} route={explorationRoute}
                  onRoute={r=>{setExplorationRoute(r);setFollow(!r);}}/>
              </> : <>
                <Text style={{color:p.muted}}>{profile.name} · Riding limit {displaySpeed(Math.min(profile.maxSpeed,profile.ridingLimit),n.unit).toFixed(0)} {unit}</Text>
                <View style={{flexDirection:'row',gap:12}}>
                  {metric('Average speed',`${displaySpeed(tripAverage(meters,startedAt,now),n.unit).toFixed(1)} ${unit}`)}
                  {metric('Top speed',`${displaySpeed(automatic?.peak??peak,n.unit).toFixed(0)} ${unit}`)}
                </View>
                <Text style={{color:p.muted,fontSize:12}}>{batteryLabel(meters,profile)}</Text>
                <RideBookmarkButton fix={fix} onBookmark={recorder.bookmark}/>
                <ShfwRideControls vehicleId={profile.id}/>
                <PluginCards slot="ride"/>
                <VehicleTelemetryPanel timestamp={now} rideFix={fix} vehicleId={profile.id} meters={meters}/>
                <GroupRiding active={active} recording/>
                <Button title={t(saving?'Saving…':'Finish & save trip')} secondary icon="stop-circle-outline"
                  disabled={saving} onPress={()=>void finish()}/>
              </>}
              {(active||canStart)&&<Text style={{color:p.muted,fontSize:12}}>{active?location.status:preview.status}{fix ? ` · GPS ±${Math.round(fix.accuracy)} m` : ''}</Text>}
              <Text style={{color:p.muted,fontSize:13,lineHeight:18}}>Mapped road limits can be missing or ambiguous. Follow posted signs. {Platform.OS==='web'?'Keep this page open to record.':''}</Text>
              {!!(recorder.error||location.error)&&<Text accessibilityRole="alert" style={{color:'#D85847'}}>{publicError(recorder.error||location.error,n.developerMode)}</Text>}
            </SheetScroll>}
          </SheetBody>
          <View testID="explore-sheet-actions" onLayout={e=>setFooterHeight(e.nativeEvent.layout.height)}
            style={{flexShrink:0,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:expandedPanel?p.line:'transparent'}}>
            <SummaryArea limit={fontScale>1.3||summaryLimit<210||!!externalLink?summaryLimit:undefined}>
              <View style={{paddingHorizontal:16,paddingTop:short?8:12,paddingBottom:short?10:16,gap:short?8:10}}>
                {externalLink&&<Text style={{color:p.muted,fontSize:12}}>Preparing recording before opening maps…</Text>}
                {!!externalError&&<Text accessibilityRole="alert" style={{color:'#D85847'}}>{externalError}</Text>}
                {externalLink&&!!(location.error||externalError)&&<Button title={t('Open without recording')} secondary
                  icon="open-outline" onPress={()=>{const url=externalLink;recorder.cancel();setActive(false);setExternalLink(null);void Linking.openURL(url);}}/>}
                {active ? <>
                  <View style={{flexDirection:'row',gap:12}}>
                    {metric('Trip time',tripDuration(startedAt,now))}
                    {metric('Travelled',distanceLeft(meters,n.unit))}
                  </View>
                  <Button title={t('Recording controls')} icon={panelOpen?'chevron-down':'options-outline'}
                    onPress={()=>snapSheet(panelOpen?0:1)}/>
                </> : <>
                  {!canStart&&<Text accessibilityLiveRegion="polite" style={{color:p.muted,fontSize:12}}>{preview.status}</Text>}
                  <Button title={t("Start recording")} icon="recording-outline" disabled={!canStart}
                    onPress={()=>{if(explorationRoute?.safetyWarnings?.length)setReviewRoute(true);else startRecording();}}/>
                </>}
              </View>
            </SummaryArea>
          </View>
        </PaletteProvider>
      </ExploreSheet>
    </NativeTabSafeOverlay>
    <RouteWarning key={explorationRoute?.id} route={reviewRoute?explorationRoute:null}
      onCancel={()=>setReviewRoute(false)} onConfirm={()=>{setReviewRoute(false);startRecording();}}/>
  </View>;
}
