// SPDX-License-Identifier: AGPL-3.0-only
// Only revisions and content addresses travel in the index. No file paths,
// device identifiers, private credentials, coordinates or media belong here.
export const rideBlockBytes=768*1024;
export const rideHash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const rideKey=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9._-]{1,160}$/.test(v);
export type RideEntry={id:string;hash:string;modifiedAt:number;deleted?:true;blocks?:string[]};
export type RideIndex={schema:2;category:'recorded-rides';items:RideEntry[]};

export function parseRideIndex(value:unknown,now=Date.now()):RideIndex{
  const v=value as RideIndex;
  if(!v||v.schema!==2||v.category!=='recorded-rides'||!Array.isArray(v.items)||v.items.length>20000||
    Object.keys(v).some(k=>!['category','schema','items'].includes(k)))throw new Error('422');
  const ids=new Set<string>();
  let total=0,live=0;
  for(const entry of v.items){
    if(!entry||!rideKey(entry.id)||ids.has(entry.id)||!rideHash(entry.hash)||
       !Number.isFinite(entry.modifiedAt)||entry.modifiedAt<0||entry.modifiedAt>now+300000||
       Object.keys(entry).some(k=>!['id','hash','modifiedAt','deleted','blocks'].includes(k)))throw new Error('422');
    ids.add(entry.id);
    if(entry.deleted===true){
      if(entry.blocks!==undefined)throw new Error('422');
    }else{
      if(entry.deleted!==undefined||!Array.isArray(entry.blocks)||!entry.blocks.length||
         entry.blocks.length>512||!entry.blocks.every(rideHash))throw new Error('422');
      total+=entry.blocks.length;
      if(++live>10000||total>25000)throw new Error('413');
    }
  }
  return v;
}

export function rideDigests(index:RideIndex){
  return new Set(index.items.flatMap(item=>item.blocks??[]));
}
