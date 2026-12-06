'use client';
import { useEffect, useState } from 'react';
import { ApiClient } from '../lib/api';
import { formatMinor, pagePath } from '../lib/finance';
import { paymentStatus, type Payment } from '../lib/payment';
import type { Balance, Beneficiary, Wallet } from '../lib/types';
import Transfer from './transfer';
import { CopyId, dateLabel, Empty, Feedback, Panel, useTask } from './ui';

export default function Payments({api,active,staff=false,wallet=null,balance=null,beneficiaries=[],onChange=()=>{}}:{api:ApiClient;active:boolean;staff?:boolean;wallet?:Wallet|null;balance?:Balance|null;beneficiaries?:Beneficiary[];onChange?:()=>void}) {
  const [rows,setRows]=useState<Payment[]>([]), [cursor,setCursor]=useState<string|null>(null), [showNew,setShowNew]=useState(false), [all,setAll]=useState(false);
  const task=useTask();
  const path=staff?'/operations/payments':'/payments';
  async function load(next?:string|null, includeAll=all) {
    const result=await api.get<Payment[]>(pagePath(path,next,staff&&!includeAll?{state:'PENDING'}:{}));
    setRows(old=>next?[...old,...result.data.filter(p=>!old.some(x=>x.id===p.id))]:result.data);
    setCursor(result.page?.nextCursor??null);
  }
  useEffect(()=>{if(active) void task.run(()=>load());},[active]);
  function refresh() { if(!staff) onChange(); void task.run(()=>load()); }
  function posted() { refresh(); }
  async function simulate(p:Payment,outcome:'SETTLED'|'FAILED') {
    if(!window.confirm(`${outcome==='SETTLED'?'Complete':'Fail'} this simulated payment of ${formatMinor(p.amountMinor)}?`)) return;
    await api.post(`/operations/payments/${p.id}/simulate`,{outcome});
    await load();
    task.setNotice(outcome==='SETTLED'?'Payment settled and ledger posted.':'Payment failed and funds released.');
  }
  return <><h1>{staff?'Settlement desk':'Payments'}</h1><p className="muted">{staff?'Review reserved payments and simulate a provider outcome.':'Track payments that need a provider confirmation.'}</p>
    <Panel title={staff?'How settlement works':'Understand your payment'}><div className="steps"><span><b>1</b>Reserved</span><span><b>2</b>Provider review</span><span><b>3</b>Complete or release</span></div><p className="muted">No real money or external payment service is involved. A pending payment reduces available funds, not your posted balance.</p></Panel>
    {!staff&&<><button className="primary" onClick={()=>setShowNew(!showNew)}>{showNew?'Hide new payment':'Create provider payment'}</button><section hidden={!showNew}><Transfer api={api} wallet={wallet} balance={balance} beneficiaries={beneficiaries} onPosted={posted} deferred/></section></>}
    <Panel title="Payment activity" description="Refresh to see the latest outcome. Use Load more to view additional payments."><div className="copy-line"><button className="secondary" disabled={task.busy} onClick={refresh}>Refresh payments</button>{staff&&<button className="secondary" disabled={task.busy} onClick={()=>{setAll(!all);void task.run(()=>load(null,!all));}}>{all?'Pending only':'Show all payments'}</button>}</div><Feedback error={task.error} notice={task.notice}/>{!rows.length&&<Empty>{task.busy?'Loading…':'No payments in this view.'}</Empty>}{rows.map(p=>{const s=paymentStatus(p.state);return <section className="panel" key={p.id}><div className="review"><span>{s.title}</span><strong>{formatMinor(p.amountMinor)}</strong></div><p className={`feedback ${s.tone}`}>{s.detail}</p><p className="muted">Created {dateLabel(p.createdAt)}</p><p>Payment ID</p><CopyId value={p.id}/><p>Recipient wallet</p><CopyId value={p.destinationWalletId}/>{p.transactionId&&<><p>Ledger transaction</p><CopyId value={p.transactionId}/></>}{staff&&p.state==='PENDING'&&<div className="copy-line"><button className="primary" disabled={task.busy} onClick={()=>void task.run(()=>simulate(p,'SETTLED'))}>Simulate success</button><button className="secondary" disabled={task.busy} onClick={()=>void task.run(()=>simulate(p,'FAILED'))}>Simulate failure</button></div>}</section>;})}{cursor&&<button className="secondary" disabled={task.busy} onClick={()=>void task.run(()=>load(cursor))}>Load more</button>}</Panel></>;
}
