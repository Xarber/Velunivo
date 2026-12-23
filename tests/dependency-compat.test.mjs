// SPDX-License-Identifier: AGPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
test('Expo Router decodes ride links with repeated stops, escaped names and incomplete input', () => {
  const query = createRequire(require.resolve('expo-router/package.json'))('query-string');
  const stops = ['Città + park', 'Ångström', 'Via/123?'];
  assert.deepEqual(query.parse(query.stringify({ stops })).stops, stops);
  assert.equal(query.parse('to=Via%20Roma&from=50%').from, '50%');
  assert.equal(query.parse('ride=one+two').ride, 'one two');
});
test('native project configuration can read and write structured Apple property lists', () => {
  const plist = createRequire(require.resolve('xcode'))('simple-plist');
  const info = { UIBackgroundModes: ['location', 'bluetooth-central'], version: 1, locked: false, text: 'Ride & bike' };
  assert.deepEqual(plist.parse(plist.stringify(info)), info);
});

test('the installed SVG adapter still selects styles, nested shapes and attributes',()=>{
  const svg=createRequire(require.resolve('react-native-svg/package.json'));
  const cssSelect=svg('css-select').default;
  const source=readFileSync(svg.resolve('./src/css/css.tsx'),'utf8');
  const start=source.indexOf('function isTag('),end=source.indexOf('type FlatPseudoSelector =');
  assert.ok(start>=0&&end>start,'Review SVG AST adapter changes');
  const options=runInNewContext(ts.transpile(source.slice(start,end)+'\ncssSelectOpts;',
    {target:ts.ScriptTarget.ES2022}));
  const document={tag:'svg',props:{},parent:null,children:[]};
  const style={tag:'style',props:{},parent:document,children:['path{fill:red}']};
  const group={tag:'g',props:{},parent:document,children:[]};
  const shape={tag:'path',props:{id:'route',fill:'blue'},parent:group,children:[]};
  document.children.push(style,group);group.children.push(shape);
  assert.deepEqual(cssSelect('style',document,options),[style]);
  assert.deepEqual(cssSelect('g > path[fill="blue"]',document,options),[shape]);
  assert.deepEqual(cssSelect('#route',document,options),[shape]);
  assert.deepEqual(cssSelect('circle',document,options),[]);
});
test('npm package version labels correspond to the locked registry tarballs',()=>{
  const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
  for(const [name,entry] of Object.entries(lock.packages)){
    if(!entry.resolved?.startsWith('https://registry.npmjs.org/'))continue;
    assert.ok(entry.resolved.endsWith('-'+entry.version+'.tgz'),name);
    assert.ok(entry.integrity?.startsWith('sha'),name);
  }
});
