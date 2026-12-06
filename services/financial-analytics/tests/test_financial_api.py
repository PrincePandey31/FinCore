import json
import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)
loan = {'principal': '100000', 'annualRate': '12', 'months': 12}


def test_interest_endpoint():
    r = client.post('/v1/interest', json={**loan, 'method': 'simple'})
    assert r.status_code == 200 and r.json()['data']['interest'] == '12000.00'


def test_emi_endpoint():
    assert client.post('/v1/emi', json=loan).json()['data']['emi'] == '8884.88'


def test_stream_ndjson():
    with client.stream('POST', '/v1/amortization', json=loan) as r:
        assert r.status_code == 200
        assert r.headers['content-type'].startswith('application/x-ndjson')
        rows = [json.loads(line) for line in r.iter_lines()]
    assert len(rows) == 12 and rows[-1]['closing'] == '0.00'


def test_fee_endpoint():
    assert client.post('/v1/fee', json={'amount':'500','rate':'1.5','flat':'2'}).json()['data']['fee'] == '9.50'


def test_summary_endpoint():
    r = client.post('/v1/summary', json={'records':[{'side':'CREDIT','amountMinor':'100'}, {'side':'DEBIT','amountMinor':'12'}]})
    assert r.json()['data']['netMinor'] == '88'


@pytest.mark.parametrize('changes',[{'principal':100}, {'principal':'NaN'}, {'principal':'0'}, {'principal':'1e3'}, {'principal':'1.001'}, {'annualRate':'101'}, {'months':True}, {'months':601}, {'currency':'USD'}, {'unexpected':'value'}])
def test_invalid_loan(changes):
    r = client.post('/v1/emi', json={**loan, **changes})
    assert r.status_code == 422 and r.json()['error']['code'] == 'INVALID_INPUT'


@pytest.mark.parametrize('amount',['0','-1','9223372036854775808',1])
def test_invalid_summary(amount):
    assert client.post('/v1/summary', json={'records':[{'side':'CREDIT','amountMinor':amount}]}).status_code == 422


def test_summary_limit():
    assert client.post('/v1/summary', json={'records':[{'side':'CREDIT','amountMinor':'1'}]*501}).status_code == 422
