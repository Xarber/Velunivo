// SPDX-License-Identifier: AGPL-3.0-only
// Both adapters describe the hour STARTING at "at", in UTC milliseconds.
// Temperatures in °C, precipitation in mm, wind and gusts in km/h.
import type {Fix} from './types';

export const HOUR = 3600000;
// Today and four more local calendar days. Include the UTC shoulder on
// each side for time zones, clock changes and interval-ending quantities.
export const WEATHER_DAYS = 5;
const MAX_SLOTS = (WEATHER_DAYS + 2) * 24;
export type WeatherProvider = 'openMeteo' | 'metNorway';
export type Sky = 'clear' | 'partly' | 'cloudy' | 'rain' | 'fog' | 'snow' | 'ice' | 'thunder';
export interface ForecastHour {
  at: number;
  sky?: Sky;
  daytime?: boolean;
  air?: number;
  apparent?: number;
  wind?: number;
  gust?: number;
  rain?: number;
  chance?: number;
}
export interface Forecast {
  provider: WeatherProvider;
  received: number;
  hours: ForecastHour[];
}
export type WeatherArea = {lat: number; lon: number};

// Never send a route, an address, altitude or the raw GPS fix. Round to a
// ~5.6 km north/south grid. No fallback to the map's default camera center.
export function nearbyWeatherArea(fix: Fix | null, now: number): WeatherArea | undefined {
  if (!fix || !Number.isFinite(fix.timestamp) || fix.timestamp < now - 10 * 60000 ||
      fix.timestamp > now + 1000 || !(fix.accuracy >= 0 && fix.accuracy <= 2000)) return;
  const [lon,lat] = fix.coordinate;
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return;
  return {lat: Math.round(lat*20)/20, lon: Math.round(lon*20)/20};
}

export function forecastUrl(provider: WeatherProvider, area: WeatherArea) {
  const {lat,lon} = area;
  if (![lat,lon].every(Number.isFinite) || Math.abs(lat)>90 || Math.abs(lon)>180) throw new RangeError();
  const latitude = (Math.round(lat*20)/20).toFixed(2), longitude = (Math.round(lon*20)/20).toFixed(2);
  if (provider === 'metNorway') {
    return 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+latitude+'&lon='+longitude;
  }
  // UTC days span every device-local day, including DST and a late departure.
  return 'https://api.open-meteo.com/v1/forecast?latitude='+latitude+'&longitude='+longitude+
    '&timeformat=unixtime&timezone=GMT&past_days=1&forecast_days='+(WEATHER_DAYS+1)+
    '&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day';
}

function numberIn(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value) && value>=min && value<=max ? value : undefined;
}
function object(value: unknown): Record<string,unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : {};
}
function wmo(value: unknown): Sky | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value)) return;
  if (value === 0) return 'clear';
  if (value === 1 || value === 2) return 'partly';
  if (value === 3) return 'cloudy';
  if (value === 45 || value === 48) return 'fog';
  if ([56,57,66,67].includes(value)) return 'ice';
  if ([71,73,75,77,85,86].includes(value)) return 'snow';
  if ([51,53,55,61,63,65,80,81,82].includes(value)) return 'rain';
  if ([95,96,99].includes(value)) return 'thunder';
}
function metSymbol(code: string): Sky | undefined {
  if (code.includes('thunder')) return 'thunder';
  if (/snow|sleet/.test(code)) return 'snow';
  if (code.includes('rain')) return 'rain';
  if (code.startsWith('fog')) return 'fog';
  if (code.startsWith('cloudy')) return 'cloudy';
  if (/^(partlycloudy|fair)/.test(code)) return 'partly';
  if (code.startsWith('clearsky')) return 'clear';
}
function openHours(root: Record<string,unknown>): ForecastHour[] {
  const data = object(root.hourly), units = object(root.hourly_units);
  if (units.time!=='unixtime' || !Array.isArray(data.time)) return [];
  const times = data.time.slice(0,MAX_SLOTS);
  function get(name: string, index: number, unit: string, min: number, max: number){
    const column = data[name];
    if (units[name] === unit && Array.isArray(column)) return numberIn(column[index],min,max);
  }
  return times.flatMap((time:unknown,i): ForecastHour[] => {
    if (typeof time !== 'number' || !Number.isSafeInteger(time)) return [];
    // Totals, probabilities and peak gusts refer to the preceding hour in this API.
    const next = times[i+1] === time+3600 ? i+1 : -1;
    const day = get('is_day',i,'',0,1);
    return [{
      at: time*1000,
      air: get('temperature_2m',i,'°C',-100,70),
      apparent: get('apparent_temperature',i,'°C',-120,95),
      wind: get('wind_speed_10m',i,'km/h',0,500),
      gust: get('wind_gusts_10m',next,'km/h',0,600),
      rain: get('precipitation',next,'mm',0,1000),
      chance: get('precipitation_probability',next,'%',0,100),
      sky: wmo(get('weather_code',i,'wmo code',0,99)),
      daytime: day===0 ? false : day===1 ? true : undefined,
    }];
  });
}
function norwayHours(root: Record<string,unknown>): ForecastHour[] {
  const props = object(root.properties), meta = object(props.meta), units = object(meta.units);
  if (!Array.isArray(props.timeseries)) return [];
  return props.timeseries.slice(0,MAX_SLOTS).flatMap((raw:unknown): ForecastHour[] => {
    const row = object(raw), data = object(row.data);
    const instant = object(object(data.instant).details), next = object(data.next_1_hours);
    const symbol = object(next.summary).symbol_code, code = typeof symbol==='string' ? symbol : '';
    if (typeof row.time!=='string' || !row.time.endsWith('Z')) return [];
    const wind = units.wind_speed==='m/s' ? numberIn(instant.wind_speed,0,140) : undefined;
    const gust = units.wind_speed_of_gust==='m/s' ? numberIn(instant.wind_speed_of_gust,0,165) : undefined;
    return [{
      at: Date.parse(row.time),
      air: units.air_temperature==='celsius' ? numberIn(instant.air_temperature,-100,70) : undefined,
      wind: wind===undefined ? undefined : wind*3.6,
      gust: gust===undefined ? undefined : gust*3.6,
      rain: units.precipitation_amount==='mm' ? numberIn(object(next.details).precipitation_amount,0,1000) : undefined,
      sky: metSymbol(code),
      daytime: code.endsWith('_day') ? true : /_(night|polartwilight)$/.test(code) ? false : undefined,
    }];
  });
}

export function parseWeather(provider: WeatherProvider, raw: unknown, now: number): Forecast | undefined {
  const source = provider==='openMeteo' ? openHours(object(raw)) : norwayHours(object(raw));
  const seen = new Set<number>();
  const hours = source.filter(h => {
    if (!Number.isSafeInteger(h.at) || h.at % HOUR || seen.has(h.at) ||
        h.at < now-26*HOUR || h.at > now+(WEATHER_DAYS*24+2)*HOUR) return false;
    if (h.air===undefined && h.wind===undefined && h.rain===undefined && !h.sky && h.chance===undefined && h.gust===undefined) return false;
    seen.add(h.at);
    return true;
  }).sort((a,b)=>a.at-b.at);
  if (!hours.some(h=>h.at+HOUR>now && h.at<now+3*HOUR)) return;
  return {provider,received:now,hours};
}
