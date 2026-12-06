"""Exact-decimal, INR-only educational estimates. No ledger writes."""
from decimal import Decimal, ROUND_HALF_UP, localcontext
from collections.abc import Iterator, Iterable
from typing import TypedDict

CENT = Decimal('0.01')
ZERO = Decimal('0.00')


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def text(value: Decimal) -> str:
    return format(money(value), '.2f')


def interest(principal: Decimal, annual_rate: Decimal, months: int, compound: bool) -> dict:
    with localcontext() as ctx:
        ctx.prec = 60
        monthly = annual_rate / Decimal(1200)
        raw = principal * ((1 + monthly) ** months - 1) if compound else principal * monthly * months
        earned = money(raw)
        return {'currency': 'INR', 'method': 'monthly_compound' if compound else 'simple',
                'principal': text(principal), 'interest': text(earned), 'total': text(principal + earned)}


def installment(principal: Decimal, annual_rate: Decimal, months: int) -> Decimal:
    with localcontext() as ctx:
        ctx.prec = 60
        r = annual_rate / Decimal(1200)
        raw = principal / months if not r else principal * r / (1 - (1 + r) ** (-months))
        # A paise is the smallest payable unit. Ensure each nonfinal payment reduces principal.
        return max(CENT, money(raw), money(principal * r) + CENT)


def amortize(principal: Decimal, annual_rate: Decimal, months: int) -> Iterator[dict]:
    payment = installment(principal, annual_rate, months)
    balance = principal
    for month in range(1, months + 1):
        with localcontext() as ctx:
            ctx.prec = 60
            charge = money(balance * annual_rate / Decimal(1200))
            # Last payment clears any residual from rounding; tiny loans may repay early.
            paid = balance + charge if month == months else min(payment, balance + charge)
            repaid = paid - charge
            closing = balance - repaid
            row = {'month': month, 'opening': text(balance), 'payment': text(paid),
                   'interest': text(charge), 'principal': text(repaid), 'closing': text(closing)}
        yield row
        balance = closing
        if not balance:
            break


def loan(principal: Decimal, annual_rate: Decimal, months: int) -> dict:
    with localcontext() as ctx:
        ctx.prec = 60
        total, charges = ZERO, ZERO
        count = 0
        for row in amortize(principal, annual_rate, months):
            total += Decimal(row['payment'])
            charges += Decimal(row['interest'])
            count += 1
        return {'currency': 'INR', 'principal': text(principal),
                'emi': text(installment(principal, annual_rate, months)), 'requestedMonths': months,
                'actualMonths': count, 'lastPayment': row['payment'], 'totalInterest': text(charges),
                'totalPayment': text(total)}


def fee(amount: Decimal, rate: Decimal, flat: Decimal) -> dict:
    with localcontext() as ctx:
        ctx.prec = 60
        charge = money(amount * rate / 100 + flat)
        return {'currency': 'INR', 'amount': text(amount), 'fee': text(charge), 'total': text(amount + charge)}


class Flow(TypedDict):
    side: str
    amountMinor: str


def summarize(records: Iterable[Flow]) -> dict:
    """Constant-size state; input represents a customer wallet liability, not an entire ledger."""
    credits = debits = count = 0
    for record in records:
        amount = int(record['amountMinor'])
        if record['side'] == 'CREDIT':
            credits += amount
        elif record['side'] == 'DEBIT':
            debits += amount
        else:
            raise ValueError('Invalid side')
        count += 1
    return {'currency': 'INR', 'count': count, 'creditMinor': str(credits),
            'debitMinor': str(debits), 'netMinor': str(credits - debits), 'source': 'provided_records'}
