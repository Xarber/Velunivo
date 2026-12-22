// SPDX-License-Identifier: AGPL-3.0-only
/** Only the authenticated scooter's Mi pairing may cross this channel. Never
 * include a Bluetooth address, app key, advertisement or device preference. */
export type ScooterKey={vehicleId:string;serial:string;miToken:string;associatedAt:number};
export type PairingData={schema:1;keys:ScooterKey[]};

export function parsePairingData(value:unknown,now=Date.now()):PairingData{
  const data=value as PairingData;
  if(!data||data.schema!==1||!Array.isArray(data.keys)||data.keys.length>128||
     Object.keys(data).length!==2)throw new Error('422');
  const seen=new Set<string>();
  for(const key of data.keys){
    if(!key||Object.keys(key).length!==4||typeof key.vehicleId!=='string'||
       !/^[a-zA-Z0-9._-]{1,160}$/.test(key.vehicleId)||key.vehicleId==='sharing-scooter'||
       typeof key.serial!=='string'||!/^([\x20-\x7e]){6,14}$/.test(key.serial)||
       typeof key.miToken!=='string'||!/^[a-f0-9]{24}$/i.test(key.miToken)||
       !Number.isSafeInteger(key.associatedAt)||key.associatedAt<=0||key.associatedAt>now+300000||
       seen.has(key.vehicleId))throw new Error('422');
    seen.add(key.vehicleId);
  }
  return data;
}

export function mergePairingData(local:PairingData,remote:PairingData,active:ReadonlySet<string>):PairingData{
  const byVehicle=new Map<string,ScooterKey>();
  for(const key of [...remote.keys,...local.keys]){
    if(!active.has(key.vehicleId))continue;
    const previous=byVehicle.get(key.vehicleId);
    if(!previous||key.associatedAt>previous.associatedAt||
      (key.associatedAt===previous.associatedAt&&key.miToken>previous.miToken))byVehicle.set(key.vehicleId,key);
  }
  return parsePairingData({schema:1,keys:[...byVehicle.values()].sort((a,b)=>a.vehicleId<b.vehicleId?-1:1)});
}
