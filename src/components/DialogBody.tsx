// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {ScrollView} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {FormViewport,phoneForm} from './KeyboardPage';

// Each modal has its own window. Its insets can differ from the map's
// after rotation. Center short cards and let long cards scroll from the top.
export default function DialogBody({children,backdrop='#0008'}:{
  children:React.ReactNode;backdrop?:string;
}){
  return <SafeAreaProvider>
    <SafeAreaView style={{flex:1,backgroundColor:backdrop}}>
      <FormViewport><ScrollView {...phoneForm} keyboardShouldPersistTaps="handled" style={{flex:1}}
        contentContainerStyle={{flexGrow:1,justifyContent:'center',paddingHorizontal:20,paddingVertical:12}}>
        {children}
      </ScrollView></FormViewport>
    </SafeAreaView>
  </SafeAreaProvider>;
}
