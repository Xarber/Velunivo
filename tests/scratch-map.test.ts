import test from 'node:test';import assert from 'node:assert/strict';
import {cellToLatLng,gridDisk,getResolution} from 'h3-js';
import {emptyScratch,parseScratch,mergeScratch,visitScratch,scratchCell,scratchGeometry,createScratchProjector,scratchVisible,ScratchFixGate} from '../src/core/scratchMap';
import {createScratchArchive} from '../src/core/scratchArchive';
import {Fix,Coord} from '../src/core/types';
const origin:Coord=[12.49,41.89],id=scratchCell(origin),[lat,lon]=cellToLatLng(id),center:Coord=[lon,lat];
const fix=(coordinate=center,timestamp=Date.now(),accuracy=3):Fix=>({coordinate,timestamp,accuracy,speed:4});
const fixture=()=>{const values=new Map<string,string>();const archive=createScratchArchive({getItem:async k=>values.get(k)||null,setItem:async(k,v)=>{values.set(k,v);}});return {archive,values};};
test('fixed tiles, timestamps, schema validation and merge preserve unique cells',()=>{let index=visitScratch(emptyScratch(),origin,1000,'a').index;index=visitScratch(index,origin,2000,'b').index;assert.equal(Object.keys(index.tiles).length,1);assert.equal(index.tiles[id].firstVisited,1000);assert.equal(index.tiles[id].lastVisited,2000);assert.equal(getResolution(id),10);assert.deepEqual(parseScratch(JSON.parse(JSON.stringify(index))),index);assert.throws(()=>parseScratch({...index,tiles:{bad:index.tiles[id]}}));const merged=mergeScratch(index,visitScratch(emptyScratch(),origin,500,'older').index);assert.equal(merged.tiles[id].firstVisited,500);assert.equal(merged.tiles[id].lastVisited,2000);assert.deepEqual(mergeScratch(merged,merged),merged);});
test('GPS gate rejects poor accuracy, outdated fixes, duplicates and teleportation',()=>{const gate=new ScratchFixGate(),now=Date.now();assert.equal(gate.accept(fix(center,now,50),now),false);assert.equal(gate.accept(fix(center,now-16000),now),false);assert.equal(gate.accept(fix(center,now),now),true);assert.equal(gate.accept(fix(center,now),now),false);assert.equal(gate.accept(fix([0,0],now+1000),now+1000),false);assert.equal(gate.accept(fix(center,now+2000),now+2000),true);});
test('collection requires an explicit real session and enabled preference; display is independent',async()=>{const {archive,values}=fixture();await archive.accept('none',fix());assert.equal(Object.keys(archive.getSnapshot().index.tiles).length,0);archive.begin('ride');archive.configure(false,'always');await archive.accept('ride',fix());assert.equal(Object.keys(archive.getSnapshot().index.tiles).length,0);archive.configure(true,'never');await archive.accept('ride',fix());await archive.end('ride');assert.equal(archive.getSnapshot().recap,null);assert.equal(Object.keys(JSON.parse(values.get('scratch-map-v1')!).tiles).length,1);assert.equal(scratchVisible('never',false),false);assert.equal(scratchVisible('home',true),false);assert.equal(scratchVisible('home',false),true);assert.equal(scratchVisible('never',true,true),true);});
test('new-cell recap is one-time, and later rides update visits without new-cell replay',async()=>{const {archive}=fixture();archive.configure(true,'always');archive.begin('ride');await archive.accept('ride',fix());await archive.end('ride');assert.deepEqual(archive.getSnapshot().recap?.cells,[id]);archive.dismissRecap();archive.begin('again');await archive.accept('again',fix());await archive.end('again');assert.equal(archive.getSnapshot().recap,null);});
test('reset tombstone prevents old sync resurrecting tiles, explicit recovery can restore old visit dates',async()=>{const {archive}=fixture();archive.begin('ride');await archive.accept('ride',fix(center,Date.now()-1000));await archive.end('ride');const old=archive.getSnapshot().index;await archive.reset();assert.equal(Object.keys(mergeScratch(archive.getSnapshot().index,old).tiles).length,0);await archive.recover([{coordinate:center,timestamp:1000,rideId:'old',approximate:true}]);const recovered=archive.getSnapshot().index;assert.equal(recovered.tiles[id].firstVisited,1000);assert.equal(recovered.tiles[id].approximate,true);assert.equal(Object.keys(mergeScratch(recovered,old).tiles).length,1);assert.doesNotThrow(()=>parseScratch(recovered));await archive.reset();assert.equal(Object.keys(archive.getSnapshot().index.tiles).length,0);});
test('continuous fog cuts visited areas out with rounded holes and highlights only new areas',()=>{const index=visitScratch(emptyScratch(),center,1000).index,bounds:[number,number,number,number]=[lon-.003,lat-.003,lon+.003,lat+.003];const data=scratchGeometry(index,bounds);assert.equal(data.features.length,1);assert.equal(data.features[0].geometry.coordinates.length,2);assert(data.features[0].geometry.coordinates[1].length>7);const highlighted=scratchGeometry(index,bounds,[id]);assert.equal(highlighted.features.filter(f=>f.properties.highlight).length,1);assert(scratchGeometry(index,[-180,-85,180,85]).features.length<1262);});
test('native-scale cells are not tiny and differ across neighbouring streets only when truly crossed',()=>{assert.equal(gridDisk(id,1).length,7);const a=cellToLatLng(id),b=cellToLatLng(gridDisk(id,1)[1]);assert.notDeepEqual(a,b);});
test('a visited ring does not uncover the unvisited island in its middle',()=>{let index=emptyScratch();for(const cell of gridDisk(id,1).filter(x=>x!==id)){const [la,lo]=cellToLatLng(cell);index=visitScratch(index,[lo,la],1000).index;}const data=scratchGeometry(index,[lon-.005,lat-.005,lon+.005,lat+.005]);assert(data.features.some(f=>f.id.startsWith('island-')));assert.equal(index.tiles[id],undefined);});
test('GPS arriving during a storage write remains dirty and is persisted by the next flush',async()=>{const values=new Map<string,string>();let release:(()=>void)|undefined,hold=true;const archive=createScratchArchive({getItem:async()=>null,setItem:async(k,v)=>{if(hold)await new Promise<void>(r=>{release=r;});values.set(k,v);}});archive.begin('ride');await archive.accept('ride',fix());const writing=archive.flush();while(!release)await Promise.resolve();const other=gridDisk(id,2).at(-1)!;const [la,lo]=cellToLatLng(other);const recovering=archive.recover([{coordinate:[lo,la],timestamp:1000,rideId:'recovery'}]);await Promise.resolve();hold=false;release!();await writing;await recovering;assert.equal(Object.keys(JSON.parse(values.get('scratch-map-v1')!).tiles).length,2);});

