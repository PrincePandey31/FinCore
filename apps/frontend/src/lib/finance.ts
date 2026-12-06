export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function toMinor(value: string) {
    const text = value.trim();
    if (!/^(0|[1-9]\d{0,16})(\.\d{1,2})?$/.test(text))
        throw new Error('Enter an amount in rupees with at most two decimal places.');
    const [whole, fraction = ''] = text.split('.');
    const amount = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
    if (amount <= BigInt(0) || amount > BigInt('9223372036854775807'))
        throw new Error('Enter a positive amount within the supported range.');
    return amount.toString();
}
export function formatMinor(value: string) {
    const n = BigInt(value), absolute = n < BigInt(0) ? -n : n;
    return `${n < BigInt(0) ? '−' : ''}₹${(absolute / BigInt(100)).toLocaleString('en-IN')}.${(absolute % BigInt(100)).toString().padStart(2, '0')}`;
}
export function makeIntent(source: string, destination: string, amount: string, intentId: string) {
    if (![source, destination, intentId].every(v => uuidPattern.test(v)))
        throw new Error('Enter valid wallet identifiers.');
    if (source.toLowerCase() === destination.toLowerCase())
        throw new Error('Choose a different recipient wallet.');
    return { sourceWalletId: source.toLowerCase(), destinationWalletId: destination.toLowerCase(), amountMinor: toMinor(amount), currency: 'INR', intentId: intentId.toLowerCase() };
}
export function riskAccess(role: string) { return ['OPERATIONS_ANALYST', 'PLATFORM_ADMIN'].includes(role); }
export function pagePath(path: string, cursor?: string | null, extras: Record<string, string> = {}) {
    const params = new URLSearchParams({ limit: '20', ...extras });
    if (cursor)
        params.set('cursor', cursor);
    return `${path}?${params}`;
}
export function transactionLabel(reference: string, netMinor: string) {
    if (reference.startsWith('refund:v1:'))
        return BigInt(netMinor) < 0n ? 'Refund sent' : 'Refund received';
    if (reference.startsWith('demo-funding:') || reference.startsWith('seed:'))
        return 'Demo funding';
    return BigInt(netMinor) < BigInt(0) ? 'Money sent' : 'Money received';
}
