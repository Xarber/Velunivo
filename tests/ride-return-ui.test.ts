import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';import vm from 'node:vm';
test('hidden-tab ride chrome returns from every vehicle/settings page to the correct activity',()=>{
 const state={path:'/scooter/id/bluetooth',active:true,target:'/offline/record-trip'},returned:string[]=[];
 const insets={top:24,bottom:0,left:0,right:0};
 const mocks:Record<string,unknown>={react:{createElement:(type:unknown,props:unknown,...children:unknown[])=>({type,props,children})},'react-native':{View:'View',StyleSheet:{absoluteFill:{}},useWindowDimensions:()=>({width:390})},'react-native-safe-area-context':{useSafeAreaInsets:()=>insets},'expo-router':{Tabs:Object.assign('Tabs',{Screen:'Screen'}),router:{replace:(target:string)=>returned.push(target)},usePathname:()=>state.path},'expo-router/unstable-native-tabs':{NativeTabs:{}},'@expo/vector-icons/Ionicons':{default:'Icon'},'../../components/NativeSidebarActions':{default:'Sidebar'},'../../services/mapSidebar':{useMapSidebarAttached:()=>false},'../../services/mapActions':{useMapActions:()=>null},'../../components/MapTabAccessory':{default:'Accessory'},'../../services/rideLock':{useRideChrome:()=>state},'../../components/GlassSurface':{default:'Glass'},'../../components/NativeTabSafeOverlay':{usesLiquidGlassTabs:()=>false},'../../components/ui':{Button:'Button',usePalette:()=>({bg:'#fff'})},'../../i18n/core':{t:(value:string)=>value}};
 const context={exports:{},require:(name:string)=>{assert.ok(name in mocks,name);return mocks[name];}};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/app/(tabs)/_layout.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,context);
 const render=(context.exports as any).default;
 const buttons=(node:any):any[]=>!node?[]:[...(node.type==='Button'?[node]:[]),...(node.children||[]).flatMap((child:any)=>buttons(child))];
 for(const target of ['/','/offline/record-trip']){state.target=target;for(const path of ['/settings','/scooter','/scooter/id','/scooter/id/bluetooth','/scooter/id/controls']){state.path=path;const [button]=buttons(render());assert.equal(button.props.title,target==='/'?'Back to navigation':'Back to recording');button.props.onPress();assert.equal(returned.at(-1),target);}state.path=target;assert.equal(buttons(render()).length,0);}
 state.path='/settings';
 for(const [left,right,bottom] of [[48,0,0],[0,48,0],[59,59,21],[0,0,34]]){
   Object.assign(insets,{left,right,bottom});
   const footer=render().children.at(-1);
   assert.equal(footer.props.style.paddingLeft,left+12);
   assert.equal(footer.props.style.paddingRight,right+12);
   assert.equal(footer.props.style.paddingBottom,bottom+12);
 }
 state.active=false;state.path='/scooter/id';assert.equal(buttons(render()).length,0);
});
