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
  let visible=false,state:number|null=null,dependencies:unknown[]|undefined;
  let screenY:number|undefined;
  let cleanup:(()=>void)|undefined;
  const react={
    useRef:(initial:unknown)=>({current:initial}),
    createElement:(type:unknown,props:unknown,...children:unknown[])=>({type,props,children}),
    useState:()=>[state,(next:number|null)=>{state=next;}],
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
    metrics:()=>visible?{screenY}:undefined,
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
    useAndroidNameViewport:(reset:()=>void,form:'map'|'places'|undefined)=>{onLayout?:()=>void;onScrollBeginDrag?:()=>void};
    formKeyboardInset:(y:number,h:number,keyboardY?:number)=>number;
    usePanelKeyboard:(enabled:boolean,height:number,top:number,bottom?:number,fit?:boolean)=>{height:number;bottom:number}|undefined;
    plannerReturnOffset(before:number|null,pointCount:number):number|null;
    pointScrollTarget(offset:number,top:number,height:number,y:number,h:number,revealResult?:boolean):number;
  };
  return {
    ...api,events,animations,
    fire(name:string,y?:number){
      screenY=y;
      if(name==='keyboardDidShow')visible=true;
      if(name==='keyboardDidHide')visible=false;
      events.get(name)?.({name,...(y!=null?{endCoordinates:{screenY:y}}:{})});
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
  assert.equal(mapName.props.automaticallyAdjustKeyboardInsets,false,'download panel already fits the keyboard frame');
  assert.equal(mapName.props.keyboardDismissMode,'interactive');
  assert.equal(mapName.props.keyboardShouldPersistTaps,'handled');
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

test('the docked iPad keyboard leaves the navigator in place and the planner field visible',()=>{
  const f=fixture('ios',true);
  assert.equal(f.default({children:'tabs'}).type,'view');
  assert.equal(f.phoneForm.automaticallyAdjustKeyboardInsets,true);
  assert.equal(f.MapNameForm({children:'name'}).type,'scroll');
  const panel=(height=761)=>f.usePanelKeyboard(true,height,24,12,true);
  assert.equal(panel(),undefined);
  f.fire('keyboardDidShow',409);
  assert.deepEqual({...panel()},{height:369,bottom:360});
  f.fire('keyboardDidChangeFrame',868);
  assert.deepEqual({...panel(1137)},{height:828,bottom:277});
  f.fire('keyboardDidHide');
  assert.equal(panel(),undefined);
  f.dispose();assert.equal(f.events.size,0);
});

test('Android keeps its navigator fixed and web retains the existing fallback',()=>{
  for(const [platform,pad] of [['web',false],['android',false]] as const){
    const f=fixture(platform,pad);
    const root=f.default({children:'tabs'});
    if(platform==='web'){
      assert.ok(typeof root.type==='function');
      const existing=root.type({children:'tabs'});
      assert.equal(existing.type,'avoid');
      assert.equal(existing.props.behavior,undefined);
    }else{
      assert.equal(root.type,'view');
      assert.equal(root.children[0],'tabs');
    }
    assert.deepEqual(Object.keys(f.phoneForm),[]);
    assert.equal(f.usePanelKeyboard(true,750,44),undefined);
    assert.equal(f.events.size,0);
  }
});

test('map and place editors discard a temporary Android pan on keyboard resize only',()=>{
  const f=fixture('android');
  const movements:string[]=[];
  const map=f.useAndroidNameViewport(()=>movements.push('map'),'map');
  const places=f.useAndroidNameViewport(()=>movements.push('places'),'places');
  const resize=()=>{map.onLayout!();places.onLayout!();};
  resize();
  f.fire('keyboardDidShow',140);resize();
  assert.deepEqual(movements,['map']);
  f.fire('keyboardDidHide');resize();resize();
  assert.deepEqual(movements,['map','map','places']);
  f.fire('keyboardDidShow',130);resize();
  places.onScrollBeginDrag!();map.onScrollBeginDrag!();
  f.fire('keyboardDidHide');resize();
  assert.deepEqual(movements,['map','map','places','map']);
  assert.equal(f.useAndroidNameViewport(()=>{},undefined).onLayout,undefined);
  assert.equal(fixture('ios').useAndroidNameViewport(()=>{},'map').onLayout,undefined);
});

test('Android scrollable forms use only the IME overlap left inside the safe area',()=>{
  const {formKeyboardInset:inset}=fixture('android');
  assert.equal(inset(24,315,150),195);
  assert.equal(inset(24,235,135),130);
  assert.equal(inset(24,126,150),0); // Already resized by the system.
  assert.equal(inset(59,55,50),7);   // Leave a tappable field.
  assert.equal(inset(24,315),0);
  assert.equal(inset(24,315,0),0);
  assert.equal(inset(24,0,10),0);
  assert.equal(inset(32.3,287.3,161.4),165);
});

test('the planner stays between the safe area and the keyboard after resizing, without lifting the tabs',()=>{
  const f=fixture();
  const panel=(height=790,top=62)=>f.usePanelKeyboard(true,height,top,12,true);
  assert.equal(panel(),undefined);
  assert.equal(f.events.size,5);
  f.fire('keyboardWillShow',537);
  assert.deepEqual({...panel()},{height:459,bottom:261});
  f.fire('keyboardDidShow',537);
  f.fire('keyboardDidChangeFrame',182);
  assert.deepEqual({...panel(353,0)},{height:166,bottom:179});
  f.fire('keyboardDidChangeFrame',486);
  assert.deepEqual({...panel()},{height:408,bottom:312});
  f.fire('keyboardDidHide');
  f.fire('keyboardDidChangeFrame',874);
  assert.equal(panel(),undefined);
  f.fire('keyboardDidShow',874);
  assert.deepEqual({...panel()},{height:708,bottom:12});
  f.fire('keyboardDidShow',0);
  assert.deepEqual({...panel()},{height:708,bottom:12});
  f.dispose();assert.equal(f.events.size,0);
});

test('expose a hidden focused stop without disturbing fields already on screen',()=>{
  const target=fixture().pointScrollTarget;
  assert.equal(target(0,100,150,152,45),0);
  assert.equal(target(61,100,150,85,40),40);
  assert.equal(target(10,100,150,85,40),0);
  assert.equal(target(30,100,150,250,44),134);
  assert.equal(target(30,100,54,170,44),96);
  assert.equal(target(15,100,0,180,44),15);
  assert.equal(target(20,100,150,80,0),20);
});

test('Android only fits the planner, subtracting the keyboard once whether the OS resized the root or overlaid the window',()=>{
  const f=fixture('android');
  const panel=(height=790,top=24)=>f.usePanelKeyboard(true,height,top,12,true);
  assert.equal(panel(),undefined);
  assert.deepEqual([...f.events.keys()],['keyboardDidShow','keyboardDidHide']);
  f.fire('keyboardDidShow',512);
  assert.deepEqual({...panel()},{height:472,bottom:286});
  assert.deepEqual({...panel(480)},{height:436,bottom:12});
  f.fire('keyboardDidShow',153);
  assert.deepEqual({...panel(322)},{height:113,bottom:177});
  assert.ok(f.pointScrollTarget(0,32,113,180,48)>0);
  assert.equal(f.usePanelKeyboard(true,322,24,12,false),undefined);
  assert.equal(f.events.size,0);
  assert.deepEqual(f.animations,[]);
  f.fire('keyboardDidHide');
  panel();
  assert.equal(panel(),undefined);
  f.dispose();assert.equal(f.events.size,0);
  const web=fixture('web');
  assert.equal(web.usePanelKeyboard(true,700,25,8,true),undefined);
  assert.equal(web.events.size,0);
});

test('short landscape panels make room below the destination for a search result',()=>{
  const {pointScrollTarget:target}=fixture('android');
  assert.equal(target(0,8,165,116,48,true),73);
  assert.equal(target(73,8,165,43,48,true),73);
  assert.equal(target(0,8,76,108,48,true),96);
  assert.equal(target(0,8,76,8,48,true),0);
});

test('Android keyboard dismissal drops automatic pan only for a direct route',()=>{
  const {plannerReturnOffset:restore}=fixture('android');
  assert.equal(restore(null,2),null);
  assert.equal(restore(76,2),0);
  assert.equal(restore(76,4),76);
  assert.equal(restore(-8,3),0);
  assert.equal(fixture('ios').plannerReturnOffset(76,2),76);
});
