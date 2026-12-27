// SPDX-License-Identifier: AGPL-3.0-only
import type {GeoJSONSource, Map as WebMap} from 'maplibre-gl';
import type {routeLayers,routeStroke} from '../core/routeLayers';
import type {Coord} from '../core/types';

type Paths = ReturnType<typeof routeLayers>;
type Stroke = ReturnType<typeof routeStroke>;

// Only manage sources we added. Serializing the entire base style, changing
// paint and reordering every overlay per fix stalls low-end browsers.
const managed = new WeakMap<WebMap, Map<string, Coord[]>>();
export function updateWebRoutes(map:WebMap, paths:Paths, stroke:Stroke) {
  const prior = managed.get(map);
  if (!prior && !paths.length) return;
  const next = new Map(paths.map(path=>[`ride-${path.id}`,path.coordinates]));
  prior?.forEach((_,id)=>{
    if (next.has(id)) return;
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getLayer(id+'-outline')) map.removeLayer(id+'-outline');
    if (map.getSource(id)) map.removeSource(id);
  });
  for (const path of paths) {
    const id = 'ride-'+path.id;
    const source = map.getSource<GeoJSONSource>(id);
    if (!source || path.coordinates !== prior?.get(id)) {
      const data:GeoJSON.Feature<GeoJSON.LineString> = {
        type:'Feature', properties:{}, geometry:{type:'LineString',coordinates:path.coordinates},
      };
      if (source) source.setData(data);
      else map.addSource(id,{type:'geojson',data});
    }
    function line(layer:string, color:string, width:number) {
      if (!map.getLayer(layer)) {
        map.addLayer({id:layer,type:'line',source:id,
          paint:{'line-color':color,'line-width':width},
          layout:{'line-cap':'round','line-join':'round'}});
        return;
      }
      if (map.getPaintProperty(layer,'line-color')!==color) map.setPaintProperty(layer,'line-color',color);
      if (map.getPaintProperty(layer,'line-width')!==width) map.setPaintProperty(layer,'line-width',width);
    }
    line(id+'-outline',path.outline,stroke.outline);
    line(id,path.color,stroke.line);
  }
  managed.set(map,next);
  if (!paths.length) return;
  // A candidate swap still has to place the selected line above alternatives.
  const order = map.getLayersOrder().filter(layer=>layer.startsWith('ride-'));
  const wanted = paths.flatMap(path=>['ride-'+path.id+'-outline','ride-'+path.id]);
  if (wanted.some((id,i)=>order[i]!==id)) wanted.forEach(id=>map.moveLayer(id));
}
