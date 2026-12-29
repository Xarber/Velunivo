// SPDX-License-Identifier: AGPL-3.0-only
// Only loaded with the existing MapSurface web chunk. A single tiny,
// non-interactive renderer supplies basemaps for the visible cards.
import * as maplibre from 'maplibre-gl';
import {loadWebBase,setWebAppearance} from './webMapPalette';
import {setWebImagery} from './webImagery';
import type {Coord} from '../core/types';

type TileRequest = {
  width: number;
  height: number;
  center: Coord;
  zoom: number;
  satellite: boolean;
  dark: boolean;
  canvas: HTMLCanvasElement;
  credits: HTMLDivElement;
  resolved: (available: boolean) => void;
};

const waiting = new Set<TileRequest>();
let active: TileRequest | undefined;
let renderer: maplibre.Map | undefined;
let loaded = false;
let disposal: ReturnType<typeof setTimeout> | undefined;
let deadline: ReturnType<typeof setTimeout> | undefined;
let scheduled = 0;
let stopIdle: (() => void) | undefined;

function dispose() {
  const instance = renderer;
  renderer = undefined;
  loaded = false;
  if (instance) {
    const host = instance.getContainer();
    instance.remove();
    host.remove();
  }
}

function schedule() {
  if (active || scheduled) return;
  if (!waiting.size) {
    clearTimeout(disposal);
    // Keep the style and tile cache across a short scroll or back transition.
    // There is no persistent cache of a person's preview locations or images.
    disposal = setTimeout(dispose, 1800);
    return;
  }
  clearTimeout(disposal);
  scheduled = requestAnimationFrame(() => { scheduled = 0; next(); });
}

function finish(job: TileRequest, success: boolean) {
  if (active !== job) return;
  active = undefined;
  stopIdle?.();
  clearTimeout(deadline);
  job.resolved(success);
  schedule();
}

function paint(job: TileRequest, map: maplibre.Map) {
  if (renderer !== map || active !== job) return;
  const destination = job.canvas;
  const gl = map.getCanvas();
  // Retain MapLibre's sanitized source credits, including custom styles and
  // satellite providers. The visible copies are ordinary links outside the
  // card's button. Never feed source HTML into React.
  const source = map.getContainer().querySelector('.maplibregl-ctrl-attrib-inner');
  if (!source?.textContent?.trim() || !gl.width || !gl.height) return finish(job, false);
  destination.width = gl.width;
  destination.height = gl.height;
  const output = destination.getContext('2d');
  if (!output) return finish(job, false);
  output.drawImage(gl,0,0);
  job.credits.replaceChildren(...Array.from(source.childNodes, node => node.cloneNode(true)));
  for (const link of job.credits.querySelectorAll('a')) {
    if (!/^https?:$/.test(link.protocol)) link.removeAttribute('href');
    else { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  }
  finish(job, true);
}

function adjust(job: TileRequest, map: maplibre.Map) {
  if (renderer !== map || active !== job) return;
  const host = map.getContainer();
  host.style.width = job.width + 'px';
  host.style.height = job.height + 'px';
  map.resize();
  map.jumpTo({center:job.center, zoom:job.zoom});
  setWebAppearance(map,job.dark);
  setWebImagery(map,job.satellite,false);
  const complete = () => {
    try { paint(job,map); }
    catch { finish(job,false); }
  };
  map.on('idle',complete);
  stopIdle = () => {
    map.off('idle',complete);
    stopIdle = undefined;
  };
  map.triggerRepaint();
}

function next() {
  if (active) return;
  const job = waiting.values().next().value;
  if (!job) return schedule();
  waiting.delete(job);
  active = job;
  // A nonresponsive provider must not hold up the whole list. Release the
  // renderer and keep real path geometry visible while offline.
  deadline = setTimeout(() => {
    if (active !== job) return;
    if (!loaded) {
      dispose();
      const rest = [...waiting];
      waiting.clear();
      rest.forEach(item => item.resolved(false));
    }
    finish(job,false);
  },5500);
  try {
    if (renderer) {
      if (loaded) adjust(job,renderer);
      return;
    }
    const host = document.createElement('div');
    host.setAttribute('aria-hidden','true');
    host.inert = true;
    Object.assign(host.style,{
      position:'fixed',left:'-10000px',top:0,width:job.width+'px',height:job.height+'px',
      contain:'strict',pointerEvents:'none',
    });
    document.body.appendChild(host);
    try {
      maplibre.setWorkerUrl('/maplibre-gl-worker.mjs');
      const map = new maplibre.Map({
        container:host,center:job.center,zoom:job.zoom,
        pixelRatio:Math.min(2,window.devicePixelRatio || 1),interactive:false,
        canvasContextAttributes:{preserveDrawingBuffer:true,powerPreference:'low-power'},
        fadeDuration:0,trackResize:false,maxTileCacheSize:32,attributionControl:{compact:true},
      });
      renderer = map;
      loadWebBase(map,job.dark);
      map.once('load', () => {
        if (renderer !== map) return;
        loaded = true;
        const item = active;
        if (item) {
          try { adjust(item,map); }
          catch { finish(item,false); }
        }
      });
    } catch (error) {
      host.remove();
      throw error;
    }
  } catch {
    dispose();
    finish(job,false);
  }
}

export function requestThumbnail(job: TileRequest) {
  waiting.add(job);
  schedule();
  return () => {
    waiting.delete(job);
    if (active === job) {
      active = undefined;
      stopIdle?.();
      clearTimeout(deadline);
    }
    schedule();
  };
}
