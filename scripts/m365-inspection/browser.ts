// SPDX-License-Identifier: AGPL-3.0-only
import {WebBLETransport} from '../../src/bluetooth/webTransport';
import {authenticateMi, MI, MiUART} from '../../src/bluetooth/plugins/miAuth';
import {NUS} from '../../src/bluetooth/plugins/m365Packets';
import {VehicleApprovalRequiredError} from '../../src/bluetooth/approvalRetry';
import type {BLELink} from '../../src/bluetooth/types';
import {inspectMiSession, inspectionReads, InspectionResult, exchangeRawSHFW, parseRawSHFWBody, trialRidingModeWrite, restoreRidingMode, CandidateRidingMode} from './protocol';
import {pairingStorageKey, parseSavedPairings, savedPairingsJSON} from './pairings';
import {retainVehicleNotifications} from './persistentNotifications';

const transport = new WebBLETransport();
const credentials = parseSavedPairings(localStorage.getItem(pairingStorageKey()));
function savePairings() {
  try { localStorage.setItem(pairingStorageKey(), savedPairingsJSON(credentials)); }
  catch { message('Authenticated. Pairing could not be saved in this browser profile; it remains available until this tab closes.'); }
}
const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
const connect = button('connect'), read = button('read'), disconnect = button('disconnect'), download = button('download');
const sendRaw = button('sendRaw'), rawBody = document.getElementById('rawBody') as HTMLInputElement;
const testMode = button('testModeWrite'), modeTarget = document.getElementById('modeTarget') as HTMLSelectElement;
const restoreSports = button('restoreSports');
const rawConsent = document.getElementById('rawConsent') as HTMLInputElement;
const status = document.getElementById('status')!;
const output = document.getElementById('output')!;
const consent = document.getElementById('registration') as HTMLInputElement;
let link: BLELink | undefined, uart: MiUART | undefined, abort: AbortController | undefined;
let result: InspectionResult | undefined;
let generation = 0;
const message = (text: string) => {status.textContent = text;};
const failure = (error: unknown) => message(error instanceof VehicleApprovalRequiredError
  ? 'Physical approval needed. Toggle the headlight once while disconnected, then immediately use Connect scooter and select it again. This probe does not reconnect automatically.'
  : error instanceof Error ? error.message : 'Inspection failed');
