import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveLanguage,translate,setLanguageChoice,getLanguageChoice,getLanguage,systemLanguage,setDeviceLocaleReader,notifySystemLanguage} from '../src/i18n/core';
import {preferredVoice,matchingVoices} from '../src/core/speechVoices';
import {valhallaRequest} from '../src/core/valhalla';
import {routeRequest} from '../src/core/routing';
import {defaultProfile} from '../src/core/types';
import {settingsGroups} from '../src/core/settingsGroups';
import {readFileSync} from 'node:fs';
import {createItalian} from '../src/i18n/it';
const italian=createItalian();
test('system language resolves Italian variants and falls back to English',()=>{assert.equal(resolveLanguage('system','it-IT'),'it');assert.equal(resolveLanguage('system','it-CH'),'it');assert.equal(resolveLanguage('system','de-DE'),'de');assert.equal(resolveLanguage('en','it-IT'),'en');setLanguageChoice('it');assert.equal(getLanguageChoice(),'it');setLanguageChoice('system');});
test('Italian messages preserve unknown names and interpolate dashboard values',()=>{assert.equal(translate('Start ride','it'),'Avvia navigazione');assert.equal(translate('Via Casilina 512, Monte Compatri','it'),'Via Casilina 512, Monte Compatri');assert.equal(translate('Road route starts 54 m from the selected start.','it'),'Il percorso stradale inizia a 54 m dal punto di partenza scelto.');assert.equal(translate('3 watching','it'),'3 spettatori');assert.equal(translate('Start ride','en'),'Start ride');});
test('voice choice prioritizes installed premium voices and rejects a selected foreign voice',()=>{const voices=[{identifier:'en',language:'en-US',name:'English',quality:'Premium'},{identifier:'it-basic',language:'it-IT',name:'Italian',quality:'Default'},{identifier:'it-enhanced',language:'it-IT',name:'Italian enhanced',quality:'Enhanced'},{identifier:'it-premium',language:'it-IT',name:'Italian premium',quality:'Premium'}];assert.equal(preferredVoice(voices,'it-IT')?.identifier,'it-premium');assert.equal(preferredVoice(voices,'it-IT','en')?.identifier,'it-premium');assert.equal(preferredVoice(voices,'it-IT','it-basic')?.identifier,'it-basic');assert.equal(matchingVoices(voices,'fr-FR').length,0);});
test('both route providers request the selected instruction language',()=>{assert.equal(valhallaRequest([9,45],[9.01,45],'bike',defaultProfile,'it').directions_options.language,'it-IT');assert.equal(routeRequest([9,45],[9.01,45],'bike',defaultProfile,'it').locale,'it');assert.equal(valhallaRequest([9,45],[9.01,45],'car',defaultProfile).directions_options.language,'en-US');});
test('everyday settings precede connection and privacy settings',()=>{assert.deepEqual(settingsGroups.map(g=>g.id),['general','group-riding','navigation','route-preferences','scratch','maps','recording','bluetooth','storage','privacy']);assert.equal(settingsGroups[0].title,'General');});
test('map setup placeholders and connection privacy explanations are localized',()=>{for(const message of ['Paste your account key','Finish & save trip','Choose from photo library','Visibility only controls display. Collection separately controls telemetry stored in ride records. GPS recording continues either way. iOS may suspend Bluetooth work while backgrounded or after termination.']){assert.notEqual(translate(message,'it'),message);assert.equal(translate(message,'en'),message);}});
test('System language tolerates the React Native navigator shim without language',()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 try{Object.defineProperty(globalThis,'navigator',{configurable:true,value:{product:'ReactNative'}});setLanguageChoice('system');setDeviceLocaleReader(()=>undefined);assert.doesNotThrow(()=>getLanguage());assert.equal(typeof systemLanguage(),'string');assert.equal(resolveLanguage('system',undefined),'en');assert.equal(resolveLanguage('system',null),'en');setDeviceLocaleReader(()=>'it-IT');assert.equal(getLanguage(),'it');setLanguageChoice('en');assert.equal(getLanguage(),'en');setDeviceLocaleReader(()=>{throw new Error('native locale unavailable');});assert.doesNotThrow(()=>getLanguage());}finally{setDeviceLocaleReader(undefined);setLanguageChoice('system');if(original)Object.defineProperty(globalThis,'navigator',original);else Reflect.deleteProperty(globalThis,'navigator');}
});
test('System language has a final English fallback without navigator locale or Intl support',()=>{
 const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator'),originalIntl=Object.getOwnPropertyDescriptor(globalThis,'Intl');
 try{Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}});Object.defineProperty(globalThis,'Intl',{configurable:true,value:undefined});setLanguageChoice('system');assert.equal(systemLanguage(),'en');assert.equal(getLanguage(),'en');}finally{if(originalNavigator)Object.defineProperty(globalThis,'navigator',originalNavigator);else Reflect.deleteProperty(globalThis,'navigator');if(originalIntl)Object.defineProperty(globalThis,'Intl',originalIntl);}
});
test('Automatic leaves the voice unset unless enhanced or premium quality is explicit',()=>{const voices=[{identifier:'first',name:'A first voice',language:'it-IT',quality:'Default'},{identifier:'unknown',name:'Another voice',language:'it-IT',quality:'Unknown'}];assert.equal(preferredVoice(voices,'it-IT'),undefined);assert.equal(preferredVoice(voices,'it-IT','unknown')?.identifier,'unknown');assert.equal(preferredVoice(voices,'it-IT','missing'),undefined);assert.equal(preferredVoice([...voices,{identifier:'better',name:'Better voice',language:'it-IT',quality:'Enhanced'}],'it-IT')?.identifier,'better');});
test('all added dictionaries cover every Italian message and retain named placeholders',()=>{for(const lang of ['es','fr','de','pt']){const dictionary=JSON.parse(readFileSync(`src/i18n/${lang}.json`,'utf8'));for(const key of Object.keys(italian)){assert.equal(typeof dictionary[key],'string',`${lang}: ${key}`);assert.deepEqual((dictionary[key].match(/\{[^}]+\}/g)||[]).sort(),(key.match(/\{[^}]+\}/g)||[]).sort(),`${lang}: ${key}`);}}});

