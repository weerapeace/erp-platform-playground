"use client";
import { useState } from "react";
import { AiPriceTag } from "@/components/ai-price-tag";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { MAX_ITEMS, type PlanData, type PlanItem } from "@/lib/shop-planner";

export function ReferencePanel({data,apply}:{data:PlanData;apply:(items:PlanItem[])=>void}) {
  const t=useT();
  const [image,setImage]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [draft,setDraft]=useState<{size:string;items:PlanItem[]}|null>(null);
  const {w,d,h}=data.room;
  const size=[w,d,h].join(" × ");
  const items=draft?.size===size?draft.items:[];
  async function load(file:File) {
    if(busy)return;
    setBusy(true);setError("");setDraft(null);setImage("");
    try {
      if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12000000)throw Error();
      const bitmap=await createImageBitmap(file);
      const canvas=document.createElement("canvas");
      const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      setImage(canvas.toDataURL("image/jpeg",0.84));
    }catch{setError(t("กรุณาใช้ JPG, PNG หรือ WebP ไม่เกิน 12 MB","Use JPG, PNG or WebP up to 12 MB"))}
    finally{setBusy(false)}
  }
  async function analyze(){
    setBusy(true);setError("");
    try{
      const res=await apiFetch("/api/shop-planner/reference",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({image,room:data.room})});
      const result=await res.json();
      if(res.status===409){setError(result.error);return}
      if(!res.ok)throw Error();
      if(!result.items?.length){setError(t("ไม่พบเฟอร์นิเจอร์ ลองภาพมุมกว้าง","No furniture found. Try a wider view."));return}
      setDraft({size,items:result.items});
    }catch{setError(t("วิเคราะห์ไม่ได้ กรุณาตรวจสิทธิ์และการตั้งค่า AI","Analysis failed. Check access and AI settings."))}
    finally{setBusy(false)}
  }
  const button="rounded-lg bg-indigo-600 p-2 text-white disabled:opacity-50";
  return <details open className="mb-2 rounded-xl border border-indigo-200 bg-white p-3 text-sm shadow-sm">
    <summary className="cursor-pointer font-semibold text-indigo-900">{t("รูปอ้างอิง · จัดผัง 3D","Photo to 3D layout")}</summary>
    <div className="mt-2 grid gap-2 text-xs">
      <span>{size} {t("ซม. · ใช้ขนาดห้องปัจจุบัน","cm · Current room")}</span>
      <label className="cursor-pointer rounded-lg border border-dashed border-indigo-300 bg-indigo-50/50 px-1 py-5 text-center"
        onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();e.stopPropagation();const f=e.dataTransfer.files[0];if(f)void load(f)}}>
        {image&&<img src={image} alt={t("รูปอ้างอิง","Reference")} className="mb-1 max-h-44 w-full object-contain"/>}
        {t("วางรูปหรือแตะเลือกไฟล์","Drop or choose photo")}
        <input className="sr-only" type="file" disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void load(f)}}/>
      </label>
      {error&&<span role="alert" className="text-red-700">{error}</span>}
      {busy?<span role="status">{t("กำลังประมวลผล…","Processing…")}</span>:items.length?<>
        <svg viewBox={`0 0 ${w} ${d}`} className="max-h-48 w-full">
          <rect width={w} height={d} fill="white" stroke="#64748b"/>
          {[...data.items,...items].map(it=><rect key={it.id} x={it.x-it.w/2} y={it.y-it.d/2} width={it.w} height={it.d} transform={`rotate(${it.rot} ${it.x} ${it.y})`} fill={items.includes(it)?it.color:"#cbd5e1"} stroke="#475569"/>)}
        </svg>
        <span>{t("ตำแหน่งโดยประมาณ อาจซ้อนกัน สีเทาคือของเดิม ราคาใหม่เริ่มที่ 0","Estimated positions may overlap. Grey shows existing items. New prices start at zero.")}</span>
        {items.map(it=><button type="button" key={it.id} className="flex justify-between rounded bg-white p-1" onClick={()=>setDraft({size,items:items.filter(i=>i!==it)})}>{it.name} {it.w}×{it.d} <span>{t("เอาออก","Remove")}</span></button>)}
        {items.length+data.items.length>MAX_ITEMS?<span>{t("จำนวนเกินกำหนด โปรดลดชิ้นงาน","Too many items. Remove some first.")}</span>:
        <button type="button" className={button} onClick={()=>{apply(items);setDraft(null);setImage("")}}>{t("เพิ่มลงผัง","Add to layout")} ({items.length})</button>}
      </>:image&&<>
        <span>{t("ส่งรูปย่อให้ผู้ให้บริการ AI เมื่อกดวิเคราะห์ มีค่าใช้จ่ายตามการใช้งาน","Analysis sends a resized photo to the AI provider. Usage charges apply.")}</span>
        <button type="button" className={button} onClick={analyze}>{t("วิเคราะห์และดูตัวอย่าง","Analyze and preview")}</button>
        <AiPriceTag k="ai.shop_reference" className="justify-self-center" />
      </>}
      {image&&!busy&&<button type="button" onClick={()=>{setImage("");setDraft(null);setError("")}}>{t("ล้างรูปและตัวอย่าง","Clear photo and preview")}</button>}
    </div>
  </details>
}
