import {metricLabels} from '../bluetooth/telemetry';
import {settingsGroups,settingOptions} from './settingsGroups';
export interface SettingsEntry {id:string;title:string;section:string;anchor:string;aliases:string[];}
const aliases:Record<string,string[]>={navigationHaptics:['vibration','vibrate','turn feedback','vibrazione','aptica'],automaticRerouting:['reroute','off route','recalculate','ricalcolo'],backgroundNavigation:['background','locked screen','gps','location','posizione','schermo spento'],liveActivities:['dynamic island','lock screen','live updates','isola dinamica'],voice:['tts','speech','spoken','siri','voce','audio'],motion:['accelerometer','gyroscope','sensors','sensori'],transit:['train','metro','tram','rail','treno','trasporti'],traffic:['traffic','traffico'],downloadedMaps:['offline','download','cache','mappe'],preferOfflineRouting:['offline routes','network','rete stradale'],recordRides:['history','recording','registrazione','cronologia'],learnedEta:['arrival','time','estimate','tempo','arrivo'],preferBikeLanes:['bike lanes','cycleway','piste ciclabili'],preferQuietRoads:['busy roads','quiet','strade tranquille'],preferFewerHills:['hill','slope','elevation','salite'],showSharingVehicle:['rental','sharing','noleggio'],pedestrianLabel:['eco','pedestrian','pedonale'],explorationRoutes:['explore','esplora']};
export const settingsEntries:SettingsEntry[]=[...(['speed','batteryPercent','voltage','current','power','batteryTemperature','odometer','tripDistance','ridingMode'] as const).map(metric=>({id:'ble-'+metric,title:metricLabels[metric],section:'bluetooth',anchor:'ble-'+metric,aliases:['telemetry','display','bluetooth','show','dati','mostra']})),...settingOptions.map(option=>({id:option.key,title:option.title,section:settingsGroups.find(g=>(g.keys as readonly string[]).includes(option.key))?.id||'navigation',anchor:option.key,aliases:aliases[option.key]||[]})),...[
 ['airlock','Airlock · Experimental','proximity','airlock','airlock sensitivity lock unlock proximity walking signal nearby close automatic blocco sblocco vicinanza prossimità sensibilità segnale verriegeln entsperren nähe verrouillage déverrouillage proximité bloqueo desbloqueo cercanía proximidad bloquear desbloquear proximidade'],
 ['trustedPlaces','Trusted places','proximity','trusted','trusted places saved home lock parking sicuri casa luoghi parcheggio confiance casa confianza vertrauenswürdige locais confiança'],
 ['source','Open source','open-source','','source code licenses licences github open-source codice licenze código licencias quellcode lizenz licence licenças'],
 ['account','X-Center ID','xcenter-id','','xcenter account sign in login cloud sync profilo accesso sincronizzazione anmelden connexion cuenta sincronizar compte'],
 ['lastBattery','Use the last vehicle battery reading','recording','battery','recent charge last reading disconnected historical scooter ultima lettura batteria recente'],
 ['preferredSpeed','Displayed speed','bluetooth','preferredSpeed','speed dashboard GPS side by side show both speeds dual compare recording speedometer riding telemetry display velocita cruscotto tachimetro entrambe'],
 ['rideWeather','Ride weather','privacy','rideWeather','weather forecast temperature rain gusts wind meteo tempo previsioni pioggia vento clima wetter météo tiempo'],
 ['autoBluetoothRecording','Automatic Bluetooth recording','recording','autoBluetoothRecording','auto automatic recording ride detect bluetooth background registrazione automatica rilevamento'],['plugins','Plugins','plugins','plugins','plugin plugins extension extensions add-on estensioni componenti'],['localNotifications','Local ride notifications','group-riding','localNotifications','notification alert local group notifications notifiche avvisi gruppo'],['groupJoinApproval','Join approval request','group-riding','groupJoinApproval','group join approve permission approval lock gruppo approvazione ingresso blocco'],['groupPins','Show other riders on the map','group-riding','groupPins','riders people pins map location gruppo persone posizione'],['groupVoice','Group voice chat','group-riding','groupVoice','microphone mic call voice audio chat microfono chiamata'],['groupVideo','Video sharing','group-riding','groupVideo','camera video webcam videocamera'],['autoReconnect','Automatic reconnection','bluetooth','autoReconnect','reconnect auto bluetooth riconnessione'],['collectTelemetry','Collect trip telemetry','bluetooth','collectTelemetry','collect record telemetry collection raccolta registrazione dati'],['language','App language','general','language','language lingua italiano english system idioma langue sprache'],['units','Distance & speed units','general','units','km miles mph metric imperial unità chilometri miglia'],['welcome','Show welcome tour','general','help','onboarding welcome guide tour guida'],['changelog','What’s new','general','help','changelog version release aggiornamenti novità'],['data','Data transfer','general','help','sync backup import export sincronizza esporta importa'],['tilted','Navigation view','navigation','view','3d 2d tilt perspective inclinazione'],['compass','Use device compass when available','navigation','view','compass direction heading orientation bussola direzione'],['voices','Spoken directions','navigation','voices','voice voices default quality tts volume voci siri'],['assumedBattery','Assumed charge when disconnected · %','recording','assumedBattery','battery assumed disconnected charge carica batteria ipotizzata scollegato'],['reserve','Battery reserve · %','recording','reserve','battery reserve warning threshold riserva avviso soglia batteria'],['return','Include return journey','recording','return','return home battery journey ritorno casa batteria'],['battery','Battery-aware planning','recording','battery','battery range return reserve charge autonomia batteria ricarica'],['askBatteryUsage','Ask for battery usage','recording','askBatteryUsage','consumption percentage prompt consumo percentuale'],['profile','Profile & Group Riding','group-riding','profile','name avatar picture webcam camera microphone voice chat group nome foto gruppo'],['scratch','Scratch map','scratch','scratch','exploration tiles map reset recover esplorazione tessere recupera'],['bluetooth','Bluetooth','bluetooth','bluetooth','ble pairing telemetry reconnect scooter connessione abbinamento batteria voltage current'],['mapKey','Stadia Maps API key','maps','downloads','api key stadia maps offline downloads chiave scarica'],['privacy','Privacy & data','privacy','privacy','privacy permissions security dati sicurezza']
 ].map(([id,title,section,anchor,words])=>({id,title,section,anchor,aliases:words.split(' ')}))];
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
type SearchRow={entry:SettingsEntry; title:string; terms:string};

