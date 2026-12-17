"use client";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { itemFromCatalog, type PlanItem } from "@/lib/shop-planner";
import { renderItemView } from "./plan-3d";

const picks=["bench","armchair","table-center","plant","plinth-round","stock-cabinet","column-sq"];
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
  const [items]=useState(()=>picks.map(key=>itemFromCatalog(key,0,0)));
  const labels=[t("ม้านั่ง","Bench"),t("เก้าอี้","Chair"),t("โต๊ะ","Table"),t("ต้นไม้","Plant"),t("แท่นกลม","Plinth"),t("ตู้","Cabinet"),t("เสา","Column")];
  return <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
    <div className="mb-1 px-1 text-xs font-semibold text-slate-600">{t("เฟอร์นิเจอร์ · แตะเพื่อเพิ่ม","Furniture · Tap to add")}</div>
    <div className="flex gap-2 overflow-x-auto">{items.map((item,i)=>
      <button type="button" key={item.cat} onClick={()=>add(item.cat)} className="min-w-[84px] flex-1 rounded-xl border border-slate-100 bg-stone-50 p-1 text-xs hover:border-indigo-500 hover:bg-indigo-50">
        <div className="flex h-14 items-center justify-center"><Preview item={item}/></div>{labels[i]}
      </button>)}</div>
  </div>;
}
export function SelectedPreview({item}:{item:PlanItem}){
  return <div className="mb-3 h-32 rounded-xl bg-stone-50"><Preview key={item.id} item={item}/></div>;
}
