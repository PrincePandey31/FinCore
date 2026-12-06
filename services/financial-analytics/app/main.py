import json
from decimal import Decimal
from fastapi import FastAPI, Request
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel
from .calculations import interest, loan, amortize, fee, summarize
from .models import InterestInput, LoanInput, FeeInput, SummaryInput

app = FastAPI(title='FinCore Financial Analytics', version='0.7.0')


class Health(BaseModel):
    status: str
    service: str
    mode: str


@app.get('/health', response_model=Health)
def health():
    return Health(status='healthy', service='fincore-analytics', mode='simulation')


@app.get('/ready')
def ready():
    return {'status': 'ready', 'scope': 'process-only', 'dependencies': []}


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, _exc: RequestValidationError):
    # Do not echo arbitrary input values or stack traces.
    return JSONResponse(status_code=422, content={'success': False, 'error': {'code': 'INVALID_INPUT', 'message': 'Invalid financial calculation input'}})


def success(data: dict):
    return {'success': True, 'data': data}


@app.post('/v1/interest')
def calculate_interest(body: InterestInput):
    return success(interest(*body.args(), compound=body.method == 'monthly_compound'))


@app.post('/v1/emi')
def calculate_emi(body: LoanInput):
    return success(loan(*body.args()))


@app.post('/v1/amortization')
def calculate_schedule(body: LoanInput):
    def rows():
        for row in amortize(*body.args()):
            yield json.dumps(row, separators=(',', ':')) + '\n'
    return StreamingResponse(rows(), media_type='application/x-ndjson', headers={'Cache-Control': 'no-store'})


@app.post('/v1/fee')
def calculate_fee(body: FeeInput):
    return success(fee(Decimal(body.amount), Decimal(body.rate), Decimal(body.flat)))


@app.post('/v1/summary')
def calculate_summary(body: SummaryInput):
    return success(summarize(record.model_dump() for record in body.records))


from .risk import risk_router

app.include_router(risk_router)