test('telemetry, volume and ride-recording terms keep their actual meaning in every language',()=>{
 const expected={it:['Corrente','Potenza elettrica','Basso','Registra un viaggio','Stimata'],es:['Corriente','Potencia eléctrica','Bajo','Registrar un viaje','Estimada'],fr:['Courant','Puissance électrique','Faible','Enregistrer un trajet','Estimée'],de:['Stromstärke','Elektrische Leistung','Leise','Fahrt aufzeichnen','Geschätzt'],pt:['Corrente','Potência elétrica','Baixo','Registrar viagem','Estimada']} as const;
 for(const language of Object.keys(expected) as (keyof typeof expected)[]){assert.deepEqual(['Current','Electrical power','Quiet','Record trip','Estimated'].map(k=>translate(k,language)),[...expected[language]]);const learned=translate('Learned from 5 rides',language);assert(learned.includes('5'));assert(!/manèges|qualification|récord|Reiten|Equitación|Equitação/i.test(learned));assert(translate('Enter latitude, longitude, for example 45.46, 9.19.',language).includes('45.46, 9.19'));}
});

test('a screen shares one device language read until a system change or foreground notification',()=>{
 const previous=getLanguageChoice();
 try {
  let language='it-IT', reads=0;
  setDeviceLocaleReader(()=>{reads++;return language;});
  setLanguageChoice('system');
  for(let i=0;i<200;i++)assert.equal(getLanguage(),'it');
  assert.equal(reads,1);
  language='pt-BR';
  notifySystemLanguage();
  assert.equal(getLanguage(),'pt');
  assert.equal(reads,2);
  setLanguageChoice('de');
  assert.equal(getLanguage(),'de');
  assert.equal(reads,2);
  setLanguageChoice('system');
  assert.equal(getLanguage(),'pt');
  assert.equal(reads,3);
 } finally {
  setDeviceLocaleReader(undefined);
  setLanguageChoice(previous);
 }
});

test('changing the selected dictionary preserves template order, whitespace and user-authored names',()=>{
 for(const lang of ['it','fr','pt','es','de','it'] as const){
  assert.notEqual(translate('Step {step} of {total}',lang),'Step {step} of {total}');
  assert.equal(translate('Step 1 of 4',lang),translate('Step {step} of {total}',lang).replace('{step}','1').replace('{total}','4'));
  for(const name of ['constructor','__proto__','toString','Velunivo 189'])assert.equal(translate(name,lang),name);
  assert.equal(translate('  Start ride  ',lang),'  '+translate('Start ride',lang)+'  ');
 }
});
