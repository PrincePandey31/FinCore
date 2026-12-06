'use client';
import { useEffect, useState } from 'react';
import { ApiClient } from '../lib/api';
import { pagePath, riskAccess } from '../lib/finance';
import type { Balance, Beneficiary, Entry, Identity, Profile, Wallet } from '../lib/types';
import Auth from './auth';
import { Overview, History, Beneficiaries, Settings } from './customer';
import Transfer from './transfer';
import Payments from './payments';
import Disputes, { Reconciliation } from './disputes';
import { settlementAccess } from '../lib/payment';
import Analytics from './analytics';
import Risk from './risk';
import { Empty, Feedback, Panel, useTask } from './ui';
const customerTabs = [['Overview', '⌂'], ['Send money', '↗'], ['Payments', '◷'], ['Payment help', '?'], ['Transactions', '≡'], ['Beneficiaries', '◎'], ['Calculators', '▤'], ['Profile', '⚙']];
function Workspace({ api, identity, onLogout }: {
    api: ApiClient;
    identity: Identity;
    onLogout: () => void;
}) {
    const customer = identity.role === 'CUSTOMER', reviewer = riskAccess(identity.role), settler = settlementAccess(identity.role);
    const [tab, setTab] = useState(customer ? 'Overview' : reviewer ? 'Risk monitoring' : settler ? 'Settlement desk' : 'Calculators'), [profile, setProfile] = useState<Profile | null>(null), [wallet, setWallet] = useState<Wallet | null>(null), [balance, setBalance] = useState<Balance | null>(null), [entries, setEntries] = useState<Entry[]>([]), [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]), [menu, setMenu] = useState(false);
    const task = useTask();
    const tabs = customer ? customerTabs : [...(reviewer ? [['Risk monitoring', '◇']] : []), ...(settler ? [['Settlement desk','◷'], ['Dispute review','?'], ['Reconciliation','≋']] : []), ['Calculators', '▤']];
    async function load() { if (!customer)
        return; const [p, w] = await Promise.all([api.get<Profile>('/customers/me'), api.get<Wallet[]>(pagePath('/wallets'))]); setProfile(p.data); const current = w.data.find(x => x.currency === 'INR') ?? null; setWallet(current); if (current) {
        const [b, h] = await Promise.all([api.get<Balance>(`/wallets/${current.id}/balance`), api.get<Entry[]>(pagePath(`/wallets/${current.id}/transactions`))]);
        setBalance(b.data);
        setEntries(h.data);
    }
    else {
        setBalance(null);
        setEntries([]);
    } const saved = await api.get<Beneficiary[]>(pagePath('/beneficiaries')); setBeneficiaries(saved.data); }
    function refresh() { void task.run(load); }
    function navigate(next: string) { setTab(next); setMenu(false); if (next === 'Overview' || next === 'Send money' || next === 'Payments')
        refresh(); }
    useEffect(() => { refresh(); }, []);
    return <div className="workspace"><aside className={`sidebar ${menu ? 'open' : ''}`}><div className="brand"><span className="brand-mark">F</span> FinCore</div><span className="sidebar-caption">WORKSPACE</span><nav aria-label="Main navigation">{tabs.map(([name, icon]) => <button key={name} aria-current={tab === name ? 'page' : undefined} className={tab === name ? 'active' : ''} onClick={() => navigate(name)}><span aria-hidden="true">{icon}</span>{name}</button>)}</nav><div className="sidebar-bottom"><div className="safe-note"><span>◇</span><strong>Safe practice space</strong><small>All funds and accounts are synthetic.</small></div><button className="logout" onClick={onLogout}>↪ Sign out</button></div></aside><div className="workspace-body"><header className="topbar"><button className="menu-toggle secondary" aria-label="Toggle navigation" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰</button><div className="breadcrumb">FinCore <span>/</span> {tab}</div><div className="topbar-right"><span className="pill">Simulation only</span><div className="account"><span className="avatar">{identity.email.slice(0, 1).toUpperCase()}</span><div><strong>{profile?.name ?? identity.email.split('@')[0]}</strong><small>{identity.role.replaceAll('_', ' ').toLowerCase()}</small></div></div><button className="mobile-logout secondary small" onClick={onLogout}>Sign out</button></div></header><main className="content">{tab === 'Overview' && customer && <Overview profile={profile} wallet={wallet} balance={balance} entries={entries} loading={task.busy} error={task.error} refresh={refresh} navigate={navigate} createWallet={() => void task.run(async () => { await api.post('/wallets', { currency: 'INR' }); await load(); })}/>}{customer && <section hidden={tab !== 'Send money'}>{tab === 'Send money' && <Feedback error={task.error}/>}<Transfer api={api} wallet={wallet} balance={balance} beneficiaries={beneficiaries} onPosted={refresh}/></section>}{customer && <section hidden={tab !== 'Payments'}><Payments api={api} active={tab === 'Payments'} wallet={wallet} balance={balance} beneficiaries={beneficiaries} onChange={refresh}/></section>}{customer && tab === 'Payment help' && <Disputes api={api} onChange={refresh}/>} {settler && tab === 'Dispute review' && <Disputes api={api} staff/>}{settler && tab === 'Reconciliation' && <Reconciliation api={api}/>} {settler && tab === 'Settlement desk' && <Payments api={api} active={true} staff/>}{customer && tab === 'Transactions' && <History key={wallet?.id ?? 'none'} api={api} wallet={wallet}/>}{customer && tab === 'Beneficiaries' && <Beneficiaries api={api} onChange={refresh}/>}{customer && tab === 'Profile' && <Settings api={api} profile={profile} onChange={refresh}/>}{tab === 'Calculators' && <Analytics api={api}/>}{reviewer && tab === 'Risk monitoring' && <Risk api={api}/>}{!customer && !reviewer && !settler && <Panel title="Limited staff access"><Empty>Your role does not have risk-monitoring or customer-wallet permissions.</Empty></Panel>}<footer>FinCore · Educational financial simulation · No real banking services</footer></main></div></div>;
}
export default function Dashboard() {
    const [identity, setIdentity] = useState<Identity | null>(null), [expired, setExpired] = useState(false), [signingOut, setSigningOut] = useState(false), [logoutWarning, setLogoutWarning] = useState('');
    const [api] = useState(() => new ApiClient(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000', fetch, () => { setIdentity(null); setExpired(true); }));
    async function logout() { if (signingOut)
        return; setSigningOut(true); try {
        await api.logout();
        setLogoutWarning('');
    }
    catch {
        setLogoutWarning('Signed out on this device. Server session revocation could not be confirmed.');
    }
    finally {
        api.clear();
        setIdentity(null);
        setExpired(false);
        setSigningOut(false);
    } }
    return identity ? <><Workspace key={identity.sessionId} api={api} identity={identity} onLogout={() => void logout()}/>{signingOut && <div className="busy-overlay" role="status">Signing out…</div>}</> : <>{logoutWarning && <div className="global-notice" role="status">{logoutWarning}</div>}<Auth api={api} expired={expired} onLogin={me => { setExpired(false); setLogoutWarning(''); setIdentity(me); }}/></>;
}
