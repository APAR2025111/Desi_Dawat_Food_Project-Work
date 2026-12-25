import React,{useEffect,useRef,useState} from "react";
import {formatHolidayDateRange,isDateInHolidayRange,isHolidayConfigured} from "../utils/holidaySettings.js";
const WD={en:["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],fi:["ma","ti","ke","to","pe","la","su"]};
const pad=n=>String(n).padStart(2,"0");
const ym=s=>{const m=/^(\d{4})-(\d{2})/.exec(s||"");const n=new Date();return m?{y:+m[1],m:+m[2]-1}:{y:n.getFullYear(),m:n.getMonth()}};
const fmt=(s,fi,o)=>new Intl.DateTimeFormat(fi?"fi-FI":"en-GB",{...o,timeZone:"UTC"}).format(new Date(s+"T12:00:00Z"));
const CSS=".hdp{position:relative;min-width:0;width:100%}.hdp-trigger{display:block;width:100%;min-height:44px;padding:7px 4px;border:0;background:0;color:#38251d;font:650 1rem system-ui;text-align:left;cursor:pointer}.hdp-pop{position:absolute;z-index:40;top:calc(100% + 8px);left:0;width:min(292px,calc(100vw - 32px));padding:10px;border:1px solid #e3d0ae;border-radius:12px;background:#fffdf8;box-shadow:0 12px 28px #4b2d1629}.hdp-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}.hdp-head strong{color:#651b20;text-transform:capitalize}.hdp-head button{width:34px;height:34px;border:0;border-radius:8px;background:#f7e8c5;color:#791d2a;font-size:1.3rem;cursor:pointer}.hdp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px}.hdp-wd{color:#7d6959;font-size:.72rem;font-weight:700;text-align:center}.hdp-day{min-height:34px;border:0;border-radius:8px;background:#fff;color:#38251d;font:650 .9rem system-ui;cursor:pointer}.hdp-day:hover:not(:disabled){background:#f8efdf}.hdp-day:disabled{cursor:not-allowed}.hdp-past{color:#b3a89c;background:#f4f1ec;opacity:.55}.hdp-hol{color:#9a8d82;background:#f3efe9;opacity:.4;filter:blur(.4px);text-decoration:line-through}.hdp-sel{background:#6f182a!important;color:#fff!important;font-weight:700;opacity:1;filter:none;text-decoration:none}.hdp-legend{margin:8px 2px 0;color:#6d2028;font-size:.75rem;font-weight:650}";
export default function HolidayDatePicker({id,value,minDate,holidaySettings,language,onChange}){
const fi=language==="fi",root=useRef(null),[open,setOpen]=useState(false),[view,setView]=useState(()=>ym(value||minDate));
useEffect(()=>{if(!open)return;setView(ym(value||minDate));const f=e=>{if(e.key==="Escape"||(e.type==="mousedown"&&root.current&&!root.current.contains(e.target)))setOpen(false)};document.addEventListener("mousedown",f);document.addEventListener("keydown",f);return()=>{document.removeEventListener("mousedown",f);document.removeEventListener("keydown",f)}},[open,value,minDate]);
const first=new Date(Date.UTC(view.y,view.m,1)),lead=(first.getUTCDay()+6)%7,count=new Date(Date.UTC(view.y,view.m+1,0)).getUTCDate();
const cue=fi?(holidaySettings?.cue_fi||"Loma"):(holidaySettings?.cue_en||"Vacation");
const shift=n=>setView(v=>{const d=new Date(Date.UTC(v.y,v.m+n,1));return{y:d.getUTCFullYear(),m:d.getUTCMonth()}});
const ok=/^\d{4}-\d{2}-\d{2}$/.test(value||"");
return(<div className="hdp" ref={root}><style>{CSS}</style>
<button type="button" id={id} className="hdp-trigger" onClick={()=>setOpen(o=>!o)}>{ok?fmt(value,fi,{day:"numeric",month:fi?"numeric":"short",year:"numeric"}):(fi?"Valitse p\u00e4iv\u00e4":"Select a date")}</button>
{open&&<div className="hdp-pop"><div className="hdp-head">
<button type="button" onClick={()=>shift(-1)}>{"\u2039"}</button>
<strong>{fmt(isoOf(view.y,view.m,1),fi,{month:"long",year:"numeric"})}</strong>
<button type="button" onClick={()=>shift(1)}>{"\u203a"}</button></div>
<div className="hdp-grid">{WD[fi?"fi":"en"].map(w=><span key={w} className="hdp-wd">{w}</span>)}
{Array.from({length:lead},(_,i)=><span key={"b"+i}/>)}
{Array.from({length:count},(_,i)=>{const day=i+1,key=view.y+"-"+pad(view.m+1)+"-"+pad(day),past=!!minDate&&key<minDate,hol=isDateInHolidayRange(key,holidaySettings),off=past||hol;
return <button key={key} type="button" disabled={off} title={hol?(fi?"Suljettu (":"Closed (")+cue+")":undefined} className={"hdp-day"+(hol?" hdp-hol":past?" hdp-past":"")+(key===value?" hdp-sel":"")} onClick={()=>{onChange(key);setOpen(false)}}>{day}</button>})}</div>
{isHolidayConfigured(holidaySettings)&&<p className="hdp-legend">{(fi?"Suljettu: ":"Closed: ")+formatHolidayDateRange(holidaySettings,fi?"fi":"en")+(fi?" (ei valittavissa)":" (unavailable)")}</p>}
</div>}</div>)}
function isoOf(y,m,d){return y+"-"+pad(m+1)+"-"+pad(d)}