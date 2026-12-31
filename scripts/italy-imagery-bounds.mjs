// SPDX-License-Identifier: AGPL-3.0-only
// Developer command only. Convert the public AGEA orthoimage footprints
// (2022–2024, CC BY 4.0) into approximate coverage bands, never image tiles.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const coverage={};
for(const year of [2022,2023,2024]){
  const source='https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_'+year+
    '/ImageServer/queryBoundary?outSR=4326&maxAllowableOffset=0.07&f=json';
  const data=process.argv[2]
    ? JSON.parse(await readFile(join(process.argv[2],'area-'+year+'.json'),'utf8'))
    : await fetch(source,{signal:AbortSignal.timeout(20000)}).then(response=>{
      assert(response.ok);
      return response.json();
    });
  const bands=new Map();
  for(const ring of data.shape.rings){
    const spans=new Map();
    // Include every band crossed by an edge, rounding out to 1/8 degree.
    // Transparent pixels and gaps are handled by the global image underneath.
    for(let i=1;i<ring.length;i++){
      const [x,y]=ring[i], [u,v]=ring[i-1];
      assert(x>5 && x<20 && y>34 && y<49);
      for(let row=Math.floor(Math.min(y,v)*8);row<=Math.floor(Math.max(y,v)*8);row++){
        const [left,right]=spans.get(row)??[Infinity,-Infinity];
        spans.set(row,[Math.min(left,x,u),Math.max(right,x,u)]);
      }
    }
    for(const [row,[left,right]] of spans){
      if(!bands.has(row))bands.set(row,[]);
      bands.get(row).push([Math.floor(left*8)/8,Math.ceil(right*8)/8]);
    }
  }
  const rectangles=[];
  for(const [row,spans] of [...bands].sort(([a],[b])=>a-b)){
    const merged=[];
    for(const [left,right] of spans.sort(([a],[b])=>a-b)){
      const last=merged.at(-1);
      if(last && last[1]>=left)last[1]=Math.max(last[1],right);
      else merged.push([left,right]);
    }
    for(const [left,right] of merged){
      const below=rectangles.find(([w,,e,n])=>w===left && e===right && n===row/8);
      if(below)below[3]=(row+1)/8;
      else rectangles.push([left,row/8,right,(row+1)/8]);
    }
  }
  assert(rectangles.length>10 && rectangles.length<300);
  coverage[year]=rectangles;
}
await writeFile('src/services/italyImageryBounds.json',JSON.stringify(coverage)+'\n');
