// SPDX-License-Identifier: AGPL-3.0-only
// Independently observed Pro 2 SHFW 3.12.4 mappings only; not a complete register map.
// Every candidate remains explicitly distinct from fields verified by controlled readback.

export const PRO2_SHFW_3124_LAYOUT = Object.freeze({
  firmwareVersion:'3.12.4',
  wordCount:256,
  profiles:Object.freeze({
    baseAddresses:Object.freeze([1,60,119] as const),
    wordCount:59,
    alwaysOnHeadlight:Object.freeze({relativeWord:21,mask:0x0004,status:'verified-read-write-restore' as const}),
  }),
  global:Object.freeze({
    activeProfile:Object.freeze({address:178,status:'verified-read-write-restore' as const}),
    normalShutdownMinutes:Object.freeze({address:247,min:0,max:30,step:1,status:'verified-read-write-restore' as const}),
    lockedShutdownMinutes:Object.freeze({address:248,min:0,max:300,step:10,offValue:0,status:'verified-read-write-restore' as const}),
    wheelSizeInches:Object.freeze({address:249,rawPerInch:10,min:5,max:20,step:0.1,status:'verified-write-restore-candidate-read' as const}),
    tailLightPercent:Object.freeze({address:246,status:'candidate-read' as const}),
    throttleEndpoints:Object.freeze({address:245,status:'candidate-read-owner-protected' as const}),
    brakeEndpoints:Object.freeze({address:244,status:'candidate-read-owner-protected' as const}),
    controlGains:Object.freeze({addresses:Object.freeze([242,243] as const),status:'candidate-read' as const}),
  }),
  profileCandidates:Object.freeze({
    sports:Object.freeze({speedLimit:{relativeWord:16,representation:'low-byte',status:'candidate-read' as const},
      smoothness:{relativeWord:16,representation:'high-byte',rawMultiplier:100,status:'candidate-read' as const},
      maxPower:{relativeWord:11,representation:'word',rawMultiplier:100,status:'candidate-read' as const},
      accelerationBoost:{relativeWord:32,representation:'high-byte',status:'candidate-read' as const}}),
    drive:Object.freeze({speedLimit:{relativeWord:17,representation:'low-byte',status:'candidate-read' as const},
      smoothness:{relativeWord:17,representation:'high-byte',rawMultiplier:100,status:'candidate-read' as const},
      maxPower:{relativeWord:7,representation:'word',rawMultiplier:100,status:'candidate-read' as const}}),
    eco:Object.freeze({speedLimit:{relativeWord:18,representation:'low-byte',status:'candidate-read' as const},
      smoothness:{relativeWord:18,representation:'high-byte',rawMultiplier:100,status:'candidate-read' as const},
      maxPower:{relativeWord:3,representation:'word',rawMultiplier:100,status:'candidate-read' as const}}),
    entryBeep:Object.freeze({relativeWord:26,representation:'high-byte',labels:Object.freeze({1:'Simple',2:'Long',3:'Double'}),status:'candidate-read' as const}),
    display:Object.freeze({
      mainAndIdle:Object.freeze({relativeWord:22,mainRepresentation:'high-byte',idleRepresentation:'low-byte',status:'candidate-read' as const}),
      alternating:Object.freeze({relativeWord:23,representation:'low-byte',status:'candidate-read' as const}),
      knownLabels:Object.freeze({0:'Off',5:'Battery level',8:'Speed (km/h)'}),
    }),
    braking:Object.freeze({
      minimumSpeed:Object.freeze({relativeWord:27,representation:'low-byte',status:'candidate-read' as const}),
      overshootCurrent:Object.freeze({relativeWord:27,representation:'high-byte',status:'candidate-read' as const}),
    }),
    currentLimits:Object.freeze({
      torqueIq:Object.freeze({relativeWord:31,representation:'high-byte',status:'candidate-read' as const}),
      fieldId:Object.freeze({relativeWord:31,representation:'low-byte',status:'candidate-read' as const}),
    }),
  }),
});

export type Pro2Shfw3124Layout=typeof PRO2_SHFW_3124_LAYOUT;
