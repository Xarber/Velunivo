/** Some Safari/Core Location versions return milliseconds since 2001.
 * Correct only that exact epoch offset and only for a demonstrably fresh fix.
 * Never stamp old, invalid or arbitrary timestamps with the current time.
 */
export function browserLocationTimestamp(timestamp:number,now=Date.now()):number {
 const adjusted=timestamp+978307200000,age=now-adjusted;
 return Number.isFinite(timestamp)&&age>=-5000&&age<30000?adjusted:timestamp;
}

// Keep the genuine measurement time for both the live watch and route origin.
export function browserPosition(p:GeolocationPosition, now:number, maxAge:number) {
  const timestamp=browserLocationTimestamp(p.timestamp,now);
  const {latitude,longitude,accuracy,altitude,altitudeAccuracy,heading,speed}=p.coords;
  if(!Number.isFinite(timestamp) || now-timestamp>=maxAge || timestamp>now+1000 ||
      !Number.isFinite(accuracy) || accuracy<0 || accuracy>10000 ||
      !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude)>85 || Math.abs(longitude)>180) return;
  return {timestamp,coords:{latitude,longitude,accuracy,altitude,altitudeAccuracy,heading,speed}};
}