test('zoomed-out display groups child cells without modifying the stored GPS index',async()=>{
 const {scratchDisplayResolution,scratchTileVisits}=await import('../src/core/scratchMap');
 const {cellToParent}=await import('h3-js');
 const index=visitScratch(emptyScratch(),center,1000).index,before=JSON.stringify(index),bounds:[number,number,number,number]=[lon-.2,lat-.2,lon+.2,lat+.2];
 assert.equal(scratchDisplayResolution([lon-.003,lat-.003,lon+.003,lat+.003]),10);assert.equal(scratchDisplayResolution(bounds),8);assert.equal(scratchDisplayResolution([-180,-85,180,85]),8);
 const geometry=scratchGeometry(index,bounds);assert.equal(geometry.resolution,8);assert.deepEqual(scratchTileVisits(index,cellToParent(id,8)),{firstVisited:1000,lastVisited:1000,approximate:false});assert.equal(JSON.stringify(index),before);
});

test('coarse display uses one explored parent for its scratched children and exposes aggregate visit dates',async()=>{
 const {cellToParent,cellToChildren}=await import('h3-js'),{scratchTileVisits}=await import('../src/core/scratchMap');
 const parent=cellToParent(id,9),children=cellToChildren(parent,10);let index=emptyScratch();
 for(let i=0;i<6;i++){const [la,lo]=cellToLatLng(children[i]);index=visitScratch(index,[lo,la],1000+i*1000).index;}
 const [la,lo]=cellToLatLng(parent),bounds:[number,number,number,number]=[lo-.04,la-.04,lo+.04,la+.04];
 const coarse=scratchGeometry(index,bounds);assert.equal(coarse.resolution,9);assert.equal(coarse.features[0].geometry.coordinates.length,2);assert.equal(Object.keys(index.tiles).length,6);assert.equal(scratchTileVisits(index,parent)?.firstVisited,1000);assert.equal(scratchTileVisits(index,parent)?.lastVisited,6000);
});

