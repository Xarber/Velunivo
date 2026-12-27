// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import {View} from 'react-native';
import {useBluetoothPreferences} from '../bluetooth/react';
import {metricVisible} from '../bluetooth/preferences';
import {metricLabels} from '../bluetooth/telemetry';
import type {TelemetryInsight,SensorQuality,NormalizedComparison} from '../core/telemetryInsights';
import {languageTag,t} from '../i18n/core';
import DetailRow from './DetailRow';
import InfoButton from './InfoButton';
import {RowGroup} from './InsetRows';
import Text from './LocalizedText';
import ProgressTrack from './ProgressTrack';
import {usePalette} from './ui';

export default function TelemetryEvidence({sensors,insights,comparisons=[]}:{
 sensors:SensorQuality[];insights:TelemetryInsight[];comparisons?:NormalizedComparison[];
}){
 const p=usePalette(),{preferences}=useBluetoothPreferences();
 const available=(row:{metric:SensorQuality['metric']})=>metricVisible(preferences,row.metric);
 const visible=sensors.filter(available),matched=comparisons.filter(available);
 const number=new Intl.NumberFormat(languageTag(),{maximumFractionDigits:2});
 const warning=p.dark?'#FFBF71':'#924D0B';
 return <View style={{gap:14}}>
  {insights.filter(available).map(i=><View key={i.id} style={{padding:16,borderRadius:18,backgroundColor:p.card,gap:8}}>
    <DetailRow icon="bulb-outline"><Text style={{color:p.text,fontSize:16,fontWeight:'600'}}>{i.message}</Text></DetailRow>
    {i.value!==undefined&&<Text translate={false} style={{color:p.accent,fontSize:18,fontWeight:'700'}}>{number.format(i.value)} {i.unit}</Text>}
    <Text style={{color:p.muted,fontSize:14,lineHeight:20}}>{i.detail}</Text>
    <Text style={{color:p.text,fontSize:13,fontWeight:'500'}}>{i.confidence==='high'?'High confidence':'Moderate confidence'}</Text>
  </View>)}
  {matched.length>0&&<>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
      <Text accessibilityRole="header" style={{flex:1,color:p.text,fontSize:18,fontWeight:'700'}}>Condition-matched comparisons</Text>
      <InfoButton title={t('Condition-matched comparisons')}>Matched on available speed, distance, mode, terrain, charge, temperature and load. Weather and traffic may still differ.</InfoButton>
    </View>
    <RowGroup>{matched.map((c,index)=>
      <View key={c.id} style={{paddingVertical:14,marginHorizontal:16,gap:6,borderTopWidth:index?1:0,borderTopColor:p.line}}>
        <Text style={{color:p.text,fontWeight:'600'}}>{c.label}</Text>
        <Text translate={false} style={{color:p.accent,fontSize:16,fontWeight:'600'}}>{number.format(c.current)} {c.unit}
          <Text translate={false} style={{color:p.muted,fontSize:14,fontWeight:'400'}}> · {t('Typical')} {number.format(c.baseline)} {c.unit}</Text>
        </Text>
        <Text style={{color:p.muted,fontSize:13}}>{c.rides} {t('comparable rides')}</Text>
      </View>)}
    </RowGroup>
  </>}
  {visible.length>0&&<>
    <DetailRow icon="pulse-outline" heading><Text style={{color:p.text,fontSize:18,fontWeight:'700'}}>Sensor reliability</Text></DetailRow>
    <RowGroup>{visible.map((q,index)=><View key={q.metric} style={{paddingVertical:14,marginHorizontal:16,gap:7,borderTopWidth:index?1:0,borderTopColor:p.line}}>
      <View style={{flexDirection:'row',alignItems:'baseline',gap:10}}>
        <Text style={{flex:1,color:p.text,fontSize:16,fontWeight:'600'}}>{metricLabels[q.metric]}</Text>
        <Text style={{color:p.text,fontWeight:'600',fontVariant:['tabular-nums']}}>{Math.round(q.coverage)}%</Text>
      </View>
      <ProgressTrack label={t(metricLabels[q.metric])+', '+t('Fresh coverage')} ratio={q.coverage/100} thin/>
      <Text style={{color:p.muted,fontSize:13}}>{t('Fresh coverage')} · {q.readings} {t('readings')}</Text>
      {q.medianInterval!==undefined&&q.p95Interval!==undefined&&<Text translate={false} style={{color:p.muted,fontSize:13}}>
        {t('Median sample interval')} · {number.format(q.medianInterval)} s · P95 {number.format(q.p95Interval)} s
      </Text>}
      {!!q.stale&&<Text style={{color:warning,fontSize:13}}>{t('Stale samples')} · {q.stale}</Text>}
      {!!q.invalid&&<Text style={{color:warning,fontSize:13}}>{t('Invalid readings')} · {q.invalid}</Text>}
    </View>)}</RowGroup>
  </>}
 </View>;
}
