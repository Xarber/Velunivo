// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const code=ts.transpileModule(readFileSync('src/components/KeyboardPage.tsx','utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
}).outputText;

// Drive the actual subscription and render paths with a synthetic keyboard.
// This checks ownership and geometry, not UIKit's visual placement.
function fixture(OS='ios',isPad=false,reduced=false){
  const events=new Map<string,(event:unknown)=>void>();
  const animations:string[]=[];
  let visible=false,state=false,dependencies:unknown[]|undefined;
  let cleanup:(()=>void)|undefined;
  const react={
    createElement:(type:unknown,props:unknown,...children:unknown[])=>({type,props,children}),
    useState:()=>[state,(next:boolean)=>{state=next;}],
    useEffect:(effect:()=>typeof cleanup,deps:unknown[])=>{
      if(!dependencies || deps.some((d,i)=>d!==dependencies?.[i])){
        cleanup?.(); dependencies=deps; cleanup=effect();
      }
    },
  };
  const keyboard={
    addListener:(name:string,handler:(event:unknown)=>void)=>{
      events.set(name,handler);
      return {remove:()=>events.delete(name)};
    },
    isVisible:()=>visible,
    scheduleLayoutAnimation:(event:{name:string})=>animations.push(event.name),
  };
  const modules:Record<string,unknown>={
    react,
    'react-native':{Keyboard:keyboard,Platform:{OS,isPad},KeyboardAvoidingView:'avoid',ScrollView:'scroll',View:'view'},
    '@expo/vector-icons/Ionicons':()=>null,'./LocalizedText':{},'./ui':{usePalette:()=>({bg:'navy'})},
    './WebMotion':{useReducedMotion:()=>reduced},'../i18n/core':{},
  };
  type Node={type:string|((p:{children:string})=>Node);props:Record<string,unknown>;children:unknown[]};
  const context={exports:{},require:(key:string)=>{assert.ok(key in modules,key);return modules[key];}};
  vm.runInNewContext(code,context);
  const api=context.exports as {
    default:(p:{children:string})=>Node;
    phoneForm:Record<string,unknown>;
    MapNameForm:(p:{children:string})=>Node;
    usePanelKeyboard:(enabled:boolean,height:number,top:number,bottom?:number)=>{height:number;bottom:number}|undefined;
  };
  return {
    ...api,events,animations,
    fire(name:string){
      if(name==='keyboardDidShow')visible=true;
      if(name==='keyboardDidHide')visible=false;
      events.get(name)?.({name});
    },
    dispose:()=>cleanup?.(),
  };
}

test('the iPhone navigation stack stays fixed and only form content gets keyboard insets',()=>{
  const screen=fixture();
  const root=screen.default({children:'tabs'});
  assert.equal(root.type,'view');
  assert.equal(root.children[0],'tabs');
  assert.deepEqual({...root.props.style as object},{flex:1,backgroundColor:'navy'});
  assert.deepEqual({...screen.phoneForm},{
    automaticallyAdjustKeyboardInsets:true,keyboardShouldPersistTaps:'handled',keyboardDismissMode:'interactive',
  });
  const mapName=screen.MapNameForm({children:'name'});
  assert.equal(mapName.type,'scroll');
  assert.equal(mapName.props.automaticallyAdjustKeyboardInsets,true);
  assert.equal(screen.events.size,0);
});

test('editing expands up to the safe top, adapts to rotation and restores after an interactive dismissal',()=>{
  const f=fixture();
  assert.equal(f.usePanelKeyboard(true,758,59),undefined);
  assert.equal(f.events.size,4);
  f.fire('keyboardWillShow');
  assert.deepEqual({...f.usePanelKeyboard(true,758,59)},{height:679,bottom:12});
  f.fire('keyboardDidShow');
  assert.deepEqual({...f.usePanelKeyboard(true,347,0)},{height:327,bottom:12});
  assert.deepEqual({...f.usePanelKeyboard(true,393,0,50)},{height:335,bottom:50});
  assert.equal(f.usePanelKeyboard(true,0,59)?.height,0);
  f.fire('keyboardWillHide');
  assert.equal(f.usePanelKeyboard(true,347,0),undefined);
  f.fire('keyboardDidShow'); // canceled drag
  assert.equal(f.usePanelKeyboard(true,347,0)?.height,327);
  f.fire('keyboardDidHide');
  assert.equal(f.usePanelKeyboard(true,347,0),undefined);
  assert.deepEqual(f.animations,['keyboardWillShow','keyboardWillHide']);
  f.dispose();
  assert.equal(f.events.size,0);
});

test('hidden forms unsubscribe, recover an already open keyboard and respect Reduce Motion',()=>{
  const f=fixture('ios',false,true);
  f.usePanelKeyboard(false,720,47);
  f.fire('keyboardDidShow');
  assert.equal(f.events.size,0);
  f.usePanelKeyboard(true,720,47);
  assert.equal(f.usePanelKeyboard(true,720,47)?.height,653);
  f.fire('keyboardWillHide');
  assert.equal(f.animations.length,0);
  assert.equal(f.usePanelKeyboard(false,720,47),undefined);
  assert.equal(f.events.size,0);
});

test('iPad, web and Android keep their previous keyboard layouts',()=>{
  for(const [platform,pad] of [['ios',true],['web',false],['android',false]] as const){
    const f=fixture(platform,pad);
    const root=f.default({children:'tabs'});
    assert.ok(typeof root.type==='function');
    const existing=root.type({children:'tabs'});
    assert.equal(existing.type,'avoid');
    assert.equal(existing.props.behavior,pad?'padding':undefined);
    assert.deepEqual(Object.keys(f.phoneForm),[]);
    assert.equal(f.usePanelKeyboard(true,750,44),undefined);
    assert.equal(f.events.size,0);
  }
});
