import pytest
from app.reconciliation_preview import reconcile

def row(amount="10.01", state="SETTLED", reference="sim:1"):
    return {"reference":reference,"amount":amount,"state":state}

def test_exact_difference():
    r=reconcile([row("9007199254740993.01")],[row("9007199254740993.00")]);assert r["difference"]=="0.01";assert r["issues"][0]["issues"]==["AMOUNT_MISMATCH"]
def test_missing_and_state():
    r=reconcile([row(),row(reference="x")],[row(state="FAILED")]);assert r["issues"]==[{"reference":"sim:1","issues":["STATE_MISMATCH"]},{"reference":"x","issues":["MISSING_PROVIDER"]}]
@pytest.mark.parametrize("bad", ["1.1","1e2","-1.00",1.0])
def test_bad_amount(bad):
    with pytest.raises(ValueError): reconcile([row(bad)],[])
def test_duplicate():
    with pytest.raises(ValueError): reconcile([row(),row()],[])
def test_empty():
    assert reconcile([],[])["difference"]=="0.00"
