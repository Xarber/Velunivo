// SPDX-License-Identifier: AGPL-3.0-only
// Exercise the actual inline player without a WebView or a real microphone.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('native memory timeline retains playing tracks, corrects precise pauses and detaches old sources',()=>{
  const source=readFileSync('src/components/MemoryTrackPlayback.tsx','utf8');
  const script=source.match(/<script>([\s\S]+?)<\/script>/)[1];
  const window={},mounted=new Set();
  const document={
    body:{appendChild(node){mounted.add(node);}},
    createElement(tag){
      return {tag,readyState:0,paused:true,ended:false,currentTime:0,playbackRate:1,starts:0,
        async play(){this.paused=false;this.starts++;},
        pause(){this.paused=true;},removeAttribute(key){delete this[key];},
        load(){this.loaded=true;},remove(){mounted.delete(this);}};
    }
  };
  runInNewContext(script,{window,document},{timeout:200});
  const movie={id:'video1',mime:'video/mp4',startedAt:400,uri:'file:///test/video1'};
  const audio={id:'audio1',mime:'audio/aac',startedAt:600,uri:'file:///test/audio1'};
  const first={at:1400,tracks:[movie,audio],playing:true,rate:1};
  window.sync(first);
  const [a,b]=mounted;
  assert.equal(a.tag,'video');
  assert.equal(b.tag,'audio');
  for(const node of mounted){node.readyState=2;node.onloadedmetadata();}
  assert.deepEqual([a.currentTime,b.currentTime],[1,.8]);
  window.sync({...first,at:1460});
  assert.equal(mounted.size,2);
  assert.equal(a.currentTime,1);
  assert.equal(a.starts,1);
  window.sync({...first,playing:false,at:1460});
  assert.equal(a.currentTime,1.06);
  assert.ok(a.paused&&b.paused);
  window.sync({...first,tracks:[movie],rate:2,at:6000});
  assert.deepEqual([a.currentTime,a.starts,a.playbackRate],[5.6,2,2]);
  assert.ok(!mounted.has(b)&&b.paused&&b.loaded&&!b.src);
  window.sync({...first,tracks:[]});
  assert.ok(!mounted.size&&a.paused&&!a.src);
});
