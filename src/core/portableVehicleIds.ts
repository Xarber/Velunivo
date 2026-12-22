import type {AppBackup,BackupRide} from './dataTransfer';
/** Old default IDs were identical on every install. Scope portable identities without changing local BLE associations. */
export function portableVehicleIds(backup:AppBackup,installation:string,restore=false):AppBackup{
 const convert=vehicleConverter(installation,restore);
 return {...backup,...(backup.pairing?{pairing:backup.pairing.map(a=>({...a,vehicleId:convert(a.vehicleId)}))}:{}),garage:{...backup.garage,activeId:convert(backup.garage.activeId),vehicles:backup.garage.vehicles.map(v=>({...v,id:convert(v.id)}))},rides:backup.rides.map(r=>portableRide(r,installation,restore))};
}
function vehicleConverter(installation:string,restore:boolean){
 const aliases=['default-scooter','legacy-vehicle'];return (id:string)=>{for(const alias of aliases){const scoped=`vehicle-${installation}-${alias}`;if(id===(restore?scoped:alias))return restore?alias:scoped;}return id;};
}
export function portableRide(r:BackupRide,installation:string,restore=false):BackupRide{
 const convert=vehicleConverter(installation,restore);
 return ({...r,summary:{...r.summary,vehicle:{...r.summary.vehicle,id:convert(r.summary.vehicle.id)}},samples:r.samples.map(s=>s.bluetooth?{...s,bluetooth:{...s.bluetooth,vehicleId:convert(s.bluetooth.vehicleId)}}:s)});
}
