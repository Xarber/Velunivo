import {ScratchIndex} from './scratchMap';
import {RecordedRide} from './recordings';
export interface ExplorationProgress {schema:1;xp:number;achievements:string[];quests?:Record<string,{xp:number;completedAt:number}>;}
export const explorationAchievements=[
 {id:'first-tile',name:'First discovery',icon:'compass-outline',goal:1,kind:'tiles'},
 {id:'tiles-100',name:'Neighbourhood explorer',icon:'map-outline',goal:100,kind:'tiles'},
 {id:'tiles-1000',name:'City explorer',icon:'globe-outline',goal:1000,kind:'tiles'},
 {id:'rides-10',name:'Regular rider',icon:'bicycle-outline',goal:10,kind:'rides'},
 {id:'km-100',name:'Beyond the familiar',icon:'trail-sign-outline',goal:100,kind:'km'},
 {id:'week-25',name:'Weekly explorer',icon:'trophy-outline',goal:70,kind:'week'},
 {id:'tiles-10',name:'A new corner',icon:'compass-outline',goal:10,kind:'tiles'},
 {id:'tiles-50',name:'Local explorer',icon:'map-outline',goal:50,kind:'tiles'},
 {id:'tiles-250',name:'Beyond your neighbourhood',icon:'map-outline',goal:250,kind:'tiles'},
 {id:'tiles-500',name:'Across town',icon:'globe-outline',goal:500,kind:'tiles'},
 {id:'tiles-2500',name:'Unfamiliar streets',icon:'globe-outline',goal:2500,kind:'tiles'},
 {id:'rides-3',name:'Finding your rhythm',icon:'bicycle-outline',goal:3,kind:'rides'},
 {id:'rides-25',name:'Everyday adventures',icon:'bicycle-outline',goal:25,kind:'rides'},
 {id:'rides-50',name:'Fifty journeys',icon:'trophy-outline',goal:50,kind:'rides'},
 {id:'rides-100',name:'Century rider',icon:'trophy-outline',goal:100,kind:'rides'},
 {id:'km-10',name:'First ten kilometres',icon:'trail-sign-outline',goal:10,kind:'km'},
 {id:'km-50',name:'Going places',icon:'trail-sign-outline',goal:50,kind:'km'},
 {id:'km-500',name:'Long way round',icon:'trail-sign-outline',goal:500,kind:'km'},
 {id:'km-1000',name:'A thousand kilometres',icon:'trophy-outline',goal:1000,kind:'km'},
 {id:'week-50',name:'A week of discoveries',icon:'compass-outline',goal:50,kind:'week'},
 {id:'week-100',name:'An adventurous week',icon:'trophy-outline',goal:100,kind:'week'},
] as const;
export const emptyExplorationProgress=():ExplorationProgress=>({schema:1,xp:0,achievements:[]});
export function parseExplorationProgress(raw:unknown):ExplorationProgress{const v=raw as ExplorationProgress;if(!v||v.schema!==1||!Number.isSafeInteger(v.xp)||v.xp<0||v.xp>100000000||!Array.isArray(v.achievements)||v.achievements.some(id=>!explorationAchievements.some(a=>a.id===id)))return emptyExplorationProgress();const quests=Object.fromEntries(Object.entries(v.quests||{}).filter(([id,q])=>/^(daily|area):\d{4}-\d{2}-\d{2}$/.test(id)&&q&&Number.isInteger(q.xp)&&q.xp>0&&q.xp<=500&&Number.isFinite(q.completedAt)&&q.completedAt>=0));return {schema:1,xp:v.xp,achievements:[...new Set(v.achievements)],quests};}
export function mergeExplorationProgress(a:ExplorationProgress,b:ExplorationProgress):ExplorationProgress{const quests={...a.quests};for(const [id,q] of Object.entries(b.quests||{})){const old=quests[id];if(!old||q.xp>old.xp||q.xp===old.xp&&q.completedAt<old.completedAt)quests[id]=q;}return {schema:1,xp:Math.max(a.xp,b.xp),achievements:[...new Set([...a.achievements,...b.achievements])].sort(),quests};}
export function explorationProgress(index:ScratchIndex,rides:RecordedRide[],previous=emptyExplorationProgress(),now=Date.now()){
 const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-(start.getDay()+6)%7);
 const values={tiles:0,rides:0,km:0,week:0},since=start.getTime();
 for(const id in index.tiles){
   if(!Object.prototype.hasOwnProperty.call(index.tiles,id))continue;
   const tile=index.tiles[id];
   values.tiles++;
   if(!tile.approximate&&tile.firstVisited>=since&&tile.firstVisited<=now)values.week++;
 }
 let meters=0;
 for(const ride of rides){
   if(ride.status==='recording')continue;
   values.rides++;
   if(Number.isFinite(ride.meters)&&ride.meters>0)meters+=ride.meters;
 }
 values.km=meters/1000;
 const earned=explorationAchievements.filter(a=>values[a.kind]>=a.goal).map(a=>a.id),progress=mergeExplorationProgress(previous,{schema:1,xp:values.tiles*5+Math.floor(values.km)*2+values.rides*10+Object.values(previous.quests||{}).reduce((n,q)=>n+q.xp,0),achievements:earned});
 const level=1+Math.floor(Math.sqrt(progress.xp/100)),base=100*(level-1)**2,next=100*level**2;
 return {progress,level,nextXP:next,levelFraction:(progress.xp-base)/(next-base),weeklyTiles:values.week,weeklyGoal:70,values};
}

/** Return a write candidate only if it adds durable progress. Account imports
 * and locally earned rewards use the same max/earliest-timestamp rules. */
export function mergeProgressChange(current:ExplorationProgress,incoming:ExplorationProgress){
  if(incoming.xp<=current.xp &&
     incoming.achievements.every(id=>current.achievements.includes(id)) &&
     Object.entries(incoming.quests??{}).every(([id,q])=>{
       const old=current.quests?.[id];
       return !!old&&(old.xp>q.xp||old.xp===q.xp&&old.completedAt<=q.completedAt);
     }))return null;
  return mergeExplorationProgress(current,incoming);
}

export function achievementGroups({values,progress}:ReturnType<typeof explorationProgress>){
  const earned=new Set(progress.achievements);
  const pending=explorationAchievements.filter(a=>!earned.has(a.id));
  const complete=explorationAchievements.filter(a=>earned.has(a.id));
  pending.sort((a,b)=>values[b.kind]/b.goal-values[a.kind]/a.goal);
  return {pending,complete};
}

// Keep the first encountered day on ties, like the previous stable sort.
// Local calendar dates matter here, including days that cross a DST change.
export function bestExplorationDay({tiles}:ScratchIndex){
  const days=new Map<number,{date:Date;count:number}>();
  const d=new Date(0);
  for(const id in tiles){
    const tile=tiles[id];
    if(tile.approximate||!Number.isFinite(d.setTime(tile.firstVisited)))continue;
    const day=(d.getFullYear()*12+d.getMonth())*32+d.getDate();
    const found=days.get(day);
    if(found)found.count++;
    else days.set(day,{date:new Date(d.getTime()),count:1});
  }
  let best:{date:Date;count:number}|undefined;
  for(const day of days.values())if(!best||best.count<day.count)best=day;
  return best;
}
