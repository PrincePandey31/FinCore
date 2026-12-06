'use client';
import { useRef, useState, type ReactNode } from 'react';
export function useTask() {
    const lock = useRef(false);
    const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
    async function run(work: () => Promise<void>) {
        if (lock.current)
            return;
        lock.current = true;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            await work();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Something went wrong.');
        }
        finally {
            lock.current = false;
            setBusy(false);
        }
    }
    return { busy, error, notice, setNotice, run };
}
export function Feedback({ error, notice }: {
    error?: string;
    notice?: string;
}) {
    return <>{error && <p className="feedback error" role="alert">{error}</p>}{notice && <p className="feedback success" role="status">{notice}</p>}</>;
}
export function Field({ label, children, hint }: {
    label: string;
    children: ReactNode;
    hint?: string;
}) { return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>; }
export function Panel({ title, description, children }: {
    title: string;
    description?: string;
    children: ReactNode;
}) { return <section className="panel"><h2>{title}</h2>{description && <p className="muted intro">{description}</p>}{children}</section>; }
export function Empty({ children }: {
    children: ReactNode;
}) { return <div className="empty">{children}</div>; }
export function dateLabel(value: string) { return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); }
export function CopyId({ value }: {
    value: string;
}) {
    const [message, setMessage] = useState('');
    return <div className="copy-line"><code className="id-text">{value}</code><button className="small secondary" onClick={async () => { try {
        await navigator.clipboard.writeText(value);
        setMessage('Copied');
    }
    catch {
        setMessage('Select the ID to copy it manually.');
    } }}>Copy</button><span role="status" className="muted">{message}</span></div>;
}
