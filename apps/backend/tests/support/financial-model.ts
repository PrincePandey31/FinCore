export function seededRandom(seed: number) {
  if (!Number.isSafeInteger(seed) || seed < 1 || seed > 0xffffffff) throw new Error('Seed must be a positive uint32');
  let state = seed >>> 0;
  return (max: number) => {
    if (!Number.isSafeInteger(max) || max < 1 || max > 0xffffffff) throw new Error('Invalid random bound');
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % max;
  };
}

type Reservation = { source: number; destination: number; amount: bigint; state: 'PENDING' | 'SETTLED' | 'FAILED' | 'REFUNDED' };

export class FinancialModel {
  private balances: bigint[];
  private reservations = new Map<string, Reservation>();
  readonly openingTotal: bigint;

  constructor(opening: bigint[]) {
    if (opening.length < 2 || opening.some(value => value < 0n)) throw new Error('Invalid opening balances');
    this.balances = [...opening];
    this.openingTotal = opening.reduce((sum, value) => sum + value, 0n);
  }

  private checkIndex(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= this.balances.length) throw new Error('Unknown wallet');
  }

  snapshot(index: number) {
    this.checkIndex(index);
    const reserved = [...this.reservations.values()].reduce((sum, p) => sum + (p.source === index && p.state === 'PENDING' ? p.amount : 0n), 0n);
    return { ledger: this.balances[index], reserved, available: this.balances[index] - reserved };
  }

  private valid(source: number, destination: number, amount: bigint) {
    this.checkIndex(source);
    this.checkIndex(destination);
    if (source === destination || amount <= 0n) throw new Error('Invalid payment');
    if (this.snapshot(source).available < amount) throw new Error('Insufficient available funds');
  }

  transfer(source: number, destination: number, amount: bigint) {
    this.valid(source, destination, amount);
    this.balances[source] -= amount;
    this.balances[destination] += amount;
  }

  reserve(id: string, source: number, destination: number, amount: bigint) {
    const prior = this.reservations.get(id);
    if (prior) {
      if (prior.source !== source || prior.destination !== destination || prior.amount !== amount) throw new Error('Conflicting intent');
      return;
    }
    this.valid(source, destination, amount);
    this.reservations.set(id, { source, destination, amount, state: 'PENDING' });
  }

  complete(id: string, outcome: 'SETTLED' | 'FAILED') {
    const payment = this.reservations.get(id);
    if (!payment) throw new Error('Unknown payment');
    if (payment.state === outcome) return;
    if (payment.state !== 'PENDING') throw new Error('Conflicting outcome');
    if (outcome === 'SETTLED') {
      this.balances[payment.source] -= payment.amount;
      this.balances[payment.destination] += payment.amount;
    }
    payment.state = outcome;
  }

  refund(id: string) {
    const payment = this.reservations.get(id);
    if (!payment) throw new Error('Unknown payment');
    if (payment.state === 'REFUNDED') return;
    if (payment.state !== 'SETTLED') throw new Error('Payment not settled');
    this.transfer(payment.destination, payment.source, payment.amount);
    payment.state = 'REFUNDED';
  }

  assertInvariant() {
    const snapshots = this.balances.map((_, i) => this.snapshot(i));
    if (snapshots.some(x => x.ledger < 0n || x.reserved < 0n || x.available < 0n)) throw new Error('Negative balance');
    if (this.balances.reduce((sum, amount) => sum + amount, 0n) !== this.openingTotal) throw new Error('Funds not conserved');
  }
}
