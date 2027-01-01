import {launchClock} from '../core/launchTimings';
import {afterFirstPaint} from '../core/idleWork';
import {type LaunchInfo,welcomeKey} from '../core/firstRun';
import {LaunchContext} from './introduction';
import {stableRides,initialWrite} from '../core/startupData';
import {readStartupData} from './introPersistence';
import { defaultAccountProfile, type AccountProfile } from '../core/accountProfile';
import {configureDiagnostics} from './diagnostics';
import {noteEntityEdit} from './entityEdits';
import {observeCollection} from '../core/libraryPreview';
import {watchHistory} from './useCollection';
import {calibrateEnergy} from '../core/energyCalibration';
import {scratchMap} from './scratchMap';
import {freshReading} from '../bluetooth/telemetry';
import {recordSettingEdits,readSettingEdits} from './syncSettings';
import {setRideLock} from './rideLock';
import { sortVehicles } from '../core/vehicleUsage';
import React, { createContext, useContext, useEffect, useMemo,useCallback, useState,useRef,useSyncExternalStore } from 'react';
import {bluetoothBridge} from '../bluetooth/service';
import {removeVehicleAndPairing} from '../bluetooth/policy';
import { loadMapSettings } from './mapSettings';
import { saveRoute as save, removeRoute as remove } from './routeLibrary';
import { restorePreferences } from '../core/preferences';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Vehicle, Route, NavigationOptions, defaultNavigationOptions } from '../core/types';
import { createVehicle, defaultGarage, removeVehicle, restoreGarage } from '../core/vehicles';
import { SavedPlace, Journey, restorePlaces, renameSavedPlace } from '../core/places';
import { learnedPace, RidePace } from '../core/learnedEta';
import {readLocalPaces} from '../core/paceWindowCache';
import { confidentBluetoothRange, learnedBatteryRange } from '../core/batteryLearning';
import { RecordedRide } from '../core/recordings';
import { presentationRides, readArchivedPace, subscribeRideResults } from './rideHistory';
interface Store { requestPace: () => void; importDefaultAccountProfile: (profile: AccountProfile, photo?: string) => Promise<void>; places: SavedPlace[]; addPlace: (p: Omit<SavedPlace, 'id'>) => void; deletePlace: (id: string) => void; renamePlace: (id: string, name: string) => void; pendingJourney: Journey | null; requestJourney: (j: Journey | null) => void;  navigationOptions: NavigationOptions; updateNavigationOptions: (p: Partial<NavigationOptions>) => void; profile: Vehicle; vehicles: Vehicle[]; chooseVehicle: (id: string) => void; addVehicle: (kind: Vehicle['kind']) => string | undefined; deleteVehicle: (id: string) => Promise<void>; updateProfile: (p: Partial<Vehicle>, id?: string) => void; vehicleLocked: boolean; lockVehicle: (locked: boolean) => void; routes: Route[]; setRoutes: (r: Route[]) => void; selected: Route | null; select: (r: Route | null) => void; save: (r: Route) => Promise<void>; remove: (id: string) => Promise<void>; ready: boolean; }
const Context = createContext<Store>(null!);
export const useStore = () => useContext(Context);
// Old histories may require raw GPS to recover a personalized ETA. Read
// these chunks only after the user opens a surface that needs travel times.
export function useRoutePace(visible:boolean){
  const {requestPace}=useStore();
  useEffect(()=>{ if(visible)requestPace(); },[visible,requestPace]);
}
// Home, maintenance and prompts need the same completed rows. Keep live
// checkpoints and full-resolution samples with their existing owners.
const CompletedRides = createContext<readonly RecordedRide[]>([]);
export const useCompletedRides = () => useContext(CompletedRides);
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [launch,setLaunch]=useState<LaunchInfo|null>(null);
  const initial=useRef<Partial<Record<'garage'|'navigation'|'places',string|null>>>({});
  const writable=useRef({garage:false,navigation:false,places:false});
  const readable=(raw:string|null)=>{try{if(raw!==null)JSON.parse(raw);return true;}catch{return false;}};
  const [garage, setGarage] = useState(defaultGarage), [routes, setRoutes] = useState<Route[]>([]);
  const [navigationOptions, setNavigationOptions] = useState(defaultNavigationOptions);
  useEffect(()=>{scratchMap.configure(navigationOptions.scratchEnabled,navigationOptions.scratchDisplay);void scratchMap.load();},[navigationOptions.scratchEnabled,navigationOptions.scratchDisplay]);
  const [places, setPlaces] = useState<SavedPlace[]>([]), [pendingJourney, requestJourney] = useState<Journey | null>(null), [paces, setPaces] = useState<RidePace[]>([]);
  const [batteryRides, setBatteryRides] = useState<RecordedRide[]>([]);
  const [vehicleLocked, setVehicleLocked] = useState(false);
  const lockVehicle=useCallback((value:boolean)=>{setRideLock(value);setVehicleLocked(value);},[]);
  const [selected, select] = useState<Route | null>(null), [ready, setReady] = useState(false);
  useEffect(()=>{if(ready)configureDiagnostics(navigationOptions.developerMode&&navigationOptions.debugLogs,navigationOptions.verboseDebugLogs);},[ready,navigationOptions.developerMode,navigationOptions.debugLogs,navigationOptions.verboseDebugLogs]);
  useEffect(() => {
    let active=true;
    async function restore() {
      try {
        const [raw, edits] = await Promise.all([
          readStartupData(AsyncStorage), readSettingEdits(),
          loadMapSettings().catch(console.warn),
        ]);
        if(!active)return;
        // Preserve the fresh-install decision across interruption, even once
        // the initial garage has been written. This is not an acknowledgment.
        if (raw.markWelcomePending) {
          await AsyncStorage.setItem(welcomeKey,'pending').catch(()=>{});
          if(!active)return;
        }
        setLaunch(raw.launch);
        const garage = restoreGarage(raw.garage, raw.legacyProfile);
        const vehicle = garage.vehicles.find(v=>v.id===garage.activeId) || garage.vehicles[0];
        const preferences=restorePreferences(raw.navigation,vehicle,
          edits['navigation.groupVideo']?.configured===true, {
            preferBikeLanes:edits['navigation.preferBikeLanes']?.configured===true,
            preferQuietRoads:edits['navigation.preferQuietRoads']?.configured===true,
          });
        if (!preferences.showSharingVehicle && garage.activeId === 'sharing-scooter') {
          garage.activeId=garage.vehicles.find(v=>v.id !== 'sharing-scooter')!.id;
        }
        for(const key of ['garage','navigation','places'] as const) {
          writable.current[key]=readable(raw[key]);
          if(writable.current[key])initial.current[key]=raw[key];
        }
        setGarage(garage);
        setNavigationOptions(preferences);
        setPlaces(restorePlaces(raw.places));
      } catch {
        // Keep the planner accessible. Never persist defaults over a failed read.
      } finally {
        if(active){launchClock.mark('storeReady');setReady(true);}
      }
    }
    void restore();
    return ()=>{active=false;};
  }, []);
  useEffect(() => {
    if(!ready||!writable.current.garage)return;
    const json=initialWrite(initial.current,'garage',garage);
    if(json!==null)void AsyncStorage.setItem('vehicles-v1',json).catch(console.warn);
  }, [garage,ready]);
  useEffect(() => {
    if(!ready||!writable.current.navigation)return;
    const json=initialWrite(initial.current,'navigation',navigationOptions);
    if(json!==null)void AsyncStorage.setItem('navigation-v1',json).catch(console.warn);
  }, [navigationOptions,ready]);
  useEffect(() => {
    if(!ready||!writable.current.places)return;
    const json=initialWrite(initial.current,'places',places);
    if(json!==null)void AsyncStorage.setItem('places-v1',json).catch(console.warn);
  }, [places,ready]);
  // Restore the persisted garage before applying estimates. Update both values
  // in the same archive callback, avoiding a second provider render per scan.
  useEffect(()=>ready?observeCollection(presentationRides,notify=>watchHistory(notify,subscribeRideResults),rows=>{
    const rides=rows.filter(ride=>ride.status!=='recording');
    setBatteryRides(previous=>stableRides(previous,rides));
    if(!rides.length)return;
    setGarage(current=>{
      let changed=false;
      const vehicles=current.vehicles.map(vehicle=>{
        const estimate=confidentBluetoothRange(rides,vehicle);
        if(!estimate)return vehicle;
        const range=Math.round(estimate.rangeKm*10)/10;
        if(!Number.isFinite(range)||range<=0||range>10000||vehicle.rangeKm===range)return vehicle;
        changed=true;
        return {...vehicle,rangeKm:range};
      });
      return changed?{...current,vehicles}:current;
    });
  },()=>{/* Keep the last complete readings on a failed scan. */}):undefined,[ready]);
  // lockVehicle is the single writer; a state-effect cleanup would reset the ride owner on every lock change.
  useEffect(()=>()=>setRideLock(false),[]);

  const editPlaces=(change:React.SetStateAction<SavedPlace[]>)=>{writable.current.places=true;setPlaces(change);};
  const editGarage=(change:React.SetStateAction<typeof garage>)=>{writable.current.garage=true;setGarage(change);};
  const baseProfile = garage.vehicles.find(v => v.id === garage.activeId) || garage.vehicles[0];
  const orderedVehicles=useMemo(()=>sortVehicles(
    garage.vehicles.filter(v=>navigationOptions.showSharingVehicle||v.id!=='sharing-scooter'),
    batteryRides),[garage.vehicles,navigationOptions.showSharingVehicle,batteryRides]);
  const cap=Math.min(baseProfile.maxSpeed,baseProfile.ridingLimit);
  const [paceRequest,setPaceRequest]=useState<{id:string;cap:number}>();
  const requestPace=useCallback(()=>{
    setPaceRequest(current=>current?.id===baseProfile.id&&current.cap===cap?current:{id:baseProfile.id,cap});
  },[baseProfile.id,cap]);
  const needsHistory=paceRequest?.id===baseProfile.id&&paceRequest.cap===cap;
  useEffect(()=>{
    if(!ready||!navigationOptions.learnedEta)return;
    let cancelled=false;
    const stop=afterFirstPaint(()=>{
      void readLocalPaces(AsyncStorage,batteryRides,baseProfile.id,cap,needsHistory?readArchivedPace:null,()=>cancelled).then(next=>{
        if(!cancelled)setPaces(previous=>previous.length===next.length&&previous.every((r,i)=>r===next[i])?previous:next);
      });
    });
    return ()=>{cancelled=true;stop();};
  },[batteryRides,baseProfile.id,cap,navigationOptions.learnedEta,needsHistory,ready]);
  const learned = useMemo(() => navigationOptions.learnedEta ? learnedPace(paces, baseProfile) : null, [paces, baseProfile, navigationOptions.learnedEta]);
  const energyContext=useSyncExternalStore(bluetoothBridge.subscribe,()=>{const b=bluetoothBridge.getSnapshot();if(b.vehicleId!==baseProfile.id||b.simulated||b.state!=='connected')return '';const mode=freshReading(b.fields,'ridingMode'),voltage=freshReading(b.fields,'voltage');return JSON.stringify({mode:typeof mode?.value==='string'?mode.value:undefined,voltage:typeof voltage?.value==='number'?Math.round(voltage.value/2)*2:undefined});},()=> '');
  const battery = useMemo(() => baseProfile.id==='sharing-scooter'?null:learnedBatteryRange(batteryRides, baseProfile,energyContext?JSON.parse(energyContext):undefined), [batteryRides, baseProfile,energyContext]);
  const calibration=useMemo(()=>baseProfile.id==='sharing-scooter'?null:calibrateEnergy(batteryRides,baseProfile.id,energyContext?JSON.parse(energyContext):undefined),[batteryRides,baseProfile.id,energyContext]);
  const profile = useMemo(()=>({ ...baseProfile,energyCalibration:calibration??undefined, learnedRangeKm: battery?.rangeKm,energyReferenceSpeedKmh:battery?.referenceSpeedKmh||baseProfile.energyReferenceSpeedKmh, learnedBatteryRideCount: calibration?.count||battery?.count, learnedSpeedKmh: learned?.speedKmh, learnedRideCount: learned?.count }),[baseProfile,calibration,battery,learned]);
  async function importDefaultAccountProfile(profile: AccountProfile, photo?: string) {
    if (!ready || !writable.current.navigation) return;
    const edits = await readSettingEdits();
    setNavigationOptions(current => {
      // Account defaults have no user edit timestamp, so real edits win during sync.
      const defaults = defaultAccountProfile(current, edits, profile, photo);
      return defaults ? { ...current, ...defaults } : current;
    });
  }
  return <Context.Provider value={{ requestPace, importDefaultAccountProfile, places, addPlace: p => {const id=`${Date.now()}-${Math.random().toString(36).slice(2,8)}`;void noteEntityEdit('place:'+id);editPlaces(v=>[...v,{...p,id}]);}, deletePlace: id => {void noteEntityEdit('place:'+id,true);editPlaces(v=>v.filter(p=>p.id!==id));}, renamePlace: (id,name) => {void noteEntityEdit('place:'+id);editPlaces(v=>renameSavedPlace(v,id,name));}, pendingJourney, requestJourney, navigationOptions, updateNavigationOptions: p => {writable.current.navigation=true;void recordSettingEdits(Object.fromEntries(Object.entries(p).map(([key,value])=>['navigation.'+key,value??null]))).catch(console.warn); if (p.showSharingVehicle === false && garage.activeId === 'sharing-scooter') { if (vehicleLocked) return; editGarage(g => ({...g, activeId:g.vehicles.find(v => v.id !== 'sharing-scooter')?.id || g.activeId})); } setNavigationOptions(v => ({ ...v, ...p })); }, profile, vehicles: orderedVehicles, vehicleLocked, lockVehicle, chooseVehicle: id => !vehicleLocked && editGarage(g => g.vehicles.some(v => v.id === id) ? { ...g, activeId: id } : g), addVehicle: kind => { if (vehicleLocked) return; const v = createVehicle(kind);void noteEntityEdit('vehicle:'+v.id); editGarage(g => ({ ...g, vehicles: [...g.vehicles, v] })); return v.id; }, deleteVehicle: async id => { if(vehicleLocked)return;const next=await removeVehicleAndPairing(garage,id,key=>bluetoothBridge.forget(key));if(next!==garage){await noteEntityEdit('vehicle:'+id,true);editGarage(g=>removeVehicle(g,id));} }, updateProfile: (p, id) => {if(vehicleLocked)return;void noteEntityEdit('vehicle:'+(id||garage.activeId));editGarage(g => ({ ...g, vehicles: g.vehicles.map(v => v.id === (id || g.activeId) ? { ...v, ...p, id: v.id, ...(v.id === 'sharing-scooter' ? {name:'Sharing E-Scooter',photo:null,photos:[],icon:'sharing-scooter',rangeKm:null,batteryWh:undefined} : {}) } : v) }));}, routes, setRoutes, selected, select, save, remove, ready }}><CompletedRides.Provider value={batteryRides}><LaunchContext.Provider value={launch}>{children}</LaunchContext.Provider></CompletedRides.Provider></Context.Provider>;
}
