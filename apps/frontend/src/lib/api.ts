export type Tokens = {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
};
export type Envelope<T> = {
    success: true;
    data: T;
    page?: {
        limit: number;
        nextCursor: string | null;
    };
    replayed?: boolean;
};
export type Options = {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    key?: string;
    anonymous?: boolean;
    stream?: boolean;
};
export class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
    }
}
export function apiBase(value: string) {
    const url = new URL(value === "same-origin" ? (typeof window === "undefined" ? "http://localhost:8080" : window.location.origin) : value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/')
        throw new Error('API URL must be an HTTP(S) origin');
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
        throw new Error('Remote API requires HTTPS');
    return url.origin;
}
export class ApiClient {
    private tokens: Tokens | null = null;
    private expires = 0;
    private generation = 0;
    private refreshing: Promise<void> | null = null;
    private base: string;
    private transport: typeof fetch;
    private onExpired: () => void;
    constructor(base: string, transport: typeof fetch = fetch, onExpired = () => { }) {
        this.base = apiBase(base);
        this.transport = transport.bind(globalThis);
        this.onExpired = onExpired;
    }
    setSession(tokens: Tokens) {
        if (!tokens.accessToken || !tokens.refreshToken || !Number.isFinite(tokens.expiresIn) || tokens.expiresIn <= 0)
            throw new Error('Invalid session response');
        this.generation++;
        this.tokens = tokens;
        this.expires = Date.now() + tokens.expiresIn * 1000;
    }
    clear() { this.generation++; this.tokens = null; this.expires = 0; this.refreshing = null; }
    private expire() { this.clear(); this.onExpired(); }
    private async send(path: string, options: Options, token?: string) {
        if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\'))
            throw new Error('Invalid API path');
        const headers: Record<string, string> = { Accept: options.stream ? 'application/x-ndjson' : 'application/json' };
        if (token)
            headers.Authorization = `Bearer ${token}`;
        if (options.body !== undefined)
            headers['Content-Type'] = 'application/json';
        if (options.key)
            headers['Idempotency-Key'] = options.key;
        let response: Response;
        try {
            response = await this.transport(`${this.base}/api/v1${path}`, { method: options.method ?? 'GET', headers, body: options.body === undefined ? undefined : JSON.stringify(options.body), cache: 'no-store', credentials: typeof window !== "undefined" && this.base === window.location.origin ? "same-origin" : "omit", redirect: 'error', signal: AbortSignal.timeout(45000) });
        }
        catch {
            throw new ApiError(0, 'NETWORK', 'Unable to confirm the response. Check that FinCore services are running.');
        }
        if (!response.ok) {
            const data = await response.json().catch(() => null);
            throw new ApiError(response.status, data?.error?.code ?? 'HTTP_ERROR', data?.error?.message ?? `Request failed (${response.status})`);
        }
        if (response.status === 204)
            return undefined;
        if (options.stream) {
            if (!response.headers.get('content-type')?.includes('application/x-ndjson'))
                throw new ApiError(502, 'INVALID_RESPONSE', 'Unexpected schedule response');
            const rows = (await response.text()).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
            if (!rows.length || rows.length > 600 || rows[rows.length - 1]?.closing !== '0.00')
                throw new ApiError(502, 'INCOMPLETE_SCHEDULE', 'Incomplete repayment schedule. Please retry.');
            return rows;
        }
        const data = await response.json();
        if (data?.success !== true || !('data' in data))
            throw new ApiError(502, 'INVALID_RESPONSE', 'Unexpected API response');
        return data;
    }
    private async ensureSession() {
        if (!this.tokens)
            throw new ApiError(401, 'SESSION_REQUIRED', 'Please sign in.');
        if (Date.now() + 15000 < this.expires)
            return;
        if (!this.refreshing) {
            const generation = this.generation, refreshToken = this.tokens.refreshToken;
            const flight = (async () => {
                try {
                    const result = await this.send('/auth/refresh', { method: 'POST', body: { refreshToken } }) as Envelope<Tokens>;
                    if (generation !== this.generation)
                        throw new ApiError(401, 'SESSION_CHANGED', 'Session changed');
                    if (!result.data.accessToken || !result.data.refreshToken || !Number.isFinite(result.data.expiresIn) || result.data.expiresIn <= 0)
                        throw new Error("Invalid session response");
                    this.tokens = result.data;
                    this.expires = Date.now() + result.data.expiresIn * 1000;
                }
                catch (error) {
                    if (generation === this.generation)
                        this.expire();
                    throw error;
                }
            })();
            this.refreshing = flight;
            void flight.finally(() => { if (this.refreshing === flight)
                this.refreshing = null; }).catch(() => { });
        }
        await this.refreshing;
    }
    async request<T>(path: string, options: Options = {}): Promise<T> {
        if (!options.anonymous)
            await this.ensureSession();
        const generation = this.generation;
        try {
            const result = await this.send(path, options, options.anonymous ? undefined : this.tokens?.accessToken);
            if (!options.anonymous && generation !== this.generation)
                throw new ApiError(401, 'SESSION_CHANGED', 'Session changed');
            return result as T;
        }
        catch (error) {
            if (!options.anonymous && generation === this.generation && error instanceof ApiError && error.status === 401 && options.method !== 'POST')
                this.expire();
            throw error;
        }
    }
    get<T>(path: string) { return this.request<Envelope<T>>(path); }
    post<T>(path: string, body?: unknown, anonymous = false, key?: string) { return this.request<Envelope<T>>(path, { method: 'POST', body, anonymous, key }); }
    async logout() { try {
        await this.request<void>('/auth/logout', { method: 'POST' });
    }
    finally {
        this.clear();
    } }
}
