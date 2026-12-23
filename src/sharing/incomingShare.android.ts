// SPDX-License-Identifier: AGPL-3.0-only
import {getSharedPayloads,clearSharedPayloads} from 'expo-sharing';
import {extractMapLink,preferredMapLink} from '../../server/shared/mapLinks';

export function incomingShare(){
  try{
    const received=getSharedPayloads();
    clearSharedPayloads();
    const links:string[]=[];
    for(const entry of received.slice(0,16)){
      if(entry.shareType!=='text' && entry.shareType!=='url')continue;
      const link=extractMapLink(entry.value);
      if(link)links.push(link);
    }
    return preferredMapLink(links);
  }catch{ /* Ignore intents that did not come from a text share. */ }
}
