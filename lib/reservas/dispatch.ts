type Table = {id:number;cap:number;near:number[]};
export const phases = {pedido:["Último pedido",35],postre:["Postre",15],cuenta:["Pide cuenta",10],pagado:["Pagado",5],limpieza:["Limpiando",3],normal:["Restablecer",0]} as const;
export type Booking = {id:string;name:string;time:string;n:number;ids:number[];state:string;duration:number;seated:string|null;stage:keyof typeof phases|null;marked:string|null;block:boolean};
type Waiting = {id:string;name:string;phone:string;n:number;created:string;called:string|null;arrived:string|null;source:string};
type Bill = {table:number;opened:string;closed:string|null;ambiguous?:boolean;guests:number};
export type Board = {service:string;day:string;now:string;version:string;closed:boolean;start:string;last:string;durations:number[];tables:Table[];bookings:Booking[];queue:Waiting[];pos:null|{captured:string;bills:Bill[]}};
// Un turno de cena termina después de medianoche: 00:00–05:59 cuenta como 24:00–29:59
// del mismo día de servicio, para que un cierre a las 00:10 no quede "antes" de la apertura.
export const AFTER_MIDNIGHT_MIN=6*60;
const serviceMinutes=(m:number)=>m<AFTER_MIDNIGHT_MIN?m+1440:m;
export const minutes=(v:string)=>serviceMinutes(Number(v.slice(0,2))*60+Number(v.slice(3,5)));
export const hh=(v:number)=>{const m=((v%1440)+1440)%1440;return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")};
const madrid=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Madrid",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export const clock=(iso:string)=>minutes(madrid.format(new Date(iso)));
export const label=(ids:number[])=>ids.map(id=>"T"+id).join(" + ");
export type Choice={ids:number[];at:number;next:number;waste:number;ready:boolean};
type Span={from:number;to:number};
function groups(tables:Table[]){
 const sets=new Map<string,Table[]>();
 function visit(group:Table[]){
   const key=group.map(t=>t.id).sort((a,b)=>a-b).join(",");
   if(sets.has(key)) return;
   sets.set(key,group);
   for(const t of tables) if(!group.includes(t)&&group.some(g=>g.near.includes(t.id)&&t.near.includes(g.id))) visit([...group,t]);
 }
 tables.forEach(t=>visit([t]));
 return Array.from(sets.values());
}
export function plan(b:Board,party:number){
 const now=clock(b.now), start=minutes(b.start), last=minutes(b.last);
 const age=b.pos?(Date.parse(b.now)-Date.parse(b.pos.captured))/1000:Infinity;
 const fresh=age>=0&&age<150;
 const bills=fresh?b.pos!.bills.filter(r=>(minutes(r.opened)>=1080?"cena":"comida")===b.service):[];
 const held=(r:Booking)=>r.state==="Sentado"||r.state==="WalkIn";
 const duration=(n:number)=>b.durations[n<=2?0:n<=4?1:2];
 const cards=b.tables.map(t=>{
   const linked=b.bookings.filter(r=>r.ids.includes(t.id));
   const live=linked.filter(held);
   const current=live[0];
   const bill=bills.find(x=>x.table===t.id);
   const reserved=linked.filter(r=>!held(r)).sort((a,c)=>minutes(a.time)-minutes(c.time));
   const spans:Span[]=reserved.map(r=>({from:minutes(r.time),to:minutes(r.time)+r.duration}));
   const late=reserved.some(r=>!r.block&&minutes(r.time)+r.duration<=now);
   const ongoing=spans.some(x=>x.from<=now&&now<x.to);
   const next=reserved.find(r=>minutes(r.time)+r.duration>now);
   const seated=current?(current.seated?clock(current.seated):minutes(current.time)):0;
   const conflict=live.length>1 || !!bill?.ambiguous || late;
   let end=0,source="";
   if(current){
     end=seated+current.duration;
     source="Duración";
     if(bill?.closed && Math.abs(minutes(bill.opened)-seated)<=10 && minutes(bill.closed)>=seated &&
       bill.guests===current.n && current.ids.length===1 && !bill.ambiguous && current.seated &&
       Date.parse(current.seated)<=Date.parse(b.pos!.captured) && minutes(bill.closed)<=now){
       end=minutes(bill.closed)+5;
       source="Cierre TPV · verificar";
     }
     if(current.stage&&current.marked&&current.stage!=="normal"){
       const [name,extra]=phases[current.stage];
       end=clock(current.marked)+extra;
       source=name;
     }
   } else if(bill&&!bill.closed){
     end=minutes(bill.opened)+duration(bill.guests);
     source="TPV sin cierre";
   }
   const due=end>0&&end<=now;
   const predicted=due?now+10:end;
   if(predicted)spans.push({from:0,to:predicted});
   const risk=conflict||due||!!(next&&predicted&&predicted>minutes(next.time));
   return {...t,current,bill,next,source,spans,risk,due,conflict,ongoing,predicted,seated};
 });
 const combos=groups(cards.filter(t=>!t.conflict)).map(group=>group.map(t=>cards.find(c=>c.id===t.id)!));
 const choices=(n:number)=>{
   const list:Choice[]=[];
   if(b.closed||now>last)return list;
   for(const group of combos){
     const seats=group.reduce((v,t)=>v+t.cap,0);
     if(seats<n||group.some(t=>seats-t.cap>=n))continue;
     const spans=group.flatMap(t=>t.spans).sort((a,c)=>a.from-c.from);
     let at=Math.max(now,start);
     for(const span of spans){
       if(at+duration(n)<=span.from)break;
       if(at<span.to)at=span.to;
     }
     if(at>last)continue;
     const next=spans.find(x=>x.from>=at)?.from??Infinity;
     list.push({ids:group.map(t=>t.id),at,next,waste:seats-n,ready:at===now&&!group.some(t=>t.current||t.ongoing||t.bill&&!t.bill.closed)});
   }
   return list.sort((a,c)=>a.at-c.at||a.waste-c.waste||a.ids.length-c.ids.length||c.next-a.next||a.ids[0]-c.ids[0]);
 };
 const waiting=b.queue.map(q=>{
   const pick=choices(q.n)[0] as Choice|undefined;
   if(pick) for(const t of cards)if(pick.ids.includes(t.id))t.spans.push({from:pick.at,to:pick.at+duration(q.n)});
   return {...q,pick};
 });
 const options=choices(party);
 const upcoming=b.bookings.filter(r=>!held(r)&&!r.block&&minutes(r.time)>=now&&minutes(r.time)<=now+30);
 return {now,start,last,cards,waiting,options,fresh,age,upcoming,unassigned:b.bookings.filter(r=>!r.ids.length&&!r.block&&!held(r)),duration:duration(party)};
}
