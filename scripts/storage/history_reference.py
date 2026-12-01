"""Pure offline validation shared by route-reference and hybrid comparison."""
import re
from decimal import Decimal
from expense_parquet import check

CONFIG={"autoinstall_known_extensions":"false","autoload_known_extensions":"false","threads":"1","memory_limit":"128MB"}
MAX_ROWS=50000
GROUP_MONEY=re.compile(r"-?\d{1,24}(?:\.\d{1,2})?")
OWNER=re.compile(r"[0-9]{1,10}")
MONTH=re.compile(r"202[3-6]-(?:0[1-9]|1[0-2])")

def reference_groups(rows):
    check(isinstance(rows,list) and len(rows)<=MAX_ROWS,"invalid reference count")
    result,seen=[],set()
    for row in rows:
        check(isinstance(row,dict) and set(row)=={"owner","month","amount","pending"},"invalid reference row")
        owner,month,pending,amount=row["owner"],row["month"],row["pending"],row["amount"]
        check(isinstance(owner,str) and OWNER.fullmatch(owner) and isinstance(month,str) and MONTH.fullmatch(month)
              and type(pending) is int and 0<=pending<=MAX_ROWS and (owner,month) not in seen,"invalid reference scope")
        check(amount is None or isinstance(amount,str) and GROUP_MONEY.fullmatch(amount),"invalid reference amount")
        seen.add((owner,month))
        result.append((owner,month,None if amount is None else Decimal(amount),pending))
    return sorted(result,key=lambda r:(r[0],r[1]))
