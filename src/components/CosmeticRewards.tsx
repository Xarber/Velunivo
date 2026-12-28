// SPDX-License-Identifier: AGPL-3.0-only
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {View,Pressable,Image,StyleSheet,Platform} from 'react-native';
import {type ProfileBadge,profileBadges,navigationArrows,locationPins,scratchStyles} from '../core/cosmeticRewards';
import type {ExplorationProgress} from '../core/explorationProgress';
import {rewardAvatars} from '../core/rewardAvatars';
import {readBadges,milestoneBadges} from '../core/riderBadges';
import {t} from '../i18n/core';
import {useRewardTesting,useDisplayCosmetics,selectTestReward} from '../services/rewardTesting';
import {useStore} from '../services/store';
import {RowGroup} from './InsetRows';
import Text from './LocalizedText';
import RiderBadges from './RiderBadges';
import {usePalette} from './ui';
import {motionProps} from './WebMotion';

const arrows={
  classic:require('../../assets/navigation/classic.png'),
  chevron:require('../../assets/navigation/chevron.png'),
  compass:require('../../assets/navigation/compass.png'),
};

export function RewardGroup({title,children,hint}:{title:string;children:React.ReactNode;hint?:string}){
  const p=usePalette();
  return <View style={{gap:8}}>
    <Text accessibilityRole="header" style={[s.heading,{color:p.text}]}>{title}</Text>
    <RowGroup>{children}</RowGroup>
    {hint&&<Text style={[s.hint,{color:p.muted}]}>{hint}</Text>}
  </View>;
}

export function RewardRow({name,locked,selected,index,xp,onPress,children,requirement}:{
  name:string;locked:boolean;selected:boolean;index:number;xp:number;onPress:()=>void;
  children:React.ReactNode;requirement?:string;
}){
  const p=usePalette();
  const price=requirement??(xp>0?xp+' XP':'');
  // Web buttons already expose their visible text and disabled state. An
  // explicit label would override the native name derived from both lines.
  const label=Platform.OS==='web'?undefined:[t(name),price,locked?t('Locked'):''].filter(Boolean).join(', ');
  return <Pressable {...motionProps('row')} accessibilityLabel={label} accessibilityRole="button"
    aria-pressed={selected} accessibilityState={{selected,disabled:locked}} disabled={locked}
    onPress={onPress} style={({pressed})=>[s.row,pressed&&{backgroundColor:p.line}]}>
    {index>0&&<View pointerEvents="none" style={[s.divider,{backgroundColor:p.line}]}/>}
    <View aria-hidden style={s.preview}>{children}</View>
    <View style={{flex:1,minWidth:0,gap:2}}>
      <Text style={{color:p.text,fontSize:16,fontWeight:selected?'600':'500'}}>{name}</Text>
      {!!price&&<Text translate={false} style={{color:p.muted,fontSize:13}}>{price}</Text>}
    </View>
    {locked?<Ionicons aria-hidden name="lock-closed-outline" color={p.muted} size={18}/>:
      selected?<Ionicons aria-hidden name="checkmark" color={p.accent} size={23}/>:null}
  </Pressable>;
}

export default function CosmeticRewards({awards}:{awards:ExplorationProgress}){
  const p=usePalette();
  const {navigationOptions:saved,updateNavigationOptions:save}=useStore();
  const test=useRewardTesting(),n=useDisplayCosmetics(saved),testing=saved.developerMode&&test.enabled;
  const update=(patch:Parameters<typeof save>[0])=>testing?selectTestReward(patch):save(patch);
  const chosen=readBadges(n.profileBadges,n.profileBadge),earned=milestoneBadges(awards);
  const toggle=(id:ProfileBadge)=>{
    const next=id==='none'?[]:chosen.includes(id)?chosen.filter(b=>b!==id):[...chosen,id].slice(-3);
    update({profileBadges:next.join(','),profileBadge:next[0]??'none'});
  };
  const locked=(price:number)=>!testing&&awards.xp<price;
  return <>
    <RewardGroup title="Profile badges" hint="Choose up to three badges. Milestone badges appear automatically.">
      {profileBadges.map(({id,name,xp},i)=>{
        const milestone=id==='completion'||id==='level50';
        const automatic=earned.includes(id);
        return <RewardRow key={id} index={i} name={name} xp={xp} onPress={()=>toggle(id)}
          selected={id==='none'?chosen.length===0:chosen.includes(id)}
          requirement={milestone?(automatic?t('Unlocked'):id==='completion'?t('All achievements'):'LVL 50'):undefined}
          locked={milestone?!testing&&!automatic:locked(xp)}>
          {id==='none'?<Ionicons name="person-outline" size={22} color={p.muted}/>:
            <View style={{width:16,height:16}}><RiderBadges size={26} badges={[id]}/></View>}
        </RewardRow>;
      })}
    </RewardGroup>
    <RewardGroup title="Navigation arrows">
      {navigationArrows.map(({id,name,xp},i)=><RewardRow key={id} index={i} name={name} xp={xp}
        locked={locked(xp)} selected={(n.navigationArrow??'classic')===id} onPress={()=>update({navigationArrow:id})}>
        <Image source={arrows[id]} style={{width:32,height:32}} resizeMode="contain"/>
      </RewardRow>)}
    </RewardGroup>
    <RewardGroup title="Location pins">
      {locationPins.map(({id,name,xp},i)=><RewardRow key={id} index={i} name={name} xp={xp}
        locked={locked(xp)} selected={(n.locationPin??'classic')===id} onPress={()=>update({locationPin:id})}>
        <View style={{width:26,height:26,borderRadius:id==='diamond'?6:13,backgroundColor:p.accent,
          borderWidth:id==='halo'?5:1,borderColor:p.line}}/>
      </RewardRow>)}
    </RewardGroup>
    <RewardGroup title="Scratch map style">
      {scratchStyles.map(({id,name,xp},i)=><RewardRow key={id} index={i} name={name} xp={xp}
        locked={locked(xp)} selected={(n.scratchStyle??'soft')===id} onPress={()=>update({scratchStyle:id})}>
        <View style={{width:26,height:26,borderRadius:id==='crisp'?3:10,backgroundColor:p.accent+'24',
          borderColor:p.accent,borderWidth:2}}/>
      </RewardRow>)}
    </RewardGroup>
    <RewardGroup title="Profile avatars">
      {rewardAvatars.map(({id,name,xp,uri},i)=><RewardRow key={id} index={i} name={name} xp={xp}
        locked={awards.xp<xp} selected={saved.groupPhoto===uri} onPress={()=>save({groupPhoto:uri})}>
        <Image source={{uri}} style={{width:38,height:38,borderRadius:19}}/>
      </RewardRow>)}
    </RewardGroup>
  </>;
}

const s=StyleSheet.create({
  heading:{fontSize:17,fontWeight:'700',marginHorizontal:6},
  hint:{fontSize:13,lineHeight:18,marginHorizontal:10},
  row:{flexDirection:'row',alignItems:'center',gap:12,minHeight:56,paddingVertical:9,paddingHorizontal:14},
  preview:{width:38,alignItems:'center',justifyContent:'center'},
  divider:{position:'absolute',top:0,start:64,end:0,height:StyleSheet.hairlineWidth},
});
