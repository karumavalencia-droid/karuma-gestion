"""Owner import: RestoSuite Informe detallado de facturación. Defaults to dry run.
Run with server credentials in environment and openpyxl installed. No guest PII.
"""
import argparse, datetime as dt, json, os, re, urllib.request, collections
from decimal import Decimal
import openpyxl

def cents(n):
    v=Decimal(str(n))*100
    if not v.is_finite() or v!=int(v): raise ValueError("Non-cent amount")
    return int(v)

def request(path, rows=None):
    key=os.environ['SUPABASE_SERVICE_ROLE_KEY']
    base=os.environ['NEXT_PUBLIC_SUPABASE_URL']
    if base.rstrip('/')!='https://aiwbdjeuvcvkuyoxgomr.supabase.co': raise ValueError("Unexpected project")
    headers={'Authorization':'Bearer '+key,'apikey':key,'Content-Type':'application/json','Prefer':'resolution=ignore-duplicates,return=minimal'}
    with urllib.request.urlopen(urllib.request.Request(base+'/rest/v1/'+path,headers=headers,data=None if rows is None else json.dumps(rows).encode()),timeout=45) as res:
        return json.loads(res.read() or '[]')

def read(path):
    book=openpyxl.load_workbook(path,read_only=True,data_only=True)
    stream=iter(book.active.values)
    headers=next(stream)
    records={}; totals=collections.Counter(); guests=collections.Counter(); end=False
    for row in stream:
        r=dict(zip(headers,row))
        if end: raise ValueError("Rows after total")
        if row[0]=='Total':
            end=True
            if cents(r['Ventas netas'])!=sum(totals.values()) or r['Número de comensales']!=sum(guests.values()): raise ValueError("Total mismatch")
            continue
        if row[0]!='EUR' or r['Nombre de la tienda']!='Karuma Sushi' or str(r['Código de tienda'])!='LC10001': raise ValueError("Unexpected restaurant")
        day=dt.datetime.strptime(r['Fecha de negocio'],'%d/%m/%Y').date().isoformat()
        ticket=r['Número de pedido del POS']
        if not isinstance(ticket,str) or not re.fullmatch('[0-9]{26}',ticket) or ticket in records: raise ValueError("Invalid POS key")
        opened=dt.datetime.strptime(r['Hora de apertura'],'%d/%m/%Y %H:%M:%S').isoformat()
        table=str(r['Nombre de la mesa'])
        amount=cents(r['Ventas netas']); n=int(r['Número de comensales'])
        totals[day]+=amount; guests[day]+=n
        records[ticket]=dict(day=day,ticket=ticket,opened=opened,table_no=int(table) if table.isdigit() and r['Opciones de comedor']=='Comer en la tienda' else None,guests=n,cents=amount)
    if not end or not records: raise ValueError("Missing summary")
    return records,totals,guests

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("xlsx"); parser.add_argument("--apply",action="store_true")
    args=parser.parse_args()
    records,totals,guests=read(args.xlsx)
    def existing():
        result={}
        for d in totals:
            rows=request('channel_receipts?select=day,ticket,opened,table_no,guests,cents&day=eq.'+d)
            for row in rows:
                if records.get(row['ticket'])!=row: raise ValueError("Stored ticket conflict "+d)
                result[row['ticket']]=row
        return result
    sales=request('sales_daily?select=business_date,customers,net_sales&location_id=eq.karuma-valencia&business_date=gte.'+min(totals)+'&business_date=lte.'+max(totals))
    if {r['business_date']:(cents(r['net_sales']),r['customers']) for r in sales}!={d:(totals[d],guests[d]) for d in totals}: raise ValueError("Daily POS mismatch")
    old=existing()
    print(len(records),'tickets;',len(old),'already imported;',len(totals),'days;',sum(totals.values()),'cents')
    if args.apply and old!=records:
        request('channel_receipts?on_conflict=ticket',list(records.values()))
        if existing()!=records: raise ValueError("Readback mismatch")
        print('Readback OK')
if __name__=='__main__': main()
