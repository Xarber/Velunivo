// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect} from 'react';
import {AppState} from 'react-native';
import {router,useRootNavigationState} from 'expo-router';
import {File,Paths} from 'expo-file-system';
import {pendingMapLink,receiveMapLink} from '../sharing/mapInbox';

// Only used if the extension could not launch the app. A sideloaded app
// may have no shared group at all. No other group or file is inspected.
function checkInbox(){
  try{
    const root=Paths.appleSharedContainers['group.app.velunivo.mobile'];
    if(!root)return;
    const file=new File(root,'velunivo-map-inbox.json');
    if(!file.exists)return;
    const url=file.size<=16384?pendingMapLink(file.textSync()):undefined;
    if(url)router.push(receiveMapLink(url) as '/share/maps');
    file.delete();
  }catch{ /* App Group unavailable or protected while the device is locked. */ }
}
export default function MapShareInbox(){
  const navigation=useRootNavigationState();
  useEffect(()=>{
    if(!navigation?.key)return;
    if(AppState.currentState==='active')checkInbox();
    const listener=AppState.addEventListener('change',state=>{if(state==='active')checkInbox();});
    return ()=>listener.remove();
  },[navigation?.key]);
  return null;
}
