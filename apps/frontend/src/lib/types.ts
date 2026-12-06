export type Identity = {
    id: string;
    email: string;
    role: string;
    customerId: string | null;
    sessionId: string;
};
export type Challenge = {
    challengeId: string;
    expiresAt: string;
    simulationCode?: string;
};
export type Profile = {
    id: string;
    name: string;
    email: string;
    createdAt: string;
};
export type Wallet = {
    id: string;
    currency: string;
    createdAt: string;
};
export type Balance = {
    walletId: string;
    currency: string;
    ledgerBalanceMinor: string;
    reservedBalanceMinor: string;
    availableBalanceMinor: string;
};
export type Beneficiary = {
    id: string;
    walletId: string;
    label: string;
};
export type Entry = {
    transactionId: string;
    reference: string;
    createdAt: string;
    netMinor: string;
    debitMinor: string;
    creditMinor: string;
    reversalOfId: string | null;
};
export type Assessment = {
    id: string;
    transactionId: string;
    score: number;
    level: string;
    policyVersion: string;
    reasons: {
        code: string;
        points: number;
    }[];
    features: {
        amountMinor: string;
        priorCount10m: number;
        priorCount24h: number;
        priorCount30d: number;
        recipientSeen: boolean;
    };
    createdAt: string;
    baselineReady: boolean;
};
export type Alert = {
    id: string;
    createdAt: string;
    assessment: Assessment;
};
