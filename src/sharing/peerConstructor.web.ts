import {framedPeer} from './framedPeer';
// PeerJS probes WebRTC capability while its module is evaluated. The map
// and standalone planner do not need an RTCPeerConnection on every launch.
export async function loadPeerConstructor(){
  const {Peer}=await import('peerjs');
  return framedPeer(Peer);
}