// Also let people search for a section by its visible title. Retain the
// individual setting's anchor if that title already has a specific match.
const directory:SettingsEntry[] = [
  ...settingsEntries,
  ...settingsGroups.filter(group=>!settingsEntries.some(item=>item.title===group.title))
    .map(group=>({id:'group-'+group.id,title:group.title,section:group.id,anchor:'',aliases:[group.description]})),
];

/** Defer indexing until the first search. Each open directory owns a small,
 * language-specific index that can be discarded when the screen closes. */
export function createSettingsSearch(translate:(s:string)=>string,includePlugins=true,nativeProximity=true) {
  let index:SearchRow[]|undefined;
  return (query:string) => {
    const phrase=normalize(query);
    if(!phrase)return [];
    index??=directory.filter(entry=>(includePlugins || entry.section!=='plugins') && (nativeProximity || entry.id!=='airlock')).map(entry=>{
      const title=normalize(translate(entry.title));
      return {entry,title,terms:normalize([entry.title,title,...entry.aliases].join(' '))};
    });
    const words=phrase.split(/\s+/);
    const exact:SettingsEntry[]=[],prefix:SettingsEntry[]=[],other:SettingsEntry[]=[];
    for(const {entry,title,terms} of index){
      if(!words.every(word=>terms.includes(word)))continue;
      if(title===phrase)exact.push(entry);
      else if(title.startsWith(phrase))prefix.push(entry);
      else other.push(entry);
    }
    return [...exact,...prefix,...other].slice(0,18);
  };
}
export function searchSettings(query:string,translate:(s:string)=>string){
  return createSettingsSearch(translate)(query);
}