async function close() {
  generation++;
  abort?.abort(); uart = undefined;
  const old = link; link = undefined;
  read.disabled = true; disconnect.disabled = true; sendRaw.disabled = true; testMode.disabled = true; restoreSports.disabled = true;
  await old?.disconnect(); connect.disabled = false;
}
function beginConnection(useChooser: boolean) {
  if (!consent.checked) {message('Review and acknowledge the pairing notice first.'); return;}
  if (connect.disabled) return;
  const attempt = ++generation;
  // Reuse an existing Web Bluetooth permission whenever its paired token ID is
  // available. Do not open a new picker (and risk changing pairing) in this path.
  const savedIds=[...credentials.keys()];
  const filters = [0x20, 0x22, 0x25, 0x28, 0x29, 0x2b].flatMap(model => [
    {companyIdentifier: 0x424e, dataPrefix: [model]}, {companyIdentifier: 0x434e, dataPrefix: [0, model]},
  ]);
  const chosen=useChooser ? transport.chooseDevice([NUS, MI], filters) : savedIds.length===1
    ? Promise.resolve({id:savedIds[0],name:null,rssi:null,services:[NUS,MI],connectable:true,discoverySource:'web-gatt' as const})
    : Promise.reject(new Error('Saved pairing is ambiguous; no new device picker was opened.'));
  connect.disabled = true; download.disabled = true; result = undefined; output.textContent = '';
  void (async () => {
    try {
      const device = await chosen;
      const controller = new AbortController(); abort = controller; disconnect.disabled = false;
      message('Connecting to selected scooter…');
      const connected = await transport.connect(device);
      if (controller.signal.aborted || attempt !== generation) {await connected.disconnect(); return;}
      const retained = retainVehicleNotifications(connected);
      link = retained;
      link.onDisconnect(() => {if (link !== retained) return; controller.abort(); uart = undefined; link = undefined; read.disabled = true; sendRaw.disabled = true; testMode.disabled = true; restoreSports.disabled = true; connect.disabled = false; disconnect.disabled = true; message('Disconnected.');});
      const saved = credentials.get(device.id) ?? {};
      credentials.set(device.id, saved);
      const authenticated = await authenticateMi(link, {credentials: saved, signal: controller.signal, emit() {}, phase: message,
        random: length => crypto.getRandomValues(new Uint8Array(length))});
      if (attempt !== generation || controller.signal.aborted) return;
      savePairings();
      uart = authenticated;
      read.disabled = false; sendRaw.disabled = !rawConsent.checked; testMode.disabled = !rawConsent.checked; restoreSports.disabled = !rawConsent.checked;
      message('Authenticated. Pairing token saved in this browser profile. Ready for independent reads and experimental one-shot SHFW requests.');
    } catch (error) {if (attempt !== generation) return; await close(); failure(error);}
  })();
}
connect.onclick = () => beginConnection(false);
button('chooseDevice').onclick = () => beginConnection(true);
read.onclick = () => {
  if (!link || !uart || !abort) return;
  const currentLink = link, currentUART = uart, signal = abort.signal;
  const attempt = generation;
  read.disabled = true; sendRaw.disabled = true; testMode.disabled = true; restoreSports.disabled = true; download.disabled = true;
  if (result) output.textContent = 'Previous snapshot, awaiting a new response.\n' + JSON.stringify(result, null, 2);
  message('Reading telemetry, profiles, global settings and battery diagnostics…');
  void inspectMiSession(currentLink, currentUART, signal).then(snapshot => {
    if (attempt !== generation || signal.aborted) return;
    result = snapshot; output.textContent = JSON.stringify(snapshot, null, 2);
    download.disabled = false;
    message(`Read complete: ${Object.keys(snapshot.blocks).length}/${Object.keys(inspectionReads).length} blocks, ${Object.keys(snapshot.battery).length}/5 battery responses, ${snapshot.retries.length} retries. ${snapshot.configuration ? "Candidate settings require comparison." : "Configuration incomplete, inconsistent or unfamiliar."} This is not a restorable backup.`);
  }).catch(error => {if (attempt === generation) failure(error);}).finally(() => {if (attempt === generation) {read.disabled = !uart; sendRaw.disabled = !uart || !rawConsent.checked; testMode.disabled = !uart || !rawConsent.checked; restoreSports.disabled=!uart||!rawConsent.checked; download.disabled = !result;}});
};
restoreSports.onclick=()=>{
  if(!link||!uart||!abort||!rawConsent.checked||restoreSports.disabled)return;
  const currentLink=link,currentUART=uart,signal=abort.signal,attempt=generation;
  read.disabled=true;sendRaw.disabled=true;testMode.disabled=true;restoreSports.disabled=true;download.disabled=true;
  message('Restoring recorded pre-trial Sports mode (2) and verifying register 0x75…');
  void restoreRidingMode(currentLink,currentUART,2,signal).then(observed=>{
    if(attempt!==generation||signal.aborted)return;
    output.textContent=JSON.stringify({provenance:'authenticated-vehicle-response',operation:'pre-trial mode recovery',requested:2,observed,writesSent:1},null,2);
    message(observed===2?'Sports mode (2) restoration verified by independent 0x75 readback.':'Sports restoration was not verified.');
  }).catch(error=>{if(attempt===generation)failure(error);}).finally(()=>{
    if(attempt===generation){read.disabled=!uart;sendRaw.disabled=!uart||!rawConsent.checked;testMode.disabled=!uart||!rawConsent.checked;restoreSports.disabled=!uart||!rawConsent.checked;download.disabled=!result;}
  });
};
testMode.onclick = () => {
  if (!link || !uart || !abort || !rawConsent.checked || testMode.disabled) return;
  const requested=Number(modeTarget.value) as CandidateRidingMode;
  const currentLink=link,currentUART=uart,signal=abort.signal,attempt=generation;
  read.disabled=true;sendRaw.disabled=true;testMode.disabled=true;restoreSports.disabled=true;download.disabled=true;
  message('Testing one controller mode. If read back successfully, it stays selected for five seconds before automatic restoration…');
  void trialRidingModeWrite(currentLink,currentUART,requested,signal,5000).then(trial=>{
    if(attempt!==generation||signal.aborted)return;
    output.textContent=JSON.stringify({provenance:'authenticated-vehicle-response',trial,acknowledgement:'Not assumed; target and restoration are verified through independent reads of register 0x75.'},null,2);
    message(trial.observedRequested===trial.requested&&trial.restored===trial.before
      ? 'Mode write and exact restoration verified by independent 0x75 readback.'
      : 'Mode trial did not fully verify. Inspect the reported state before any further write.');
  }).catch(error=>{if(attempt===generation)failure(error);}).finally(()=>{
    if(attempt===generation){read.disabled=!uart;sendRaw.disabled=!uart||!rawConsent.checked;testMode.disabled=!uart||!rawConsent.checked;restoreSports.disabled=!uart||!rawConsent.checked;download.disabled=!result;}
  });
};
sendRaw.onclick = () => {
  if (!link || !uart || !abort || !rawConsent.checked || sendRaw.disabled) return;
  let body: Uint8Array;
  try { body = parseRawSHFWBody(rawBody.value); }
  catch (error) { message(error instanceof Error ? error.message : 'Invalid request'); return; }
  const currentLink = link, currentUART = uart, signal = abort.signal, attempt = generation;
  sendRaw.disabled = true; read.disabled = true; testMode.disabled = true; restoreSports.disabled = true; download.disabled = true;
  const hex = (bytes: Uint8Array) => Array.from(bytes, value => value.toString(16).padStart(2,'0')).join(' ');
  output.textContent = 'Awaiting the current request; previous output cleared.';
  message('Sending one authenticated SHFW UART request. No retry will be attempted…');
  void exchangeRawSHFW(currentLink,currentUART,body,signal).then(response => {
    if (attempt !== generation || signal.aborted) return;
    output.textContent = JSON.stringify({provenance:'authenticated-vehicle-response',requestHex:hex(body),responseHex:hex(response),writesSent:body[1]===0x32?1:0,interpretation:'unverified raw SHFW response'},null,2);
    message('One authenticated response received. Its meaning is unverified; compare against Utility and verify the live scooter state.');
  }).catch(error => {if (attempt === generation) failure(error);}).finally(() => {
    if (attempt === generation) {sendRaw.disabled = !uart || !rawConsent.checked; read.disabled = !uart; testMode.disabled = !uart || !rawConsent.checked; restoreSports.disabled=!uart||!rawConsent.checked; download.disabled = !result;}
  });
};
rawConsent.onchange = () => {const blocked = !uart || !rawConsent.checked || read.disabled; sendRaw.disabled = blocked;testMode.disabled=blocked;restoreSports.disabled=blocked;};
disconnect.onclick = () => {void close().then(() => message('Disconnected. Pairing token remains saved in this browser profile.'));};
document.getElementById('forgetPairing')!.addEventListener('click', () => {
  credentials.clear();
  try { localStorage.removeItem(pairingStorageKey()); message('Saved pairing token cleared from this browser profile.'); }
  catch { message('Pairing token cleared from memory, but browser storage could not be updated.'); }
});
download.onclick = () => {
  if (!result) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'}));
  const a = document.createElement('a'); a.href = url; a.download = `velunivo-pro2-inspection-${Date.now()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
window.addEventListener('pagehide', () => {void close();});
