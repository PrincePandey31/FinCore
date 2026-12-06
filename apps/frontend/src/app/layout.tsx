import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Providers from './providers';
export const metadata: Metadata = { title: 'FinCore | Your financial workspace', description: 'A simple and secure educational wallet simulation.' };
export default function Layout({ children }: {
    children: ReactNode;
}) { return <html lang="en"><body><Providers>{children}</Providers></body></html>; }
