import test from 'node:test';import assert from 'node:assert/strict';import {calculateOfflineRoute,validateRoadPack,RoadPack,OSMElement,mappedLimit} from '../src/core/offlineRouting';import {defaultProfile} from '../src/core/types';
const node=(id:number,lon:number,lat=45):OSMElement=>({type:'node',id,lon,lat});const way=(id:number,nodes:number[],tags:Record<string,string>={}):OSMElement=>({type:'way',id,nodes,tags:{highway:'residential',name:'Street '+id,...tags}});
const pack=(extra:OSMElement[]=[]):RoadPack=>({schema:1,id:'test',name:'Test network',downloadedAt:1,bounds:[8.99,44.99,9.02,45.02],elements:[node(1,9),node(2,9.001),node(3,9.002),node(4,9.001,45.001),way(10,[1,2]),way(11,[2,3]),way(12,[2,4,3]),...extra]});
test('offline graph computes a real path with speed limits and instruction indexes',()=>{const p=pack();p.elements.find(e=>e.id===11)!.tags!.maxspeed='30';const r=calculateOfflineRoute(p,[9,45],[9.002,45],'bike',defaultProfile);assert.equal(r.source,'local-osm');assert.equal(r.coordinates.length,3);assert(r.steps.every(s=>s.index>=0&&s.index<r.coordinates.length));assert.deepEqual(r.details.max_speed,[[1,2,30]]);assert.equal(r.steps.at(-1)?.sign,4);});
test('node-via forbidden turns take the detour, while except=bicycle remains available to bicycles',()=>{const relation:OSMElement={type:'relation',id:99,tags:{type:'restriction',restriction:'no_right_turn'},members:[{type:'way',role:'from',ref:10},{type:'way',role:'to',ref:11},{type:'node',role:'via',ref:2}]};const p=pack([relation]);assert.equal(calculateOfflineRoute(p,[9,45],[9.002,45],'car',defaultProfile).coordinates.length,4);relation.tags!.except='bicycle';assert.equal(calculateOfflineRoute(p,[9,45],[9.002,45],'bike',defaultProfile).coordinates.length,3);});
test('one-way direction is enforced, with explicit bicycle exemption supported',()=>{const p=pack();p.elements=p.elements.filter(e=>e.id!==12);p.elements.filter(e=>e.type==='way').forEach(e=>e.tags!.oneway='yes');assert.throws(()=>calculateOfflineRoute(p,[9.002,45],[9,45],'car',defaultProfile));p.elements.filter(e=>e.type==='way').forEach(e=>e.tags!['oneway:bicycle']='no');assert.equal(calculateOfflineRoute(p,[9.002,45],[9,45],'bike',defaultProfile).coordinates.length,3);});
test('car profile excludes cycleways; neither profile invents a route outside coverage or over distant endpoints',()=>{const p=pack();p.elements.find(e=>e.id===11)!.tags!.highway='cycleway';assert.equal(calculateOfflineRoute(p,[9,45],[9.002,45],'car',defaultProfile).coordinates.length,4);assert.equal(calculateOfflineRoute(p,[9,45],[9.002,45],'bike',defaultProfile).coordinates.length,3);assert.throws(()=>calculateOfflineRoute(p,[10,45],[9,45],'bike',defaultProfile));assert.throws(()=>calculateOfflineRoute(p,[9.01,45],[9,45],'bike',defaultProfile));});
test('conditional roads are excluded and corrupt downloaded networks rejected',()=>{const p=pack();p.elements.find(e=>e.id===11)!.tags!['access:conditional']='no @ (wet)';assert.equal(calculateOfflineRoute(p,[9,45],[9.002,45],'bike',defaultProfile).coordinates.length,4);assert.equal(validateRoadPack(p),p);assert.throws(()=>validateRoadPack({...p,bounds:[0,0,0,0]}));assert.equal(mappedLimit({maxspeed:'30 mph'}),48.28032);});

test('warm local routing preserves restrictions and geometry without reusing previous leg speeds or endpoints',async()=>{
 const {createOfflineRouter}=await import('../src/core/offlineRouting');
 const data=pack();
 data.elements.find(e=>e.id===11)!.tags!.highway='cycleway';
 const byBike=createOfflineRouter(data,'bike'),byCar=createOfflineRouter(data,'car');
 const bike=byBike([9,45],[9.002,45],defaultProfile);
 const car=byCar([9,45],[9.002,45],defaultProfile);
 assert.equal(bike.coordinates.length,3);
 assert.equal(car.coordinates.length,4);
 const slower=byBike([9.002,45],[9,45],{...defaultProfile,ridingLimit:7});
 assert.equal(slower.plannedCap,7);
 assert.deepEqual(slower.coordinates,[...bike.coordinates].reverse());
 assert.throws(()=>byBike([0,0],[9,45],defaultProfile));
 assert.throws(()=>byBike([9,45.009],[9,45],defaultProfile));
 assert.deepEqual(byBike([9,45],[9.002,45],defaultProfile).steps,bike.steps);
 assert.deepEqual(byCar([9,45],[9.002,45],defaultProfile).coordinates,car.coordinates);
});
