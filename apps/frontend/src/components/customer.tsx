'use client';
import { useEffect, useState } from 'react';
import type { ApiClient, Envelope } from '../lib/api';
import { formatMinor, pagePath, transactionLabel, uuidPattern } from '../lib/finance';
import type { Balance, Beneficiary, Entry, Profile, Wallet } from '../lib/types';
import { CopyId, dateLabel, Empty, Feedback, Field, Panel, useTask } from './ui';
export function TransactionList({ rows }: {
    rows: Entry[];
}) {
    return rows.length ? <div className="transactions">{rows.map(row => { const outgoing = BigInt(row.netMinor) < BigInt(0); return <article className="transaction" key={row.transactionId}><span className={`transaction-icon ${outgoing ? 'outgoing' : 'incoming'}`}>{outgoing ? '↗' : '↙'}</span><div className="transaction-main"><strong>{row.reversalOfId ? 'Reversal' : transactionLabel(row.reference, row.netMinor)}</strong><small>{dateLabel(row.createdAt)}</small><details><summary>Transaction details</summary><CopyId value={row.transactionId}/><span className="muted">Posted · {row.reference}</span></details></div><strong className={outgoing ? '' : 'positive'}>{!outgoing && BigInt(row.netMinor) > BigInt(0) ? '+' : ''}{formatMinor(row.netMinor)}</strong></article>; })}</div> : <Empty>No transactions yet. Your posted wallet activity will appear here.</Empty>;
}
export function Overview({ profile, wallet, balance, entries, loading, error, refresh, createWallet, navigate }: {
    profile: Profile | null;
    wallet: Wallet | null;
    balance: Balance | null;
    entries: Entry[];
    loading: boolean;
    error: string;
    refresh: () => void;
    createWallet: () => void;
    navigate: (tab: string) => void;
}) {
    return <><div className="welcome"><div><span className="eyebrow dark">YOUR FINANCIAL SPACE</span><h1>Hello{profile ? `, ${profile.name.split(' ')[0]}` : ''}!</h1><p className="muted">Here is what is happening with your wallet today.</p></div><button className="secondary" onClick={refresh} disabled={loading}>{loading ? 'Refreshing…' : '↻ Refresh'}</button></div><Feedback error={error}/><div className="balance-grid"><section className="balance-card"><span>Available to spend</span><strong>{balance ? formatMinor(balance.availableBalanceMinor) : '—'}</strong><p>{balance ? 'Your balance after reserved funds.' : 'Create or load a wallet to see your funds.'}</p><div className="balance-actions"><button className="light" disabled={!wallet || !balance} onClick={() => navigate('Send money')}>↗ Send money</button><button className="ghost" onClick={() => navigate('Transactions')}>View activity</button></div><small>INR · SIMULATED WALLET</small></section><div className="balance-side"><section className="stat"><span>Ledger balance</span><strong>{balance ? formatMinor(balance.ledgerBalanceMinor) : '—'}</strong><small>All posted credits minus debits</small></section><section className="stat"><span>Reserved funds</span><strong>{balance ? formatMinor(balance.reservedBalanceMinor) : '—'}</strong><small>Funds temporarily held</small></section></div></div>{!wallet && !loading && !error && <Panel title="Set up your first wallet" description="A free INR demo wallet is all you need to get started. It starts with zero funds."><button className="primary" onClick={createWallet}>Create my wallet</button></Panel>}<div className="quick-grid">{[{ label: 'Send money', icon: '↗', text: 'Transfer to another wallet' }, { label: 'Beneficiaries', icon: '◎', text: 'Save people you pay' }, { label: 'Calculators', icon: '▤', text: 'Estimate interest and loans' }].map(item => <button key={item.label} className="quick" onClick={() => navigate(item.label)}><span>{item.icon}</span><strong>{item.label}</strong><small>{item.text}</small><span className="quick-arrow">→</span></button>)}</div><Panel title="Recent activity" description="The latest posted transactions from your ledger."><TransactionList rows={entries.slice(0, 5)}/><button className="text-button" onClick={() => navigate('Transactions')}>See all transactions →</button></Panel>{wallet && <Panel title="Your wallet ID" description="Share this identifier with another demo customer so they can send you simulated funds."><CopyId value={wallet.id}/></Panel>}</>;
}
export function History({ api, wallet }: {
    api: ApiClient;
    wallet: Wallet | null;
}) {
    const [rows, setRows] = useState<Entry[]>([]), [cursor, setCursor] = useState<string | null>(null), [from, setFrom] = useState(''), [to, setTo] = useState(''), [applied, setApplied] = useState<Record<string, string>>({}), [loaded, setLoaded] = useState(false);
    const task = useTask();
    async function load(next?: string | null, filters = applied) { if (!wallet)
        return; const result = await api.get<Entry[]>(pagePath(`/wallets/${wallet.id}/transactions`, next, filters)); setRows(old => next ? [...old, ...result.data] : result.data); setCursor(result.page?.nextCursor ?? null); setLoaded(true); }
    useEffect(() => { if (wallet)
        void task.run(() => load(null, {})); }, [wallet?.id]);
    return <><h1>Transactions</h1><p className="muted">See where your money came from and where it went.</p><Panel title="Filter activity"><form className="inline-form" onSubmit={e => { e.preventDefault(); void task.run(async () => { const filters: Record<string, string> = {}; if (from)
        filters.from = new Date(`${from}T00:00:00`).toISOString(); if (to) {
        const end = new Date(`${to}T00:00:00`);
        end.setDate(end.getDate() + 1);
        filters.to = end.toISOString();
    } if (filters.from && filters.to && filters.from >= filters.to)
        throw new Error('End date must not precede start date.'); await load(null, filters); setApplied(filters); }); }}><Field label="From date"><input type="date" value={from} onChange={e => setFrom(e.target.value)}/></Field><Field label="Through date"><input type="date" value={to} onChange={e => setTo(e.target.value)}/></Field><button className="primary" disabled={!wallet || task.busy}>Apply filters</button><button className="secondary" type="button" disabled={!wallet || task.busy} onClick={() => void task.run(async () => { await load(null, {}); setApplied({}); setFrom(''); setTo(''); })}>Clear</button></form></Panel><Panel title="Posted activity"><Feedback error={task.error}/>{!wallet ? <Empty>Create a wallet first.</Empty> : !loaded && task.busy ? <p role="status">Loading activity…</p> : loaded ? <TransactionList rows={rows}/> : <button className="secondary" onClick={() => void task.run(() => load(null))}>Load activity</button>}{cursor && <button className="secondary" disabled={task.busy} onClick={() => void task.run(() => load(cursor))}>Load more</button>}</Panel></>;
}
export function Beneficiaries({ api, onChange }: {
    api: ApiClient;
    onChange: () => void;
}) {
    const [rows, setRows] = useState<Beneficiary[]>([]), [cursor, setCursor] = useState<string | null>(null), [label, setLabel] = useState(''), [walletId, setWalletId] = useState(''), [editing, setEditing] = useState(''), [loaded, setLoaded] = useState(false);
    const task = useTask();
    async function load(next?: string | null) { const result = await api.get<Beneficiary[]>(pagePath('/beneficiaries', next)); setRows(old => next ? [...old, ...result.data] : result.data); setCursor(result.page?.nextCursor ?? null); setLoaded(true); }
    useEffect(() => { void task.run(() => load()); }, []);
    return <><h1>Beneficiaries</h1><p className="muted">Save recipient wallet IDs so you do not need to type them again.</p><Panel title={editing ? 'Edit recipient' : 'Add a recipient'}><form onSubmit={e => { e.preventDefault(); void task.run(async () => { if (editing)
        await api.request<Envelope<Beneficiary>>(`/beneficiaries/${editing}`, { method: 'PATCH', body: { label } });
    else {
        if (!uuidPattern.test(walletId.trim()))
            throw new Error('Enter a valid recipient wallet ID.');
        await api.post('/beneficiaries', { label, walletId: walletId.trim() });
    } setLabel(''); setWalletId(''); setEditing(''); onChange(); task.setNotice('Recipient saved.'); await load(); }); }}><Field label="Recipient nickname"><input required minLength={2} maxLength={100} value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. My friend"/></Field>{!editing && <Field label="Recipient wallet ID" hint="Ask the other demo customer to copy their wallet ID."><input required value={walletId} onChange={e => setWalletId(e.target.value)} placeholder="Wallet UUID"/></Field>}<button className="primary" disabled={task.busy}>{editing ? 'Save changes' : 'Add recipient'}</button>{editing && <button type="button" className="secondary" onClick={() => { setEditing(''); setLabel(''); }} disabled={task.busy}>Cancel</button>}</form><Feedback error={task.error} notice={task.notice}/></Panel><Panel title="Saved recipients"><button className="secondary small" disabled={task.busy} onClick={() => void task.run(() => load())}>Refresh</button>{!loaded ? <p role="status">{task.busy ? 'Loading recipients…' : 'Recipients not loaded.'}</p> : rows.length ? rows.map(row => <article key={row.id} className="recipient"><span className="avatar">{row.label.slice(0, 1).toUpperCase()}</span><div className="transaction-main"><strong>{row.label}</strong><CopyId value={row.walletId}/></div><div className="action-row"><button className="small secondary" disabled={task.busy} onClick={() => { setEditing(row.id); setLabel(row.label); }}>Edit</button><button className="small danger-button" disabled={task.busy} onClick={() => { if (window.confirm(`Remove ${row.label} from saved recipients?`))
        void task.run(async () => { await api.request(`/beneficiaries/${row.id}`, { method: 'DELETE' }); if (editing === row.id) {
            setEditing('');
            setLabel('');
        } onChange(); task.setNotice('Recipient removed.'); await load(); }); }}>Remove</button></div></article>) : <Empty>No saved recipients yet.</Empty>}{cursor && <button className="secondary" disabled={task.busy} onClick={() => void task.run(() => load(cursor))}>Load more</button>}</Panel></>;
}
export function Settings({ api, profile, onChange }: {
    api: ApiClient;
    profile: Profile | null;
    onChange: () => void;
}) {
    const [name, setName] = useState(profile?.name ?? '');
    const task = useTask();
    useEffect(() => { setName(profile?.name ?? ''); }, [profile?.name]);
    return <><h1>Profile</h1><Panel title="Personal details" description="Your email identifies your account. Only your display name can be edited here."><form onSubmit={e => { e.preventDefault(); void task.run(async () => { await api.request('/customers/me', { method: 'PATCH', body: { name } }); task.setNotice('Profile updated.'); onChange(); }); }}><Field label="Email"><input value={profile?.email ?? ''} readOnly/></Field><Field label="Display name"><input required minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)}/></Field><button className="primary" disabled={!profile || task.busy}>Save profile</button></form><Feedback error={task.error} notice={task.notice}/></Panel></>;
}
