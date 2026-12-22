// SPDX-License-Identifier: AGPL-3.0-only
import {getSharedPayloads,clearSharedPayloads} from 'expo-sharing';
import {extractMapLink} from '../../server/shared/mapLinks';

export function incomingShare(){
  try{
    const received=getSharedPayloads();
    clearSharedPayloads();
    for(const entry of received){
      if(entry.shareType!=='text' && entry.shareType!=='url')continue;
      const link=extractMapLink(entry.value);
      if(link)return link;
    }
  }catch{ /* Ignore intents that did not come from a text share. */ }
}
