
import DialogBody from './DialogBody';
import {FormViewport,phoneForm,useAndroidNameViewport} from './KeyboardPage';
import LocationMapPicker from './LocationMapPicker';
import {useLibraryName} from './useLibraryName';
import {subscribeMapDownloads} from '../services/mapDownloads';
import { goBack } from '../services/navigation';
import {coordinateLabel} from '../services/coordinateLabels';
import OfflineRoutingControls from './OfflineRoutingControls';
import {t} from '../i18n/core';
import Text from './LocalizedText';
import InfoButton from './InfoButton';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {View, SectionList, Platform, ActivityIndicator, Alert, Modal} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import RideInsights from '../components/RideInsights';
import {usePreviewWindow,PreviewRow} from './PreviewWindow';
import LibraryTrip from './LibraryTrip';
import {useCollection,useRideSummaries} from '../services/useCollection';
import {loadSavedRoutes,subscribeRoutes} from '../services/routeLibrary';
import { pickTrack, shareTrack, shareRideData } from '../services/files';
import { RecordedRide } from '../core/recordings';
import { rideSamples, deleteRecordedRide } from '../services/rideHistory';
import { Route , Coord } from '../core/types';
import { Button, Field, IconButton, styles, usePalette } from '../components/ui';
import { useStore, useRoutePace } from '../services/store';
import { packs, download, waitForMapDownload, deletePack, resumePack, listen, unlisten, PackView } from '../services/offline';
import { downloadStyle } from '../services/mapSettings';
import EndpointPicker from './EndpointPicker';
import type {SavedPlace} from '../core/places';
export default function Library({ section }: { section: string }) {
  const previewsInView=usePreviewWindow();
  const {preferences:bluetoothPreferences}=useBluetoothPreferences();
  const offlineEnabled=!!downloadStyle();
  const p = usePalette(), { save, ready, vehicleLocked, selected, select, setRoutes, remove, profile, navigationOptions, places, addPlace, deletePlace, renamePlace, requestJourney } = useStore();
  const [regions, setRegions] = useState<PackView[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false),[downloadProgress,setDownloadProgress]=useState<number|null>(null);
  const placeNaming=useRef(0);
  const [placeMap,setPlaceMap]=useState<'closed'|'opening'|'shown'>('closed');
  const [rename,setRename]=useState<{id:string;name:string}|null>(null);
  const placeName=useLibraryName();
  const list=useRef<SectionList<Route|RecordedRide|SavedPlace>>(null);
  const nameViewport=useAndroidNameViewport(
    ()=>list.current?.getScrollResponder()?.scrollTo({y:0,animated:false}),section==='places'?'places':undefined);
  const [address, setAddress] = useState(''), [placePoint, setPlacePoint] = useState<Coord | null>(null);
  const {items:history,failed,loaded}=useRideSummaries(section==='rides');
  const routeList=useCollection(loadSavedRoutes,subscribeRoutes,ready&&section==='routes');
  const saved=routeList.items;
  useRoutePace(section==='routes'&&saved.length>0);
  const attached = useRef<string[]>([]), mounted = useRef(true);
  const refresh = useCallback(async () => {
    const all = await packs(); if (!mounted.current) return; setRegions(all);
    for (const r of all) if (!attached.current.includes(r.id)) { attached.current.push(r.id); await listen(r.id, (_, status) => { if (mounted.current) setRegions(v => v.map(x => x.id === status.id ? { ...x, percentage: status.percentage, bytes: status.completedResourceSize, state: status.state } : x)); }, msg => { if (mounted.current) setError(msg); }); }
  }, []);
  useFocusEffect(useCallback(() => { if(section!=='maps')return;const update=()=>void refresh().catch(e => setError(e.message));update();return subscribeMapDownloads(update); }, [refresh,section]));
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; attached.current.forEach(unlisten); }; }, []);
  async function run(fn: () => Promise<unknown>) { setError(''); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }
  function deleteRegion(id: string) {
    const act = () => void run(async () => { unlisten(id); attached.current = attached.current.filter(x => x !== id); await deletePack(id); await refresh(); });
    if (Platform.OS === 'web') { if (window.confirm('Delete this downloaded map region?')) act(); } else Alert.alert('Delete map region?', 'You can download it again later.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: act }]);
  }
  function tripCard(item:Route|RecordedRide){
    const isRoute='coordinates' in item;
    return <LibraryTrip key={item.id} trip={item} vehicle={profile} unit={navigationOptions.unit}
      showBattery={metricVisible(bluetoothPreferences,'batteryPercent')} locked={vehicleLocked}
      onOpen={()=>{
        if(isRoute){ setRoutes([item]); select(item); }
        else if(item.start && item.end){
          requestJourney({start:item.start,end:item.end,startLabel:item.startLabel,endLabel:item.endLabel,requestedAt:Date.now()});
        }else return;
        router.navigate('/');
      }}
      onShare={isRoute
        ? navigationOptions.developerMode ? ()=>void run(()=>shareTrack(item.coordinates)) : undefined
        : ()=>void run(async()=>shareRideData(item,await rideSamples(item),'gpx'))}
      onDelete={()=>confirmDelete(()=>void run(()=>isRoute?remove(item.id):deleteRecordedRide(item)))}/>;
  }
  function placeCard(place:SavedPlace){
    return <View style={[styles.card,{backgroundColor:p.card,marginBottom:12,padding:15}]}>
      <Text translate={false} style={{color:p.text,fontWeight:'700',fontSize:18}}>{place.name}</Text>
      {!!place.address && place.address!==place.name && <Text translate={false} style={{color:p.muted,fontSize:14,lineHeight:20}}>{place.address}</Text>}
      <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8}}>
        <View style={{flexBasis:134,flexGrow:1}}>
          <Button title={t("Go here")} icon="navigate-outline" secondary disabled={vehicleLocked} onPress={()=>{
            requestJourney({start:[0,0],startCurrent:true,end:place.coordinate,startLabel:'Current location',endLabel:place.address,requestedAt:Date.now()});
            router.navigate('/');
          }}/>
        </View>
        <IconButton label={t('Rename saved place')} icon="pencil-outline" onPress={()=>setRename({id:place.id,name:place.name})}/>
        <IconButton label={t('Delete saved place')} icon="trash-outline" onPress={()=>confirmDelete(()=>deletePlace(place.id))}/>
      </View>
    </View>;
  }
  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:p.bg}}>
    <FormViewport><SectionList<Route|RecordedRide|SavedPlace> ref={list} {...nameViewport} {...phoneForm} {...previewsInView.props}
      sections={section==='routes'?[{data:saved}]:section==='rides'?[{data:history}]:section==='places'?[{data:places}]:[]}
      stickySectionHeadersEnabled={false} initialNumToRender={section==='places'?6:2}
      maxToRenderPerBatch={section==='places'?6:2} windowSize={3}
      keyExtractor={item=>item.id} renderItem={({item,index})=>'address' in item?placeCard(item):
        <PreviewRow rows={previewsInView.rows} index={index}>{tripCard(item)}</PreviewRow>}
      contentContainerStyle={{padding:16,width:'100%',maxWidth:720,alignSelf:'center',paddingBottom:110}}
      ListHeaderComponent={<View style={{gap:14,marginBottom:18}}>
        <View style={{flexDirection:'row',gap:12,alignItems:'center'}}>
          <IconButton label={t("Back to Library")} icon="chevron-back" onPress={()=>goBack('/offline')}/>
          <Text accessibilityRole="header" style={[styles.title,{color:p.text,flex:1}]}>
            {section==='places'?'Saved Places':section==='routes'?'Saved Routes':section==='rides'?'Recorded Rides':'Downloaded Maps'}
          </Text>
        </View>
    {section === 'places' && <>
      <Field label={t("Place name")} key={placeName.key} {...placeName.input}/>
      <EndpointPicker label={t("Place address")} value={address}
        onChange={v=>{placeNaming.current++;setAddress(v);setPlacePoint(null);}}
        onSelect={(label,c)=>{
          placeNaming.current++;setAddress(label);setPlacePoint(c);
          placeName.suggest(label.split(',')[0]);
        }} onMap={()=>setPlaceMap(Platform.OS==='ios'?'opening':'shown')}/>
      <Button title={t("Save place")} icon="bookmark-outline" disabled={!placePoint || !placeName.text.trim()}
        onPress={()=>{
          placeNaming.current++;addPlace({name:placeName.text.trim(),address,coordinate:placePoint!});
          placeName.replace('');setAddress('');setPlacePoint(null);
        }}/>
    </>}
    {section==='rides' && <>
      <Button title={t('Record trip')} icon="recording-outline" disabled={vehicleLocked} onPress={()=>router.push('/offline/record-trip')}/>
      {failed ? <Text accessibilityRole="alert" style={{color:p.text}}>Library could not be loaded.</Text> :
        !loaded ? <ActivityIndicator color={p.accent}/> :
        !history.length ? <Text style={{color:p.muted}}>Future GPS rides appear here when Record Rides is enabled in Settings. Simulations are never recorded.</Text> : null}
      {!!history.length && <RideInsights rides={history} unit={navigationOptions.unit}/>}
    </>}
    {section==='routes' && (routeList.failed ? <Text accessibilityRole="alert" style={{color:p.text}}>Library could not be loaded.</Text> :
      !routeList.loaded ? <ActivityIndicator color={p.accent}/> :
      !saved.length ? <Text style={{color:p.muted}}>Import a GPX or save a planned route from Explore.</Text> : null)}
    {section === 'routes' && <Button title={t("Import GPX to Library")} icon="add-outline" secondary disabled={!ready} onPress={() => void run(async () => { const r = await pickTrack(); if (r) await save(r); })} />}
    </View>} ListFooterComponent={<View style={{ gap: 18 }}>{section === 'maps' && <><Button title={t('Download a map area')} icon="scan-outline" secondary disabled={vehicleLocked} onPress={()=>router.push('/offline/download-area')}/>
    <OfflineRoutingControls />
    <View style={{flexDirection:'row',alignItems:'center',gap:12}}><Text style={{ color: p.text, fontSize: 20, fontWeight: '800',flex:1 }}>Downloaded maps</Text><InfoButton title={t("Ride information")}>Android uses OpenFreeMap with MapLibre. Enable Use downloadable maps in Settings to automatically use a completed region covering your current location or the whole route; otherwise iOS uses Apple Maps. Apple Maps does not expose app-managed region downloads. Download a separate road network here for local planning and rerouting inside its coverage. Saved-route guidance works offline too.</InfoButton></View>
    <View style={[styles.card, { backgroundColor: p.card }]}><Text style={{ color: p.text, fontWeight: '700' }}>Map region for your selected route</Text><Text style={{ color: p.muted, lineHeight: 20 }}>{Platform.OS === 'web' ? 'Downloads are available in the native app.' : !offlineEnabled ? 'Set up Stadia Maps in Settings to enable downloads.' : 'Downloads the route bounding box plus a small margin, zooms 10–14. Download on Wi-Fi; size depends on the region.'}</Text><Button title={t("Set up download maps")} icon="settings-outline" secondary onPress={()=>router.navigate('/settings')} /><Button title={t(busy ? 'Creating download…' : 'Download selected region')} loading={busy} progress={downloadProgress} disabled={!selected || !offlineEnabled || Platform.OS === 'web'} icon="download-outline" onPress={() => void run(async () => { setBusy(true); try {setDownloadProgress(null);const pack=await download(selected!, (_,status) => {setDownloadProgress(status.percentage/100);}, setError); await refresh();if(pack)await waitForMapDownload(pack,percentage=>{if(mounted.current)setDownloadProgress(percentage/100);}); await refresh(); } finally { setBusy(false); } })} /></View>
    {regions.map(r => <View key={r.id} style={[styles.card, { backgroundColor: p.card }]}><Text style={{ color: p.text, fontWeight: '700' }} numberOfLines={1}>{r.name}</Text><Text style={{ color: p.muted }}>{r.state} · {r.percentage.toFixed(0)}% · {(r.bytes / 1e6).toFixed(1)} MB downloaded</Text><View style={{ height: 5, backgroundColor: p.line, borderRadius: 5 }}><View style={{ height: 5, width: `${Math.min(100, r.percentage)}%`, backgroundColor: p.accent, borderRadius: 5 }} /></View><View style={{ flexDirection: 'row', gap: 10 }}>{r.state !== 'complete' && <Button title={t(r.state === 'active' ? 'Pause' : 'Resume')} secondary onPress={() => void run(async () => { if (r.state === 'active') await r.pack.pause(); else await resumePack(r.id); await refresh(); })} />}<IconButton label={t("Delete downloaded map")} icon="trash-outline" onPress={() => deleteRegion(r.id)} /></View></View>)}


  </>}{!!error && <Text style={{color:'#C75A36'}}>{error}</Text>}</View>} /></FormViewport>
    <Modal supportedOrientations={['portrait','portrait-upside-down','landscape-left','landscape-right']}
      visible={placeMap!=='closed'} animationType="slide" onRequestClose={()=>setPlaceMap('closed')}
      onShow={()=>setPlaceMap(current=>current==='opening'?'shown':current)}>
      <SafeAreaProvider>
        <View style={{flex:1,backgroundColor:p.bg}}>
          <SafeAreaView edges={['top','left','right']}>
            <View style={{padding:16,flexDirection:'row',gap:12,alignItems:'center'}}>
              <Text style={{color:p.text,flex:1,fontWeight:'700'}}>Tap the map to choose a saved place</Text>
              <IconButton label={t('Close place map')} icon="close" onPress={()=>setPlaceMap('closed')}/>
            </View>
          </SafeAreaView>
          {/* Let UIKit present the dialog before MapKit starts its first layout. */}
          {placeMap==='shown' && <LocationMapPicker scratchContext="home" routes={[]} selected={null} onPick={c=>{
            const request=++placeNaming.current;
            setPlacePoint(c);setAddress(positionLabel(c));setPlaceMap('closed');
            void coordinateLabel(c,places).then(label=>{
              if(placeNaming.current!==request)return;
              setAddress(label);placeName.suggest(label.split(',')[0]);
            });
          }}/>}
        </View>
      </SafeAreaProvider>
    </Modal>
    <Modal supportedOrientations={['portrait','portrait-upside-down','landscape-left','landscape-right']} visible={!!rename} transparent animationType="fade" onRequestClose={()=>setRename(null)}><DialogBody backdrop="#00000070"><View style={[styles.card,{backgroundColor:p.card,width:'100%',maxWidth:500,alignSelf:'center'}]}><Text style={{color:p.text,fontWeight:'700',fontSize:20}}>Rename place</Text><Field autoFocus label={t("Place name")} value={rename?.name || ''} maxLength={120} onChangeText={name=>setRename(v=>v?{...v,name}:null)} /><Button title={t("Save name")} icon="checkmark" disabled={!rename?.name.trim()} onPress={()=>{if(rename)renamePlace(rename.id,rename.name);setRename(null);}} /><Button title={t("Cancel")} secondary onPress={()=>setRename(null)} /></View></DialogBody></Modal></SafeAreaView>;
}

function positionLabel(p: [number, number]) { return `${p[1].toFixed(5)}, ${p[0].toFixed(5)}`; }
function confirmDelete(action: () => void) { if (Platform.OS === 'web') { if (window.confirm('Delete this item from Library?')) action(); } else Alert.alert('Delete from Library?', 'This removes the local record.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: action }]); }
