import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from app.main import app
from app.risk import RiskInput, classify, score_risk


def example(**changes):
    data = dict(currency='INR', amountMinor='10000', priorCount10m=0,
                priorCount24h=0, priorCount30d=5,
                recentAmountsMinor=['10000'] * 5, recipientSeen=True)
    data.update(changes)
    return data


def result(**changes):
    return score_risk(RiskInput(**example(**changes)))


def test_normal_transfer():
    assert result() == dict(policyVersion='risk-v1', score=0, level='LOW',
                            reasons=[], baselineReady=True)


def test_new_recipient_without_history():
    scored = result(priorCount30d=0, recentAmountsMinor=[], recipientSeen=False)
    assert scored['score'] == 15 and not scored['baselineReady']


def test_burst_boundary():
    assert result(priorCount10m=3, priorCount24h=3)['score'] == 0
    assert result(priorCount10m=4, priorCount24h=4)['score'] == 30


def test_daily_boundary():
    data = dict(priorCount30d=15, recentAmountsMinor=['10000'] * 15)
    assert result(priorCount24h=13, **data)['score'] == 0
    assert result(priorCount24h=14, **data)['score'] == 20


def test_amount_anomaly():
    assert result(amountMinor='39999')['score'] == 0
    assert result(amountMinor='40000')['score'] == 35


def test_even_median_is_exact():
    history = ['1', '2', '3', '4', '5', '6']
    data = dict(priorCount30d=6, recentAmountsMinor=history)
    assert result(amountMinor='13', **data)['score'] == 0
    assert result(amountMinor='14', **data)['score'] == 35


def test_large_value():
    data = dict(priorCount30d=0, recentAmountsMinor=[], recipientSeen=False)
    assert result(amountMinor='5000000', **data)['score'] == 45


def test_critical_score_is_capped():
    scored = result(amountMinor='5000000', priorCount10m=4,
                    priorCount24h=14, priorCount30d=15,
                    recentAmountsMinor=['10000'] * 15, recipientSeen=False)
    assert scored['score'] == 100 and scored['level'] == 'CRITICAL'
    assert len(scored['reasons']) == 5


@pytest.mark.parametrize('score,level', [(0,'LOW'),(29,'LOW'),(30,'MEDIUM'),
                                       (59,'MEDIUM'),(60,'HIGH'),(79,'HIGH'),
                                       (80,'CRITICAL'),(100,'CRITICAL')])
def test_level_boundaries(score, level):
    assert classify(score) == level


@pytest.mark.parametrize('change', [dict(amountMinor=100), dict(amountMinor='0'),
    dict(amountMinor='9223372036854775808'), dict(priorCount10m=6),
    dict(recentAmountsMinor=['1']), dict(recipientSeen='true'), dict(currency='USD'),
    dict(recentAmountsMinor=['9223372036854775808'] * 5)])
def test_invalid_features(change):
    with pytest.raises(ValidationError):
        RiskInput(**example(**change))


def test_http_contract():
    client = TestClient(app)
    response = client.post('/v1/risk/score', json=example())
    assert response.status_code == 200
    assert response.json()['data'] == result()
    assert client.post('/v1/risk/score', json=example(amountMinor='1.5')).status_code == 422


def test_large_integer_precision():
    scored = result(amountMinor='9223372036854775807',
                    recentAmountsMinor=['9223372036854775807'] * 5)
    assert scored['score'] == 30
