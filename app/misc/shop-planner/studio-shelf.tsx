"use client";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { type PlanItem } from "@/lib/shop-planner";
import { renderItemView } from "./plan-3d";

import { homeGroups, homeCatalog } from "@/lib/shop-home";
import { useCatalogThumbs } from "./panels";
function Preview({item}:{item:PlanItem}){
  const [src,setSrc]=useState("");
  useEffect(()=>{
    let active=true;
    const timer=window.setTimeout(()=>renderItemView(item,"34",null,240).then(url=>{if(active && url)setSrc(url)}).catch(()=>{}),100);
    return ()=>{active=false;window.clearTimeout(timer)};
  },[item]);
  return src?<img alt="" className="h-full w-full object-contain" src={src}/>:<Icon value="i:cube"/>;
}
export function StudioShelf({add}:{add:(key:string)=>void}){
  const t=useT();
  const [group,setGroup]=useState<string>("living");
  const [query,setQuery]=useState("");
  const thumbs=useCatalogThumbs();
  const q=query.trim().toLowerCase();
  const items=homeCatalog.filter(c=>q?(c.name+" "+c.en).toLowerCase().includes(q):c.group===group);
  return <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
      <strong className="text-sm text-slate-800">{t("แต่งบ้าน","Furnish")} · {homeCatalog.length}</strong>
      <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("ค้นหาทุกห้อง","Search rooms")} aria-label={t("ค้นหาของแต่งบ้าน","Find furniture")} className="w-40 rounded-lg border border-slate-200 px-2 py-1 text-xs" />
    </div>
    <div className="mb-2 flex flex-wrap gap-1">
      {homeGroups.map(([key,th,en])=><button type="button" key={key} aria-pressed={!q&&group===key} onClick={()=>{setGroup(key);setQuery("")}} className="rounded-full bg-slate-50 px-2 py-1 text-xs text-slate-600 aria-pressed:bg-indigo-600 aria-pressed:text-white">{t(th,en)}</button>)}
    </div>
    <div className="flex gap-2 overflow-x-auto pb-2" key={group+":"+q}>
      {!items.length&&<span className="p-2 text-xs text-slate-500">{t("ไม่พบรายการ ลองเปลี่ยนคำค้น","Try another search")}</span>}
      {items.map(item=><button type="button" key={item.key} onClick={()=>add(item.key)} title={t(item.name,item.en)} className="w-28 flex-none rounded-xl border border-slate-100 bg-stone-50 p-1 text-xs hover:border-indigo-500 hover:bg-indigo-50">
        <div className="flex h-16 items-center justify-center">
          {thumbs[item.key]?<img alt="" className="h-full w-full object-contain" src={thumbs[item.key]}/>:<span className="h-6 w-6 rounded-md" style={{background:item.color}}/>}
        </div>
        <span className="block truncate">{t(item.name,item.en)}</span>
        <span className="text-[10px] text-slate-500">{item.w}×{item.d}×{item.h} cm</span>
      </button>)}
    </div>
  </section>;
}
export function SelectedPreview({item}:{item:PlanItem}){
  return <div className="mb-3 h-32 rounded-xl bg-stone-50"><Preview key={item.id} item={item}/></div>;
}
