// SPDX-License-Identifier: AGPL-3.0-only
/** Colour only the known default base layers. Routes, imagery, traffic,
 * scratch, transit, symbols and third-party styles retain their own definitions. */
export const defaultStyle='https://tiles.openfreemap.org/styles/liberty';
const areas:Record<string,string>={
  park:'#19483F',landuse_residential:'#243747',landcover_wood:'#153E39',
  landcover_grass:'#224C43',landcover_ice:'#465866',landuse_pitch:'#286054',
  landuse_track:'#4C4548',landuse_cemetery:'#294941',landuse_hospital:'#4B384A',
  landuse_school:'#4D4442',water:'#103F5F',landcover_sand:'#544A3D',
  aeroway_fill:'#344756',building:'#324958',
};

export function nightPaint({id,type}:{id:string;type:string}):Record<string,string>|undefined{
  if(type==='background'&&id==='background')return {'background-color':'#1C303E'};
  if(type==='fill'&&Object.hasOwn(areas,id)) {
    const paint:Record<string,string>={'fill-color':areas[id]};
    if(id==='park')paint['fill-outline-color']='#286157';
    if(id==='building')paint['fill-outline-color']='#243747';
    return paint;
  }
  if(type==='fill-extrusion'&&id==='building-3d')return {'fill-extrusion-color':'#364F62'};
  if(type==='line'){
    if(id==='park_outline')return {'line-color':'#306353'};
    if(id.startsWith('waterway_'))return {'line-color':'#17567C'};
    if(id.startsWith('aeroway_'))return {'line-color':'#526273'};
    if(id.startsWith('boundary_'))return {'line-color':'#897897'};
    if(!/^(road|bridge|tunnel)_/.test(id))return;
    if(id.includes('casing'))return {'line-color':'#162936'};
    if(id.includes('rail'))return {'line-color':id.endsWith('hatching')?'#688397':'#475864'};
    if(id.startsWith('tunnel_'))return {'line-color':'#405368'};
    if(id.includes('motorway'))return {'line-color':'#AF8052'};
    if(id.includes('trunk_primary'))return {'line-color':'#948069'};
    if(id.includes('secondary_tertiary'))return {'line-color':'#647E8F'};
    if(id.includes('pedestrian'))return {'line-color':'#667584'};
    return {'line-color':'#506979'};
  }
  if(type==='symbol'&&/^(label_|highway-name-|water|poi_|airport)/.test(id)){
    const color=id.startsWith('water')?'#9DCEEF':id.startsWith('poi_')?'#C9D7DD':'#E3EDF4';
    return {'text-color':color,'text-halo-color':'#112433'};
  }
}

/** Generic over the installed web and native style specifications. */
type StyleData={layers:readonly {id:string;type:string;paint?:unknown}[]};
export function nightStyle<T extends StyleData>(style:T):T{
  return {...style,layers:style.layers.map(layer=>{
    const tint=nightPaint(layer);
    return tint?{...layer,paint:{...layer.paint as object,...tint}}:layer;
  })};
}
