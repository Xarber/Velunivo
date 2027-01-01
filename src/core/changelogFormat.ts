/** Historical versions stay unchanged; only their overview is curated. Everything stays in full details. */
export const featureTitles:Record<string,readonly string[]>={
 '2.12.0':['More room to explore','Optimize stops'],
 '2.11.1':['Five-day ride forecast'],
 '2.11.0':['Ride weather'],
 '2.10.0':['Directions from Maps','Satellite and 3D'],
 '2.9.0':['Scooter profiles and lights','Proximity and trusted places','Your vehicles in X-Center ID'],
 '2.7.0':['Memories in motion','Lighter device transfers'],
 '2.5.0':['Memories together','Make every map yours','Devices that stay connected'],
 '2.3.0':['Vehicle performance','Launch logs','Find settings faster'],
 '2.2.0':['Explore a new way home','Battery estimates that learn','Transit on your map'],
 '2.1.0':['Ride with confidence','Explore and level up','Stay together'],
 '2.0.0':['Explore your world','Your riding profile','Vehicle care'],
 '1.2.0':['Pinned camera preview','Group riders'],
 '1.0.20':['Recording trip'],'1.0.16':['Recording trip'],'1.0.9':['Native peer connections'],
 '1.0.8':['Ride together','Talk as you ride'],'1.0.7':['Arrive and relax','Range learned from real rides'],
 '1.0.5':['Android Live Updates'],'1.0.4':['Choose your offline area','Keep your devices together'],
 '1.0.0':['A smarter ride planner','Better energy estimates','Your devices, connected'],
 '0.1.31':['A friendly start','Your data, on both devices'],'0.1.29':['Replay your rides','English and Italian'],
 '0.1.26':['Bluetooth in supported browsers'],'0.1.24':['Share a live trip','Share a route'],
 '0.1.23':['Connect a personal vehicle','Real battery readings'],'0.1.22':['Learn battery consumption'],
 '0.1.20':['Record without a destination'],'0.1.14':['Directions in the background','Install the web app'],
 '0.1.13':['Places and better estimates','Lock Screen guidance and downloads'],'0.1.12':['Keep your ride history'],
 '0.1.8':['Native glass tabs'],'0.1.5':['Glass and motion'],'0.1.3':['Connected route planning'],
 '0.1.2':['Your own garage','Follow the road ahead'],'0.1.1':['A full-screen map','Choose when to ride'],
 '0.1.0':['Your first ride','Plan your journey'],
};
const maintenanceNotes:Record<string,string>={
 '2.12.1':'Smoother ride controls, shared routes that stay together and clearer replays.',
 '2.12.0':'More reliable web location, clearer satellite maps and faster offline planning.',
 '2.11.8':'Switch routes and keep Start ride in reach as you scroll.',
 '2.11.7':'Consistent ride summaries and clearer results for places with the same name.',
 '2.11.6':'More room for address results, easier replay seeking and a GPS fallback on Android.',
 '2.11.5':'Quicker startup, lighter Library previews and clearer replay controls.',
 '2.11.4':'A smoother first start, quicker access to saved routes and new Pro 2 battery details.',
 '2.11.3':'Clearer ride cards, easier chart navigation and less waiting on long ride histories.',
 '2.11.2':'A shorter ride planner, faster settings search and trips you can open directly from Library previews.',
 '2.11.1':'The scratch map covers more ground in 3D and stays steady when you expand Your ride.',
 '2.10.1':'Safer Airlock controls, clearer ride sync results and better shared directions.',
 '2.10.0':'Improved Bluetooth recovery, profile controls and ride sync.',
 '2.9.2':'Tune Airlock, see both speeds and resume large ride transfers.',
 '2.9.1':'Choose your speed display, control scooter profiles and resume large ride syncs.',
 '1.2.1':'Clearer speed readings, scooter reconnection and developer tools.',
};
export function curateRelease<T extends {icon:string;title:string;text:string}>(release:{version:string;items:readonly T[]}):{version:string;items:T[]}{
 const features=release.items.filter(item=>featureTitles[release.version]?.includes(item.title));
 const items=features.slice(0,3);
 if(items.length<3&&release.items.some(item=>!features.includes(item))){
  items.push({icon:'construct-outline',title:'Fixes & Improvements',
   text:maintenanceNotes[release.version]??'Smaller refinements and reliability fixes.'} as T);
 }
 return {version:release.version,items};
}
