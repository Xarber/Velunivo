// SPDX-License-Identifier: AGPL-3.0-only
// Research decoder for SHFW 3.12.4 observations. It never writes to the scooter.
// A decoded value is a candidate until its behavior is independently verified.

type BytePart = 'lo' | 'hi';
type Field = readonly [name:string, word:number, part:BytePart, multiplier?:number, offset?:number];
type Flag = readonly [name:string, word:number, bit:number, inverted?:boolean];
const fields:readonly Field[] = [
 ['sportsSpeed',16,'lo'],['sportsSmoothingMA',16,'hi',100],['driveSpeed',17,'lo'],['driveSmoothingMA',17,'hi',100],['ecoSpeed',18,'lo'],['ecoSmoothingMA',18,'hi',100],
 ['motorStartSpeed',19,'lo'],['brakeBoost',19,'hi'],['brakeFlashDriving',20,'lo',-1,125],['brakeFlashBraking',20,'hi',-1,125],
 ['dashIdle',22,'lo'],['dashSpeed',22,'hi'],['dashAlternating',23,'lo'],['dashBatteryBar',23,'hi'],['cruiseMode',24,'lo'],['cruiseEngageBeep',24,'hi'],['cruiseDelay',25,'lo'],['cruiseDisengageBeep',25,'hi'],['profileEntryMode',26,'lo'],['profileEntryBeep',26,'hi'],
 ['brakeMinimumSpeed',27,'lo'],['brakeOvershootCurrent',27,'hi'],['cruiseChangeTime',28,'lo'],['autobraking',28,'hi'],['fwStartSpeed',29,'lo'],['fwStartCurrent',29,'hi'],['fwVariableCurrentMA',30,'lo',10],['brakeLightSmoothing',30,'hi'],
 ['fwMaxFieldCurrent',31,'lo'],['fwMaxTorqueCurrent',31,'hi'],['fwTorqueCompensation',32,'lo'],['sportsBoost',32,'hi'],
 ['brakeLightDriving',34,'lo'],['brakeLightBraking',34,'hi'],['brakeLightDrivingHeadlight',35,'lo'],['brakeLightBrakingHeadlight',35,'hi'],['batteryContinuousCurrent',36,'lo'],['fwAutoRiseLimit',36,'hi'],
 ['buttonSingle',37,'lo'],['buttonDouble',37,'hi'],['buttonTriple',38,'lo'],['buttonQuadruple',38,'hi'],['ecoBoost',39,'lo'],['driveBoost',39,'hi'],
];
const flags:readonly Flag[] = [
 ['swapButtons',21,0],['noPowerBeep',21,1],['alwaysOnHeadlight',21,2],['ecoSpeedBased',21,5],['driveSpeedBased',21,6],['sportsSpeedBased',21,7],['cruiseSpeedBased',21,8],['cruiseVariableSpeed',21,9],['cruiseThrottlePosition',21,10],['fwSports',21,11],['fwDrive',21,12],['fwEco',21,13],
 ['negativeStart',33,0],['pwmSports',33,1],['pwmDrive',33,2],['pwmEco',33,3],['automaticFw',33,4],['dpcSmoothing',33,5,true],['disableEco',33,6],['disableDrive',33,7],['disableSports',33,8],
];
export type ObservedProfile = {
 provenance:'candidate-shfw-3.12.4';
 values:Record<string,number>;
 flags:Record<string,boolean>;
 curves:{eco:number[];drive:number[];sports:number[];brake:number[]};
};
export function decodeObservedProfile(words:readonly number[]):ObservedProfile {
 if(words.length!==59 || Array.from(words).some(w=>!Number.isInteger(w)||w<0||w>65535))throw new Error('Expected 59 unsigned profile words');
 const values:Record<string,number>={},booleans:Record<string,boolean>={};
 for(const [name,index,part,multiplier=1,offset=0] of fields){const raw=part==='lo'?words[index]&255:words[index]>>>8;values[name]=raw*multiplier+offset;}
 for(const [name,index,bit,inverted=false] of flags){const enabled=Boolean(words[index]&(1<<bit));booleans[name]=inverted?!enabled:enabled;}
 const curve=(start:number)=>words.slice(start,start+4).map(v=>v/100);
 return {provenance:'candidate-shfw-3.12.4',values,flags:booleans,curves:{eco:curve(0),drive:curve(4),sports:curve(8),brake:curve(12)}};
}

export type ObservedGlobal = {
 provenance:'candidate-shfw-3.12.4';
 values:Record<string,number>;
 flags:Record<string,boolean>;
 customProfiles:number[][];
};
export function decodeObservedGlobal(words:readonly number[]):ObservedGlobal {
 if(words.length!==77 || Array.from(words).some(w=>!Number.isInteger(w)||w<0||w>65535))throw new Error('Expected 77 unsigned global words');
 const value:Record<string,number>={};
 const names=['selectedProfile','bootProfile','brakeProfile','throttleProfile','brakeThrottleProfile','brakeButtonProfile','brakeDoubleButtonProfile','throttleBrakeProfile'];
 names.forEach((name,index)=>{value[name]=words[index];});
 const full:readonly (readonly [string,number,number?])[]=[['spoofBle',55],['spoofDrv',56],['spoofBms',57],['cruiseSpeed',58],['shfwMajor',60],['shfwMinor',61],['shfwPatch',62],['tailBrightness',68],['idleTimeout',69],['lockedTimeout',70],['wheelSize',71,0.1],['batteryEmulation',72],['batteryAdcVoltage',73,0.01],['batteryCapacity',74]];
 for(const [name,index,scale=1] of full)value[name]=words[index]*scale;
 const bytes:readonly Field[]=[['pwmFrequency',63,'lo'],['high',63,'hi'],['speedKd',64,'lo'],['speedLowerLimit',64,'hi',-1],['speedKp',65,'lo'],['speedKi',65,'hi'],['minBrakeHall',66,'lo'],['maxBrakeHall',66,'hi'],['minThrottleHall',67,'lo'],['maxThrottleHall',67,'hi'],['cellMinVoltage',75,'lo',0.01,2.7],['cellMaxVoltage',75,'hi',0.01,3.6]];
 for(const [name,index,part,multiplier=1,offset=0] of bytes){const raw=part==='lo'?words[index]&255:words[index]>>>8;value[name]=Math.round((raw*multiplier+offset)*100)/100;}
 const flagNames=['allErrorsOff','bmsTemperatureErrors','bmsGeneralErrors','motorTemperatureSensors','motorGeneralErrors','escTemperatureErrors','escGeneralErrors','throttleBrakeErrors'];
 const bool:Record<string,boolean>={};flagNames.forEach((name,bit)=>{bool[name]=Boolean(words[59]&(1<<bit));});
 for(const [name,bit] of [['empty',0],['noChargingMode',1],['motorOffZeroThrottle',4],['noBrakeLightOnRelease',6],['keySwitch',7],['newMaxMotors',8]] as const)bool[name]=Boolean(words[76]&(1<<bit));
 return {provenance:'candidate-shfw-3.12.4',values:value,flags:bool,customProfiles:[words.slice(8,12),words.slice(12,16),words.slice(16,20)]};
}
