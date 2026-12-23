import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const marker='// VELUNIVO_NATIVE_ACTIVITY_V1';
function once(source,needle,replacement) {
 if(source.split(needle).length!==2)throw new Error('Expo Widgets source changed; review native activity patch.');
 return source.replace(needle,replacement);
}
function protectActivityNodes(widget){
 const needle='let nodes = getLiveActivityNodes(';
 if(widget.includes(needle)){
  if(widget.split(needle).length!==3)throw new Error('Review activity configuration render branches.');
  return widget.replaceAll(needle,'let nodes: [String: Any] = context.state.name.hasPrefix("Velunivo") ? ["__velunivo_native": true] : getLiveActivityNodes(');
 }
 if(widget.split('context.state.name.hasPrefix("Velunivo")').length!==3)throw new Error('Expo Widgets source changed: missing native activity configuration guard.');
 return widget;
}
export function patchSources(widget,utils,views) {
 widget=protectActivityNodes(widget);
 widget=once(widget,'    if let node = nodes[sectionName] as? [String: Any] {','    if nodes["__velunivo_native"] as? Bool == true {\n      VelunivoActivitySection(context: context, sectionName: sectionName)\n    } else if let node = nodes[sectionName] as? [String: Any] {');
 widget=once(widget,'    if #available(iOS 18.0, *) {','    if nodes["__velunivo_native"] as? Bool == true {\n      VelunivoActivityBanner(context: context)\n    } else if #available(iOS 18.0, *) {');
 utils=once(utils,'  let layout = WidgetsStorage.getString(forKey: "__expo_widgets_live_activity_\\(name)_layout") ?? ""',`${marker}\n  if name == "VelunivoNavigation" || name == "VelunivoNavigationTest" || name == "VelunivoSharedTrip" || name == "VelunivoRecording" || name == "VelunivoRidingPrompt" || name == "VelunivoVehicle" {\n    return ["__velunivo_native": true]\n  }\n  let layout = WidgetsStorage.getString(forKey: "__expo_widgets_live_activity_\\(name)_layout") ?? ""`);
 return {widget:widget+`\n${marker}\n`+views,utils};
}
export function patchActivityPriority(source) {
 return source.replace('content: .init(state: initialState, staleDate: staleDate),','content: .init(state: initialState, staleDate: staleDate, relevanceScore: name.hasPrefix("Velunivo") ? 100 : 0),')
  .replace('ActivityContent(state: newState, staleDate: staleDate)', 'ActivityContent(state: newState, staleDate: staleDate, relevanceScore: name.hasPrefix("Velunivo") ? 100 : 0)');
}
export function applyPatch(directory=root) {
 const folder=path.join(directory,'node_modules/expo-widgets');
 const version=JSON.parse(fs.readFileSync(path.join(folder,'package.json'),'utf8')).version;
 if(version!=='57.0.28')throw new Error(`Review native activity patch for Expo Widgets ${version}`);
 for(const file of ['LiveActivityFactory.swift','LiveActivity.swift']){
  const target=path.join(folder,'ios',file);
  if(!fs.existsSync(target))continue;
  let after=patchActivityPriority(fs.readFileSync(target,'utf8'));
  if(file==='LiveActivity.swift'){
   fs.copyFileSync(path.join(directory,'native/VelunivoReconnectDeadline.swift'),path.join(folder,'ios/VelunivoReconnectDeadline.swift'));
   if(!after.includes('VelunivoReconnectDeadline.update(')){
    const update='    await activity.update(ActivityContent(state: newState, staleDate: staleDate, relevanceScore: name.hasPrefix("Velunivo") ? 100 : 0))';
    const cancel='    if name == "VelunivoVehicle" { await VelunivoReconnectDeadline.cancel(id) }';
    after=once(after,update,cancel+'\n'+update+'\n    if name == "VelunivoVehicle" { await VelunivoReconnectDeadline.update(activity, props: props, until: staleDate) }');
    const end='    let content: ActivityContent<LiveActivityAttributes.ContentState>?';
    after=once(after,end,cancel+'\n'+end);
   }
  }
  fs.writeFileSync(target,after);
 }
 const modulePath=path.join(folder,'ios/WidgetsModule.swift');
 const handoff=path.join(directory,'native/VelunivoVehicleHandoff.swift');
 const original=fs.readFileSync(modulePath,'utf8');
 if(!original.includes('AsyncFunction("claimVelunivoVehicleAction")')){
  const name='    Name("ExpoWidgets")';
  const actions=`
    AsyncFunction("claimVelunivoVehicleAction") { () async -> [String: String]? in
      await VelunivoVehicleHandoff.shared.claim()
    }
    AsyncFunction("finishVelunivoVehicleAction") { (token: String) async in
      await VelunivoVehicleHandoff.shared.finish(token)
    }`;
  fs.writeFileSync(modulePath,once(original,name,name+actions));
 }
 fs.copyFileSync(handoff,path.join(folder,'ios/VelunivoVehicleHandoff.swift'));
 const widgetPath=path.join(folder,'ios/Widgets/WidgetLiveActivity.swift'),utilsPath=path.join(folder,'ios/Widgets/Utils.swift');
 const views=fs.readFileSync(path.join(directory,'native/VelunivoActivityViews.swift'),'utf8');
 let widget=fs.readFileSync(widgetPath,'utf8'),utils=fs.readFileSync(utilsPath,'utf8');
 if(widget.includes(marker)&&utils.includes(marker)) {
  // Refresh checked-in views on repeated installation without duplicating helpers.
  widget=protectActivityNodes(widget);
  widget=widget.replace("VelunivoActivitySection(props: context.state.props, sectionName: sectionName)","VelunivoActivitySection(context: context, sectionName: sectionName)");
  widget=widget.split(`\n${marker}\n`)[0]+`\n${marker}\n`+views;
  utils=utils.replace(/if name == "VelunivoNavigation"[^\n]*\{/, 'if name == "VelunivoNavigation" || name == "VelunivoNavigationTest" || name == "VelunivoSharedTrip" || name == "VelunivoRecording" || name == "VelunivoRidingPrompt" || name == "VelunivoVehicle" {');
  fs.writeFileSync(widgetPath,widget);fs.writeFileSync(utilsPath,utils);return;
 }
 const hashes=[['eb094a8dabfc256d5aaa3c85f31dc26f18264250992acd417da65aa811bd02f6',widget],['cca8d5a8d80fa9a21d863876f62c6c134fcb9d1155c04a00728479ff34776850',utils]];
 for(const [expected,source] of hashes)if(crypto.createHash('sha256').update(source).digest('hex')!==expected)throw new Error('Expo Widgets source hash changed; review native activity patch.');
 ({widget,utils}=patchSources(widget,utils,views));
 fs.writeFileSync(widgetPath,widget);fs.writeFileSync(utilsPath,utils);
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url))applyPatch();
