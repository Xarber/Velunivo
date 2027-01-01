import {resolveShareOrigin} from '../sharing/hostConfig';
import {incomingShare} from '../sharing/incomingShare';
import {receiveMapLink} from '../sharing/mapInbox';
import {receiveTrack} from '../sharing/trackInbox';
// Canonical HTTPS and custom scheme links resolve to the same web/native screens.
export function redirectSystemPath({path}:{path:string;initial:boolean}){
 try{
   const u=new URL(path,'velunivo://app');
   if(u.protocol==='velunivo:'){
     if(u.hostname==='expo-sharing')return receiveMapLink(incomingShare()??'');
     const route=u.hostname==='share'?'/share'+u.pathname:!u.hostname?u.pathname:'';
     if(route==='/share/maps')return receiveMapLink(u.searchParams.get('map')??'');
     if(route==='/share/route' && (u.searchParams.has('v')||u.hash))return receiveTrack(u);
     if(route.startsWith('/share/'))return route+u.search;
   }
   if(u.protocol==='https:'&&u.hostname===new URL(resolveShareOrigin(process.env.EXPO_PUBLIC_SHARE_ORIGIN)).hostname&&u.pathname.startsWith('/share/')){
     if(u.pathname==='/share/route' && (u.searchParams.has('v')||u.hash))return receiveTrack(u);
     return u.pathname+u.search;
   }
   return path;
 }catch{return '/';}
}
