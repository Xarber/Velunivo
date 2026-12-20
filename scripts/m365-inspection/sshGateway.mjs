#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Restricted, simulation-only stdin/stdout gateway for SSH forced commands.
import readline from 'node:readline';

const MAX_LINE = 4096;
const allowed = new Set(['status', 'simulate-profile', 'simulate-mode', 'simulate-timeout', 'help']);
const help = {
  ok: true,
  mode: 'simulation-only',
  commands: [
    {id:'status', description:'Show gateway capabilities; never connects to BLE'},
    {id:'simulate-profile', values:[1,2,3]},
    {id:'simulate-mode', values:[0,1,2]},
    {id:'simulate-timeout', field:'normal', min:0, max:30},
    {id:'simulate-timeout', field:'locked', min:0, max:300, step:10},
  ],
  physicalBle: false,
  firmware: false,
};

function response(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !allowed.has(input.command)) return {ok:false,error:'Unsupported command'};
  if (input.command === 'help' || input.command === 'status') return help;
  if (input.command === 'simulate-profile' && [1,2,3].includes(input.value)) return {ok:true,provenance:'simulation',command:input.command,value:input.value,writesSent:0};
  if (input.command === 'simulate-mode' && [0,1,2].includes(input.value)) return {ok:true,provenance:'simulation',command:input.command,value:input.value,writesSent:0};
  if (input.command === 'simulate-timeout') {
    const {field,value}=input;
    const valid = field === 'normal' && Number.isInteger(value) && value >= 0 && value <= 30
      || field === 'locked' && Number.isInteger(value) && value >= 0 && value <= 300 && value % 10 === 0;
    if (valid) return {ok:true,provenance:'simulation',command:input.command,field,value,writesSent:0};
  }
  return {ok:false,error:'Invalid command or value'};
}

const rl = readline.createInterface({input:process.stdin,crlfDelay:Infinity,terminal:false});
rl.on('line', line => {
  if (line.length > MAX_LINE) {
    process.stdout.write(JSON.stringify({ok:false,error:'Request too large'})+'\n');
    process.exitCode = 2;
    rl.close();
    return;
  }
  try { process.stdout.write(JSON.stringify(response(JSON.parse(line)))+'\n'); }
  catch { process.stdout.write(JSON.stringify({ok:false,error:'Invalid JSON'})+'\n'); }
});
