// Node 20+. Run with YYYY-MM-DD and optional normalized batch JSON path.
// Without a path, check the day and exit nonzero on any pending issue.
import {readFile} from 'node:fs/promises'
const [day,file]=process.argv.slice(2)
if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'2026-05-01'||new Date(day).toISOString().slice(0,10)!==day) throw Error('Invalid business day')
const key=process.env.KARUMA_PREVIEW_SERVICE_KEY
if(!key) throw Error('Missing preview key')
const body={p_day:day}
if(file){
 const {shop,sales,dishes,receipts}=JSON.parse(await readFile(file,'utf8'))
 if(shop!=='300401626'||!sales||!dishes?.length||!receipts?.length) throw Error('Incomplete batch')
 Object.assign(body,{shop,sales,dishes,receipts})
}
const response=await fetch('https://tttivurypppebciopeym.supabase.co/rest/v1/rpc/'+(file?'forecast_import':'forecast_check'),{
 method:'POST',redirect:'error',headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':'application/json'},
 body:JSON.stringify(body),signal:AbortSignal.timeout(30000)
})
if(!response.ok) throw Error('Preview RPC failed '+response.status)
const result=await response.json()
if(result.day!==day||!Array.isArray(result.issues)) throw Error('Unexpected response')
console.log(day,result.issues.length?'待核对':'对账通过',result.issues)
if(result.issues.length) process.exitCode=2
