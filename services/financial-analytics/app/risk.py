from typing import Annotated, Literal
from fastapi import APIRouter
from pydantic import Field, field_validator, model_validator
from .models import StrictModel, Minor

POLICY_VERSION = 'risk-v1'
LARGE_AMOUNT_MINOR = 5_000_000
BURST_COUNT = 5
DAILY_COUNT = 15
MIN_BASELINE = 5
ANOMALY_MULTIPLIER = 4
MAX_MINOR = 9_223_372_036_854_775_807

Count = Annotated[int, Field(strict=True, ge=0, le=2_147_483_647)]


class RiskInput(StrictModel):
    currency: Literal['INR']
    amountMinor: Minor
    priorCount10m: Count
    priorCount24h: Count
    priorCount30d: Count
    recentAmountsMinor: Annotated[list[Minor], Field(max_length=100)]
    recipientSeen: Annotated[bool, Field(strict=True)]

    @field_validator('amountMinor')
    @classmethod
    def amount_limit(cls, value):
        if int(value) > MAX_MINOR:
            raise ValueError('amount exceeds signed bigint')
        return value

    @field_validator('recentAmountsMinor')
    @classmethod
    def history_limit(cls, values):
        if any(int(value) > MAX_MINOR for value in values):
            raise ValueError('history exceeds signed bigint')
        return values

    @model_validator(mode='after')
    def consistent_history(self):
        if not self.priorCount10m <= self.priorCount24h <= self.priorCount30d:
            raise ValueError('inconsistent history counts')
        if len(self.recentAmountsMinor) != min(self.priorCount30d, 100):
            raise ValueError('inconsistent history sample')
        if self.recipientSeen and not self.priorCount30d:
            raise ValueError('inconsistent recipient history')
        return self


def classify(score: int) -> str:
    if score >= 80:
        return 'CRITICAL'
    if score >= 60:
        return 'HIGH'
    if score >= 30:
        return 'MEDIUM'
    return 'LOW'


def score_risk(body: RiskInput) -> dict:
    amount = int(body.amountMinor)
    history = sorted(map(int, body.recentAmountsMinor))
    reasons = []
    if body.priorCount10m + 1 >= BURST_COUNT:
        reasons.append({'code': 'BURST_VELOCITY', 'points': 30})
    if body.priorCount24h + 1 >= DAILY_COUNT:
        reasons.append({'code': 'DAILY_VELOCITY', 'points': 20})
    if amount >= LARGE_AMOUNT_MINOR:
        reasons.append({'code': 'LARGE_AMOUNT', 'points': 30})
    if len(history) >= MIN_BASELINE:
        middle = len(history) // 2
        median_twice = (history[middle] * 2 if len(history) % 2
                        else history[middle - 1] + history[middle])
        if amount * 2 >= ANOMALY_MULTIPLIER * median_twice:
            reasons.append({'code': 'AMOUNT_ANOMALY', 'points': 35})
    if not body.recipientSeen:
        reasons.append({'code': 'NEW_RECIPIENT', 'points': 15})
    score = min(100, sum(reason['points'] for reason in reasons))
    return {'policyVersion': POLICY_VERSION, 'score': score,
            'level': classify(score), 'reasons': reasons,
            'baselineReady': len(history) >= MIN_BASELINE}


risk_router = APIRouter()


@risk_router.post('/v1/risk/score')
def calculate_risk(body: RiskInput):
    return {'success': True, 'data': score_risk(body)}
