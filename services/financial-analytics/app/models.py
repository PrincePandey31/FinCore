from decimal import Decimal
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

Money = Annotated[str, StringConstraints(strict=True, pattern=r'^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$', max_length=15)]
Rate = Annotated[str, StringConstraints(strict=True, pattern=r'^(0|[1-9][0-9]{0,2})(\.[0-9]{1,6})?$', max_length=10)]
Months = Annotated[int, Field(strict=True, ge=1, le=600)]
Minor = Annotated[str, StringConstraints(strict=True, pattern=r'^[1-9][0-9]{0,18}$', max_length=19)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid')


class LoanInput(StrictModel):
    currency: Literal['INR'] = 'INR'
    principal: Money
    annualRate: Rate
    months: Months

    @field_validator('principal')
    @classmethod
    def positive(cls, value: str) -> str:
        if Decimal(value) <= 0:
            raise ValueError('principal must be positive')
        return value

    @field_validator('annualRate')
    @classmethod
    def bounded_rate(cls, value: str) -> str:
        if Decimal(value) > 100:
            raise ValueError('annualRate must not exceed 100 percent')
        return value

    def args(self):
        return Decimal(self.principal), Decimal(self.annualRate), self.months


class InterestInput(LoanInput):
    method: Literal['simple', 'monthly_compound']


class FeeInput(StrictModel):
    currency: Literal['INR'] = 'INR'
    amount: Money
    rate: Rate
    flat: Money = '0.00'

    @field_validator('rate')
    @classmethod
    def bounded_rate(cls, value: str) -> str:
        if Decimal(value) > 100:
            raise ValueError('rate must not exceed 100 percent')
        return value


class FlowInput(StrictModel):
    side: Literal['CREDIT', 'DEBIT']
    amountMinor: Minor

    @field_validator('amountMinor')
    @classmethod
    def bigint_limit(cls, value: str) -> str:
        if int(value) > 9223372036854775807:
            raise ValueError('amount exceeds signed bigint')
        return value


class SummaryInput(StrictModel):
    currency: Literal['INR'] = 'INR'
    records: Annotated[list[FlowInput], Field(max_length=500)]
