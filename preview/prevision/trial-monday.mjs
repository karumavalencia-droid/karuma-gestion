export function trial(history,services,dishes,day){
 const dow=d=>new Date(d).getUTCDay()
 const sum=a=>a.reduce((x,y)=>x+y,0)
 const median=a=>{a=[...a].sort((a,b)=>a-b);return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2}
 const past=history.filter(x=>x.d<day&&x.d>='2026-05-01').sort((a,b)=>a.d.localeCompare(b.d))
 const lines=[],scores={}
 const add=(service,metric,prediction,low=null,high=null,status='pending')=>lines.push({service,metric,prediction,low,high,status})
 for(const k of ['c','s']){
 const round=x=>k==='c'?Math.round(x):Math.round(x*100)/100
 const forecast=d=>{
 const a=past.filter(x=>x.d<d&&dow(x.d)===dow(d)).slice(-8)
 if(a.length!==8||a.some(x=>x[k]==null))return null
 return round(median(a.map(x=>+x[k])))
 }
 const tests=past.slice(-30).map(x=>({actual:+x[k],p:forecast(x.d),base:past.find(y=>Date.parse(x.d)-Date.parse(y.d)===604800000)?.[k]}))
 if(tests.some(x=>x.p==null||x.base==null||!Number.isFinite(x.actual)))throw Error('Missing history')
 const wape=f=>sum(tests.map(x=>Math.abs(x[f]-x.actual)))/sum(tests.map(x=>x.actual))
 const p=forecast(day)
 if(p==null)throw Error('Missing weekday')
 const errors=tests.map(x=>Math.abs(x.p-x.actual)).sort((a,b)=>a-b)
 const margin=errors[23]
 scores[k]={wape:wape('p'),baseline:wape('base'),bias:sum(tests.map(x=>x.p-x.actual))/sum(tests.map(x=>x.actual))}
 const metric=k==='c'?'guests':'sales'
 add('day',metric,p,round(Math.max(0,p-margin)),round(p+margin))
 const mon=services.filter(x=>x.d<day&&dow(x.d)===dow(day))
 if(!mon.length||mon.some(x=>x[k]==null))throw Error('Missing split')
 const lunch=round(p*median(mon.filter(x=>x.m==='comida').map(x=>x[k]/sum(mon.filter(y=>y.d===x.d).map(y=>+y[k])))))
 add('comida',metric,lunch);add('cena',metric,round(p-lunch))
 }
 for(const i of new Set(dishes.map(x=>x.i))){
 if(/sashimi/i.test(i))continue
 for(const m of ['comida','cena']){
 if(m==='comida'&&/wagyu/i.test(i))continue
 const obs=dishes.filter(x=>x.d<day&&x.m===m&&x.i===i&&dow(x.d)>=1&&dow(x.d)<=4&&x.q!=null).map(x=>{
 const c=services.find(y=>y.d===x.d&&y.m===m)?.c
 return c>0?{rate:x.q/c,w:2**((Date.parse(x.d)-Date.parse(day))/604800000)}:null
 }).filter(Boolean)
 const clean=obs.filter(x=>x.rate>=median(obs.map(y=>y.rate))/2)
 const guests=lines.find(x=>x.metric==='guests'&&x.service===m).prediction
 add(m,'dish:'+i,clean.length<3?null:Math.round(guests*sum(clean.map(x=>x.w*x.rate))/sum(clean.map(x=>x.w))))
 }}
 return {scores,lines}
}