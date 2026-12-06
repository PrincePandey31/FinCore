from decimal import Decimal as D
import pytest
from app.calculations import interest, loan, amortize, fee, summarize
from app.stream_summary import iter_flows


def test_simple_interest():
    assert interest(D('10000'), D('12'), 12, False)['total'] == '11200.00'


def test_compound_interest():
    assert interest(D('10000'), D('12'), 12, True)['total'] == '11268.25'


def test_emi_known_example():
    result = loan(D('100000'), D('12'), 12)
    assert result['emi'] == '8884.88'
    assert D(result['totalPayment']) == D('100000') + D(result['totalInterest'])


def test_zero_rate_and_last_payment():
    rows = list(amortize(D('100'), D('0'), 3))
    assert [r['payment'] for r in rows] == ['33.33','33.33','33.34']
    assert rows[-1]['closing'] == '0.00'


@pytest.mark.parametrize('principal,rate,months', [('100000','12',12),('0.01','100',600),('999999999999.99','100',600),('10','0.000001',600)])
def test_amortization_invariants(principal, rate, months):
    rows = list(amortize(D(principal), D(rate), months))
    assert 1 <= len(rows) <= months
    assert sum(D(r['principal']) for r in rows) == D(principal)
    assert rows[-1]['closing'] == '0.00'
    for i, r in enumerate(rows):
        assert D(r['principal']) > 0
        assert D(r['payment']) == D(r['principal']) + D(r['interest'])
        assert D(r['opening']) - D(r['principal']) == D(r['closing'])
        if i:
            assert rows[i-1]['closing'] == r['opening']


def test_fee_half_up():
    assert fee(D('1.00'), D('0.5'), D('0'))['fee'] == '0.01'
    assert fee(D('500'), D('1.5'), D('2'))['total'] == '509.50'


def test_summary_exact_bigint():
    rows = ({'side': 'CREDIT', 'amountMinor': '9223372036854775807'} for _ in range(3))
    assert summarize(rows)['netMinor'] == '27670116110564327421'


def test_stream_file(tmp_path):
    file = tmp_path / 'data.ndjson'
    file.write_text('{"side":"CREDIT","amountMinor":"100"}\n{"side":"DEBIT","amountMinor":"25"}\n')
    assert summarize(iter_flows(file))['netMinor'] == '75'


def test_stream_invalid(tmp_path):
    file = tmp_path / 'bad.ndjson'
    file.write_text('x' * 1025)
    with pytest.raises(ValueError, match='1024'):
        list(iter_flows(file))
