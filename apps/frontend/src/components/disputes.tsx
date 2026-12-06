'use client';
import {useEffect,useState} from 'react';
import {ApiClient} from '../lib/api';
import {formatMinor,pagePath} from '../lib/finance';
import {disputeStatus,findingLabel,statementBody,type Dispute,type Finding} from '../lib/dispute';
import type {Payment} from '../lib/payment';
import {CopyId,dateLabel,Empty,Feedback,Field,Panel,useTask} from './ui';

export default function Disputes({api,staff=false,onChange=()=>{}}:{api:ApiClient;staff?:boolean;onChange?:()=>void}) {
  const [rows,setRows]=useState<Dispute[]>([]),[eligible,setEligible]=useState<Payment[]>([]),[cursor,setCursor]=useState<string|null>(null),[eligibleCursor,setEligibleCursor]=useState<string|null>(null);
  const [paymentId,setPaymentId]=useState(''),[reason,setReason]=useState(''),[all,setAll]=useState(false),[selected,setSelected]=useState<Dispute|null>(null),[resolution,setResolution]=useState('');
  const task=useTask();
  async function load(next?:string|null,showAll=all) {
    const result=await api.get<Dispute[]>(pagePath(staff?'/operations/disputes':'/disputes',next,staff&&!showAll?{state:'OPEN'}:{}));
    setRows(old=>next?[...old,...result.data.filter(d=>!old.some(x=>x.id===d.id))]:result.data);
    setCursor(result.page?.nextCursor??null);
  }
  async function loadEligible(next?:string|null) {
    const r=await api.get<Payment[]>(pagePath('/disputes/eligible',next));
    setEligible(old=>next?[...old,...r.data.filter(p=>!old.some(x=>x.id===p.id))]:r.data);
    setEligibleCursor(r.page?.nextCursor??null);
  }
  async function refresh() {await load();if(!staff) await loadEligible();}
  useEffect(()=>{void task.run(refresh);},[]);
  async function submit() {
    if(!paymentId||reason.trim().length<5) throw new Error('Choose a completed payment and describe the issue.');
    await api.post('/disputes',{paymentId,reason:reason.trim()});
    setReason('');setPaymentId('');await refresh();task.setNotice('Request submitted. No money has moved yet.');
  }
  async function decide(decision:'REFUND'|'REJECT') {
    if(!selected||resolution.trim().length<5) throw new Error('Enter a short explanation for your decision.');
    if(!window.confirm(decision==='REFUND'?`Return the full ${formatMinor(selected.amountMinor)} to the original sender?`:'Decline this refund request?')) return;
    await api.post(`/operations/disputes/${selected.id}/decision`,{decision,resolution:resolution.trim()});
    setSelected(null);setResolution('');await load();onChange();task.setNotice(decision==='REFUND'?'Refund posted successfully.':'Request declined.');
  }
  return <><h1>{staff?'Dispute review':'Help with a payment'}</h1><p className="muted">{staff?'Review requests and decide whether to return a completed payment.':'Something went wrong? Request a full refund for a completed provider payment.'}</p>
    <Panel title="How it works"><div className="steps"><span><b>1</b>Request</span><span><b>2</b>Review</span><span><b>3</b>Decision</span></div><p className="muted">A refund is a new ledger transaction. The original payment stays in your history. A refund requires enough available funds in the recipient wallet.</p></Panel>
    {!staff&&<Panel title="Request a refund"><form onSubmit={e=>{e.preventDefault();void task.run(submit);}}><Field label="Completed payment"><select required value={paymentId} onChange={e=>setPaymentId(e.target.value)}><option value="">Choose a payment</option>{eligible.map(p=><option key={p.id} value={p.id}>{formatMinor(p.amountMinor)} · {dateLabel(p.createdAt)} · {p.id.slice(0,8)}</option>)}</select></Field>{eligibleCursor&&<button type="button" className="secondary small" disabled={task.busy} onClick={()=>void task.run(()=>loadEligible(eligibleCursor))}>Load more eligible payments</button>}<Field label="What happened?" hint="Use synthetic details only. Do not include passwords or personal banking information."><textarea required minLength={5} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} rows={3}/></Field><button className="primary" disabled={task.busy||!paymentId}>Send request</button></form>{!eligible.length&&<p className="muted">No eligible payments yet. Complete a provider payment first.</p>}</Panel>}
    <Panel title={staff?'Review queue':'Your requests'}><div className="copy-line"><button className="secondary" disabled={task.busy} onClick={()=>{void task.run(refresh);onChange();}}>Refresh</button>{staff&&<button className="secondary" disabled={task.busy} onClick={()=>{setAll(!all);void task.run(()=>load(null,!all));}}>{all?'Open only':'Show all requests'}</button>}</div><Feedback error={task.error} notice={task.notice}/>{!rows.length&&<Empty>{task.busy?'Loading…':'No requests in this view.'}</Empty>}{rows.map(d=><article className="panel" key={d.id}><div className="copy-line"><strong>{formatMinor(d.amountMinor)}</strong><span className="pill">{disputeStatus(d.state).title}</span></div><p>{d.reason}</p><p className="muted">{disputeStatus(d.state).detail}</p><small>{dateLabel(d.createdAt)}</small><p className="muted">Payment ID</p><CopyId value={d.paymentId}/>{d.resolution&&<p>Decision: {d.resolution}</p>}{d.refundTransactionId&&<><p>Refund transaction</p><CopyId value={d.refundTransactionId}/></>}{staff&&d.state==='OPEN'&&<button className="secondary" disabled={task.busy} onClick={()=>{setSelected(d);setResolution('');}}>Review request</button>}</article>)}{cursor&&<button className="secondary" disabled={task.busy} onClick={()=>void task.run(()=>load(cursor))}>Load more</button>}</Panel>
    {staff&&selected&&<Panel title="Resolve request" description={`Full refund amount: ${formatMinor(selected.amountMinor)}`}><CopyId value={selected.id}/><Field label="Decision explanation"><textarea maxLength={500} rows={3} value={resolution} onChange={e=>setResolution(e.target.value)}/></Field><div className="copy-line"><button className="primary" disabled={task.busy} onClick={()=>void task.run(()=>decide('REFUND'))}>Approve full refund</button><button className="secondary" disabled={task.busy} onClick={()=>void task.run(()=>decide('REJECT'))}>Decline request</button><button className="secondary" disabled={task.busy} onClick={()=>setSelected(null)}>Cancel</button></div><p className="muted">If funds are unavailable, the request remains open. Refresh before retrying an uncertain result.</p></Panel>}
  </>;
}
export function Reconciliation({api}:{api:ApiClient}) {
  const [rows,setRows]=useState<Finding[]>([]),[cursor,setCursor]=useState<string|null>(null),[statement,setStatement]=useState(''),[external,setExternal]=useState<Finding[]|null>(null),[scanned,setScanned]=useState(false);
  const task=useTask();
  async function scan(next?:string|null) {
    const r=await api.get<Finding[]>(pagePath('/operations/reconciliation',next));
    setRows(old=>next?[...old,...r.data.filter(x=>!old.some(y=>x.paymentId===y.paymentId))]:r.data);setCursor(r.page?.nextCursor??null);setScanned(true);
  }
  async function compare() {const r=await api.post<Finding[]>('/operations/reconciliation/statement',statementBody(statement));setExternal(r.data);}
  const flagged=rows.filter(r=>r.issues.length>0);
  function results(items:Finding[]) {return items.map(r=><article className="panel" key={r.paymentId}><div className="copy-line"><strong>{r.amountMinor?formatMinor(r.amountMinor):'Statement entry'}</strong><span className="pill">{r.issues.length?'Needs review':'Matches'}</span></div><CopyId value={r.paymentId}/>{r.state&&<p className="muted">{r.state} {r.refundState?`· ${r.refundState}`:''}</p>}{r.issues.length>0&&<ul>{r.issues.map(code=><li key={code}>{findingLabel(code)}</li>)}</ul>}</article>);}
  return <><h1>Reconciliation</h1><p className="muted">Check that payments, reserved funds and ledger records agree. Reports do not modify balances.</p><Panel title="Check internal records"><div className="metrics"><div className="stat"><small>Loaded payments</small><strong>{rows.length}</strong></div><div className="stat"><small>Matching</small><strong>{rows.length-flagged.length}</strong></div><div className="stat"><small>Needs review</small><strong>{flagged.length}</strong></div></div><div className="copy-line"><button className="primary" disabled={task.busy} onClick={()=>void task.run(()=>scan())}>Check payments</button>{cursor&&<button className="secondary" disabled={task.busy} onClick={()=>void task.run(()=>scan(cursor))}>Check next page</button>}</div><p className="muted">Each page is a separate database snapshot. Counters describe loaded payments only.</p>{scanned&&!rows.length&&<Empty>No payments to check.</Empty>}{results(rows)}</Panel><Panel title="Compare provider statement" description="Paste an independently supplied synthetic statement (JSON array, up to 100 rows)."><Field label="Provider statement JSON" hint='Fields: paymentId, state, currency, amountMinor (string in paise), providerReference.'><textarea rows={7} value={statement} onChange={e=>setStatement(e.target.value)} placeholder='[{"paymentId":"...","state":"SETTLED","currency":"INR","amountMinor":"50000","providerReference":"sim:..."}]'/></Field><button className="primary" disabled={task.busy} onClick={()=>void task.run(compare)}>Compare statement</button><Feedback error={task.error} notice={task.notice}/>{external&&<><p>{external.filter(r=>r.issues.length>0).length} of {external.length} supplied entries need review.</p>{results(external)}</>}<p className="muted">Only supplied rows are checked. This is not a complete external-provider audit.</p></Panel></>;
}
