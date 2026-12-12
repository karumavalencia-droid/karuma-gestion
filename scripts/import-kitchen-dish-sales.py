"""Import a RestoSuite daily store and item breakdown. Requires openpyxl.

With --apply, reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
from the environment. Without --apply, prints the validated daily snapshots.
"""
import argparse
import json
import os
from collections import defaultdict
from datetime import datetime
from decimal import Decimal
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from openpyxl import load_workbook


def snapshots(path, location):
    workbook = load_workbook(path, read_only=True, data_only=True)
    daily = defaultdict(list)
    totals = [Decimal(0), Decimal(0)]
    try:
        rows = iter(workbook.active.values)
        header = next(rows)
        expected = {1: "营业日期", 2: "门店名称", 4: "菜品小类", 6: "菜品名称", 7: "规格", 9: "销售数量", 12: "退菜数量"}
        if any(header[column] != title for column, title in expected.items()):
            raise ValueError("Use the Chinese RestoSuite report 菜品汇总表 → 营业日期门店汇总.")
        for row in rows:
            if row[0] == "总计":
                if totals != [Decimal(str(row[9])), Decimal(str(row[12]))]:
                    raise ValueError("Report totals do not match the detail rows.")
                break
            if row[0] != "EUR" or row[2] != "Karuma Sushi" or not row[6]:
                raise ValueError("The report must contain only Karuma Sushi dish rows.")
            day = datetime.strptime(row[1], "%d/%m/%Y").date().isoformat()
            units, returns = (Decimal(str(row[index])) for index in (9, 12))
            if not all(amount.is_finite() and amount == int(amount) and amount >= 0 for amount in (units, returns)):
                raise ValueError(f"Invalid quantities on {day}.")
            totals[0] += units
            totals[1] += returns
            daily[day].append({
                "name": str(row[6]).strip(),
                "variant": str(row[7] or "").strip(),
                "category": str(row[4] or "").strip(),
                "units": int(units),
            })
        else:
            raise ValueError("Report totals are missing.")
    finally:
        workbook.close()
    if not daily:
        raise ValueError("No complete business days in the report.")
    return [
        {"location_id": location, "business_date": day, "dishes": daily[day]}
        for day in sorted(daily)
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    data = snapshots(args.report, os.environ.get("SALES_DEFAULT_LOCATION_ID", "karuma-valencia"))
    payload = json.dumps(data, ensure_ascii=False)
    if not args.apply:
        print(payload)
        return
    base_url = os.environ["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    if urlparse(base_url).scheme != "https":
        raise ValueError("Use an HTTPS Supabase project URL.")
    request = Request(
        base_url + "/rest/v1/kitchen_dish_sales?on_conflict=location_id,business_date",
        data=payload.encode("utf-8"),
        headers={
            "apikey": key,
            "Authorization": "Bearer " + key,
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
        method="POST",
    )
    with urlopen(request, timeout=30):
        print(f"Imported {len(data)} days ({data[0]['business_date']}–{data[-1]['business_date']}).")


if __name__ == "__main__":
    main()
