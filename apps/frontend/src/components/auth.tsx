'use client';
import { useState } from 'react';
import { ApiClient, type Tokens } from '../lib/api';
import type { Challenge, Identity } from '../lib/types';
import { Field, Feedback, useTask } from './ui';
export default function Auth({ api, onLogin, expired }: {
    api: ApiClient;
    onLogin: (identity: Identity) => void;
    expired: boolean;
}) {
    const [mode, setMode] = useState<'login' | 'register'>('login'), [email, setEmail] = useState(''), [name, setName] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState(''), [challenge, setChallenge] = useState<Challenge | null>(null);
    const task = useTask();
    return <main className="auth-shell"><section className="auth-story"><div className="brand"><span className="brand-mark">F</span> FinCore</div><div><span className="eyebrow">YOUR MONEY, MADE CLEAR</span><h1>Every rupee.<br />Every move.<br /><em>In your hands.</em></h1><p>Learn how digital wallets work in a safe, simulated financial workspace.</p><div className="story-card"><span>What you can do</span><strong>Send. Save. Understand.</strong><p>Track wallet activity, estimate loan payments and explore financial security, all in one place.</p></div></div><small>Educational simulation · No real money or banking credentials</small></section><section className="auth-side"><div className="auth-form"><span className="pill">Demo workspace</span><h2>{challenge ? 'Verify your sign-in' : mode === 'register' ? 'Create your account' : 'Welcome back'}</h2><p className="muted">{challenge ? 'Enter the six-digit demonstration code to continue.' : 'Use a synthetic email and a password of at least 12 characters.'}</p>{expired && <p className="feedback error">Your session ended. Please sign in again. Check transaction history before repeating a payment.</p>}<Feedback error={task.error} notice={task.notice}/>{challenge ? <form onSubmit={e => { e.preventDefault(); void task.run(async () => { const result = await api.post<Tokens>('/auth/mfa/verify', { challengeId: challenge.challengeId, code }, true); api.setSession(result.data); try {
            const me = await api.get<Identity>('/auth/me');
            setCode('');
            setChallenge(null);
            onLogin(me.data);
        }
        catch (error) {
            api.clear();
            setChallenge(null);
            throw error;
        } }); }}>
      {challenge.simulationCode && <div className="demo-code">Demo code <strong>{challenge.simulationCode}</strong><small>Local simulation only, not a real second factor.</small></div>}
      <Field label="Verification code"><input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e => setCode(e.target.value)} autoComplete="one-time-code"/></Field><button className="primary wide" disabled={task.busy}>{task.busy ? 'Verifying…' : 'Verify and continue'}</button><button type="button" className="text-button" disabled={task.busy} onClick={() => { setChallenge(null); setCode(''); }}>Back to sign in</button>
    </form> : <form onSubmit={e => { e.preventDefault(); void task.run(async () => { if (mode === 'register') {
            await api.post('/auth/register', { email, password, name }, true);
            setMode('login');
            setPassword('');
            task.setNotice('Account created. Sign in with your new password.');
        }
        else {
            const result = await api.post<Challenge>('/auth/login', { email, password }, true);
            setPassword('');
            setChallenge(result.data);
        } }); }}>
      {mode === 'register' && <Field label="Full name"><input required minLength={2} maxLength={100} value={name} onChange={e => setName(e.target.value)} autoComplete="name"/></Field>}
      <Field label="Email address"><input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.invalid" autoComplete="email"/></Field><Field label="Password"><input type="password" required minLength={12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'register' ? 'new-password' : 'current-password'}/></Field><button className="primary wide" disabled={task.busy}>{task.busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}</button><button type="button" className="text-button" disabled={task.busy} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setPassword(''); }}>{mode === 'login' ? 'New to FinCore? Create an account' : 'Already registered? Sign in'}</button></form>}<p className="muted fine">For staff access, use an operations account provisioned by your local administrator.</p></div></section></main>;
}