test('pitched maps cover distant corners and pre-render nearby visits without changing tile resolution',()=>{
  const viewport:[number,number,number,number]=[lon-.012,lat-.014,lon+.012,lat+.014];
  const outside:Coord=[lon+.05,lat+.055];
  const index=visitScratch(emptyScratch(),outside,1).index;
  const before=JSON.stringify(index);
  const flat=scratchGeometry(index,viewport);
  const tilted=scratchGeometry(index,viewport,[],'soft',true);
  assert.equal(tilted.resolution,10);
  assert.equal(flat.resolution,10);
  assert.equal(flat.features[0].geometry.coordinates.length,1);
  assert.equal(tilted.features[0].geometry.coordinates.length,2);
  const [[west,south],,[east,north]]=tilted.features[0].geometry.coordinates[0];
  const span=viewport[3]-viewport[1];
  // Overscan must cover the far plane even as the rider rotates a pitched
  // camera above the old viewport. Test every 15 degrees around the rider.
  for(let degree=0;degree<360;degree+=15){
    const angle=degree*Math.PI/180;
    const x=lon+5*span*Math.sin(angle)/Math.cos(lat*Math.PI/180);
    const y=lat+5*span*Math.cos(angle);
    assert.ok(x>west && x<east && y>south && y<north);
  }
  assert.equal(JSON.stringify(index),before);
});

test('moving Your ride reuses the mask, but discoveries, pan, pitch and real zoom changes update it',()=>{
  const frame=(shift:number,r=.014):[number,number,number,number]=>[lon-r,lat+shift-r,lon+r,lat+shift+r];
  const index=emptyScratch();
  const project=createScratchProjector();
  const old=project(index,frame(0),'');
  assert.equal(old,project(index,frame(.01,.012),''));
  assert.equal(old,project(index,frame(-.012,.015),''));
  const visited=visitScratch(index,center,1).index;
  const changed=project(visited,frame(.009),'');
  assert.notEqual(changed,old);
  assert.equal(changed.features[0].geometry.coordinates.length,2);
  const highlight=project(visited,frame(.009),id);
  assert.ok(highlight.features.some(f=>f.properties.highlight));
  const tilted=project(visited,frame(.009),id,'soft',true);
  assert.notEqual(tilted,highlight);
  assert.equal(tilted,project(visited,frame(0),id,'soft',true));
  const crisp=project(visited,frame(0),id,'crisp',true);
  assert.notEqual(tilted,crisp);
  const moved=project(visited,frame(.5),id,'crisp',true);
  assert.notEqual(moved,crisp);
  assert.equal(moved.features[0].geometry.coordinates.length,1);
  assert.equal(project(visited,frame(0,.022),'').resolution,10);
  assert.equal(project(visited,frame(0,.023),'').resolution,9);
  assert.equal(project(visited,frame(0,.09),'').resolution,8);
  assert.equal(project(visited,frame(0,.013),'').resolution,10);
  assert.equal(project(visited,[NaN,0,1,1],'').features.length,0);
  assert.equal(project(visited,frame(0),'').features.length,1);
});

test('scratch buffer stays inside geographic bounds and retains a visited hole at high latitudes',()=>{
  const cold:Coord=[5,78];
  const index=visitScratch(emptyScratch(),cold,20).index;
  const polar=scratchGeometry(index,[4.90,77.97,5.1,78.03],[],'soft',true);
  assert.equal(polar.features[0].geometry.coordinates.length,2);
  const edge=scratchGeometry(index,[-179.5,-84,179.5,84],[],'soft',true);
  for(const [x,y] of edge.features[0].geometry.coordinates[0]){
    assert(Math.abs(x)<=180 && Math.abs(y)<=90);
  }
  assert.deepEqual(scratchGeometry(index,[5,4,0,3]).features,[]);
});
