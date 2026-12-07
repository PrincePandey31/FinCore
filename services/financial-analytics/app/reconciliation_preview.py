"""Independent synthetic statement comparison; no ledger mutations."""
from decimal import Decimal, localcontext
import re


def _money(value: str) -> Decimal:
    if not isinstance(value, str) or not re.fullmatch(r"(?:0|[1-9][0-9]{0,15})\.[0-9]{2}", value):
        raise ValueError("Expected nonnegative INR decimal string with two places")
    return Decimal(value)


def reconcile(local: list[dict], provider: list[dict]) -> dict:
    def index(rows):
        if not isinstance(rows, list) or len(rows) > 1000:
            raise ValueError("At most 1000 rows per statement")
        out = {}
        for row in rows:
            if not isinstance(row, dict) or set(row) != {"reference", "amount", "state"}:
                raise ValueError("Invalid statement row")
            ref = row["reference"]
            if not isinstance(ref, str) or not re.fullmatch(r"[A-Za-z0-9:_-]{1,100}", ref) or ref in out:
                raise ValueError("Invalid or duplicate reference")
            if row["state"] not in {"SETTLED", "FAILED", "PENDING"}:
                raise ValueError("Invalid state")
            out[ref] = (_money(row["amount"]), row["state"])
        return out
    a, b = index(local), index(provider)
    issues = []
    with localcontext() as ctx:
        ctx.prec = 32
        for ref in sorted(a.keys() | b.keys()):
            codes = []
            if ref not in a: codes.append("MISSING_LOCAL")
            elif ref not in b: codes.append("MISSING_PROVIDER")
            else:
                if a[ref][0] != b[ref][0]: codes.append("AMOUNT_MISMATCH")
                if a[ref][1] != b[ref][1]: codes.append("STATE_MISMATCH")
            if codes: issues.append({"reference": ref, "issues": codes})
        total = lambda rows: sum((v for v, state in rows.values() if state == "SETTLED"), Decimal("0.00"))
        return {"localSettled": str(total(a)), "providerSettled": str(total(b)), "difference": str(total(a)-total(b)), "issues": issues}
