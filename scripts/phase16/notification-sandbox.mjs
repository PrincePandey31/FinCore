import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile,realpath} from 'node:fs/promises';
import {resolve,join,relative,isAbsolute} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function previews(row) {
  if(!uuid.test(row.paymentId)||!uuid.test(row.walletId)||!['SETTLED','FAILED'].includes(row.state)||!/^([1-9][0-9]{0,18})$/.test(row.amountMinor)||typeof row.email!=='string'||!/^[-a-z0-9._+]+@[a-z0-9.-]+\.invalid$/i.test(row.email)) throw new Error('Expected synthetic terminal payment');
  return ['email','sms'].map(channel=>({id:createHash('sha256').update(`${row.paymentId}:${row.state}:${channel}`).digest('hex'),channel,recipient:channel==='email'?row.email:`synthetic-wallet:${row.walletId}`,message:`SIMULATION: Payment ${row.paymentId} ${row.state}; INR minor units ${row.amountMinor}.`,delivery:'LOCAL_PREVIEW_ONLY'}));
}
export async function emit(row,dir) {
  const messages=previews(row);await mkdir(dir,{recursive:true});
  let created=0;
  for(const msg of messages){const file=join(dir,msg.id+'.json');const body=JSON.stringify(msg,null,2)+'\n';
    try {await writeFile(file,body,{flag:'wx',mode:0o600});created++;}
    catch(e){if(e.code!=='EEXIST')throw e;if(await readFile(file,'utf8')!==body)throw new Error('Notification key collision or incomplete preview');}
  }
  return created;
}
async function main(){const chunks=[];let size=0;for await(const chunk of process.stdin){size+=chunk.length;if(size>1000000)throw new Error('Input exceeds limit');chunks.push(chunk);}const rows=JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''));if(!Array.isArray(rows)||rows.length>100)throw new Error('Expected at most 100 payments');
  const repo=await realpath(fileURLToPath(new URL('../../',import.meta.url)));const dir=resolve(homedir(),'FinCore-notification-sandbox');await mkdir(dir,{recursive:true});const actual=await realpath(dir);const rel=relative(repo,actual);if(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+(process.platform==='win32'?'\\':'/')))throw new Error('Output must be outside repo');
  let created=0;for(const row of rows)created+=await emit(row,actual);console.log(`Processed ${rows.length} synthetic terminal payments; ${created} new local previews. No messages sent.`);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=1;});
