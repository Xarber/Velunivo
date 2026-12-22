// SPDX-License-Identifier: AGPL-3.0-only
import type {Fix} from '../../core/types';
import {usableMovementFix} from '../../core/movement';

// NOAA fractional-year approximation, UTC. The solar center is 0.833° below
// the geometric horizon at apparent sunset/sunrise, including refraction.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function afterSunset(fix:Fix, now:number) {
  if (!usableMovementFix(fix) || now-fix.timestamp>120000 || fix.timestamp>now+1000) return false;
  const [lon,lat] = fix.coordinate;
  const d = new Date(now), year = d.getUTCFullYear(), start=Date.UTC(year,0,1);
  const fraction = 2*Math.PI*(now-start-43200000)/(Date.UTC(year+1,0,1)-start);
  const cos=Math.cos, sin=Math.sin, rad=Math.PI/180;
  const equation=229.18*(.000075+.001868*cos(fraction)-.032077*sin(fraction)-
    .014615*cos(2*fraction)-.040849*sin(2*fraction));
  const declination=.006918-.399912*cos(fraction)+.070257*sin(fraction)-
    .006758*cos(2*fraction)+.000907*sin(2*fraction)-.002697*cos(3*fraction)+.00148*sin(3*fraction);
  const minutes = d.getUTCHours()*60+d.getUTCMinutes()+d.getUTCSeconds()/60;
  const hourAngle=((minutes+equation)/4+lon-180)*rad;
  return sin(rad*lat)*sin(declination)+cos(rad*lat)*cos(declination)*cos(hourAngle) < cos(90.833*rad);
}

/** Evaluate on real GPS fixes and late connections. A manual override stays
 * in effect for the rest of the night, including after a reconnect. */
export class SunsetTrigger {
  private triggered=false;
  private daylightSince?:number;
  private manualAt=0;
  manual(now:number) { this.triggered=true; this.manualAt=now; this.daylightSince=undefined; }
  due(fix:Fix, now:number) {
    if (!usableMovementFix(fix) || now-fix.timestamp>120000 || now<fix.timestamp-1000) return false;
    if (!afterSunset(fix,now)) {
      this.daylightSince??=now;
      // Do not chatter on the horizon, even with a manual request at dusk.
      if (now-this.daylightSince>=10*60000 && now-this.manualAt>=10*60000) this.triggered=false;
      return false;
    }
    this.daylightSince=undefined;
    if (this.triggered)return false;
    this.triggered=true;
    return true;
  }
}
