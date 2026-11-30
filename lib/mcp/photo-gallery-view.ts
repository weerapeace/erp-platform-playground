/**
 * 🖼 กล่องแกลเลอรีรูปในแชต Claude (MCP Apps · ui://erp/photo-gallery) — เจ้าของเลือก 2026-11-30 ข้อเสนอ 1 2 3 5
 *   ① แท็บแยกชนิดรูป (ทั้งหมด · ปก · รูปเพิ่มเติม · รายละเอียด · SKU ลูก …) ② กดรูป = ขยายในกล่อง เลื่อนซ้าย/ขวา
 *   ③ ปุ่ม "เปิดในหน้า ERP" + ลิงก์รูปเต็มต่อรูป ⑤ โชว์เองทุกครั้งที่ Claude ดึงรูป (ผูกกับเครื่องมือ ไม่มีคำสั่งแยก)
 *   ใช้กับ: get_product_images (รูปสินค้า) · get_design_sheet (รูปใบงานออกแบบ) · get_content_album_images (อัลบั้ม Contents)
 *   ข้อมูล = structuredContent.gallery (GalleryData) · โหลดรูปจาก /api/r2-image (ตัวเสิร์ฟรูปกลาง) → ต้องประกาศโดเมนใน csp (lib/mcp/app-resources)
 *   คุยกับแอปผ่าน postMessage ตามสเปก MCP Apps 2026-01-26 (เหมือน job-checklist-view) · เปิดลิงก์ = ui/open-link
 */
export const PHOTO_GALLERY_URI = "ui://erp/photo-gallery";

export type GalleryImage = { kind: string; label: string; thumb: string; full: string };
export type GalleryData = {
  title: string; subtitle?: string; lang: "th" | "en";
  erp_link?: string; erp_label?: string;
  kinds: { key: string; label: string }[];
  images: GalleryImage[];
};

export const PHOTO_GALLERY_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:var(--color-background-primary,#fff);--bg2:var(--color-background-secondary,#f3f3f1);--tx:var(--color-text-primary,#1f1f1d);--tx2:var(--color-text-secondary,#6b6a66);
--bd:var(--color-border-primary,rgba(0,0,0,.12));--ac:var(--color-text-info,#2563eb);--acbg:var(--color-background-info,#e8f0fe);--r:var(--border-radius-md,8px);font-family:var(--font-sans,system-ui,-apple-system,"Segoe UI",sans-serif)}
[data-theme=dark]{--bg:var(--color-background-primary,#262624);--bg2:var(--color-background-secondary,#30302e);--tx:var(--color-text-primary,#f0efe9);--tx2:var(--color-text-secondary,#a8a6a0);--bd:var(--color-border-primary,rgba(255,255,255,.14));--acbg:var(--color-background-info,#1e2a44)}
*{box-sizing:border-box}body{margin:0;background:transparent;color:var(--tx);font-size:14px;line-height:1.45}
.w{padding:12px 14px}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap}
.h{font-weight:600;font-size:15px}.s{color:var(--tx2);font-size:12px}
button{font:inherit;font-size:12px;padding:6px 10px;border-radius:var(--r);border:1px solid var(--bd);background:var(--bg);color:var(--tx);cursor:pointer;white-space:nowrap}
.tabs{display:flex;gap:6px;overflow-x:auto;margin:10px 0;padding-bottom:2px}
.tab{border-radius:999px;padding:4px 10px}.tab.on{background:var(--acbg);color:var(--ac);border-color:var(--ac)}
.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}
@media (max-width:480px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.ph{position:relative;aspect-ratio:1/1;border-radius:8px;overflow:hidden;background:var(--bg2);cursor:pointer;border:1px solid var(--bd)}
.ph img{width:100%;height:100%;object-fit:cover;display:block}
.tag{position:absolute;left:4px;bottom:4px;max-width:calc(100% - 8px);font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(0,0,0,.6);color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.big{position:relative;border-radius:8px;overflow:hidden;background:var(--bg2);display:flex;align-items:center;justify-content:center;min-height:200px}
.big img{max-width:100%;max-height:70vh;display:block;object-fit:contain}
.nav{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px}
a.lk{color:var(--ac);cursor:pointer;text-decoration:none;font-size:12px}
</style></head><body><div class="w" id="app"><div class="s">กำลังโหลดรูป…</div></div>
<script>
(function(){
var nextId=1,pending={},G=null,kind="all",big=-1;
function post(m){window.parent.postMessage(m,"*")}
function request(method,params){var id=nextId++;post({jsonrpc:"2.0",id:id,method:method,params:params});return new Promise(function(res,rej){pending[id]={res:res,rej:rej};setTimeout(function(){if(pending[id]){delete pending[id];rej(new Error("timeout"))}},15000)})}
function notify(method,params){post({jsonrpc:"2.0",method:method,params:params||{}})}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function applyHost(ctx){if(!ctx)return;var root=document.documentElement;if(ctx.theme){root.setAttribute("data-theme",ctx.theme);root.style.colorScheme=ctx.theme}
var v=ctx.styles&&ctx.styles.variables;if(v)for(var k in v)if(v[k]!=null)root.style.setProperty(k,v[k])}
var lastH=0;function size(){var h=Math.ceil(document.documentElement.getBoundingClientRect().height);if(h!==lastH){lastH=h;notify("ui/notifications/size-changed",{width:Math.ceil(window.innerWidth),height:h})}}
function open(url){if(!url)return;request("ui/open-link",{url:url}).catch(function(){try{window.open(url,"_blank","noopener")}catch(e){}})}
window.addEventListener("message",function(e){var m=e.data;if(!m||m.jsonrpc!=="2.0")return;
 if(m.id!=null&&pending[m.id]&&(("result" in m)||("error" in m))){var p=pending[m.id];delete pending[m.id];m.error?p.rej(m.error):p.res(m.result);return}
 if(m.method==="ui/notifications/tool-result"){var sc=m.params&&m.params.structuredContent;if(sc&&sc.gallery&&sc.gallery.images){G=sc.gallery;kind="all";big=-1;render()}return}
 if(m.method==="ui/notifications/host-context-changed"){applyHost(m.params);return}
 if(m.id!=null&&m.method){post({jsonrpc:"2.0",id:m.id,result:{}})}
});
function T(th,en){return G&&G.lang==="th"?th:en}
function list(){return G.images.map(function(im,i){return{im:im,i:i}}).filter(function(x){return kind==="all"||x.im.kind===kind})}
function render(){var el=document.getElementById("app");if(!G)return;
 var h='<div class="top"><div><div class="h">'+esc(G.title)+'</div>'+(G.subtitle?'<div class="s">'+esc(G.subtitle)+'</div>':'')+'</div>'
  +(G.erp_link?'<button id="erp">'+esc(G.erp_label||T("เปิดในหน้า ERP","Open in ERP"))+' ↗</button>':'')+'</div>';
 var kinds=G.kinds.filter(function(k){return G.images.some(function(im){return im.kind===k.key})});
 if(kinds.length>1){h+='<div class="tabs"><button class="tab'+(kind==="all"?" on":"")+'" data-k="all">'+esc(T("ทั้งหมด","All"))+' ('+G.images.length+')</button>';
  kinds.forEach(function(k){var n=G.images.filter(function(im){return im.kind===k.key}).length;h+='<button class="tab'+(kind===k.key?" on":"")+'" data-k="'+esc(k.key)+'">'+esc(k.label)+' ('+n+')</button>'});h+='</div>'}
 else h+='<div style="height:10px"></div>';
 if(!G.images.length){h+='<div class="s">'+esc(T("ยังไม่มีรูป","No photos yet"))+'</div>'}
 else if(big>=0){var im=G.images[big];
  h+='<div class="big"><img src="'+esc(im.full)+'" alt="'+esc(im.label)+'"><span class="tag">'+(big+1)+'/'+G.images.length+' · '+esc(im.label)+'</span></div>'
  +'<div class="nav"><button data-nav="-1" aria-label="prev">‹</button><span><a class="lk" data-open="'+esc(im.full)+'">'+esc(T("เปิดรูปเต็ม","Open full image"))+' ↗</a> · <a class="lk" data-back="1">'+esc(T("กลับไปตาราง","Back to grid"))+'</a></span><button data-nav="1" aria-label="next">›</button></div>'}
 else{h+='<div class="grid">';list().forEach(function(x){h+='<div class="ph" data-i="'+x.i+'"><img loading="lazy" src="'+esc(x.im.thumb)+'" alt="'+esc(x.im.label)+'"><span class="tag">'+(x.i+1)+' · '+esc(x.im.label)+'</span></div>'});h+='</div>'}
 el.innerHTML=h;
 var b=document.getElementById("erp");if(b)b.onclick=function(){open(G.erp_link)};
 el.querySelectorAll("[data-k]").forEach(function(t){t.onclick=function(){kind=t.getAttribute("data-k");big=-1;render()}});
 el.querySelectorAll("[data-i]").forEach(function(t){t.onclick=function(){big=+t.getAttribute("data-i");render()}});
 el.querySelectorAll("[data-nav]").forEach(function(t){t.onclick=function(){var L=list().map(function(x){return x.i});var p=L.indexOf(big);if(p<0)p=0;big=L[(p+ +t.getAttribute("data-nav")+L.length)%L.length];render()}});
 el.querySelectorAll("[data-open]").forEach(function(t){t.onclick=function(){open(t.getAttribute("data-open"))}});
 el.querySelectorAll("[data-back]").forEach(function(t){t.onclick=function(){big=-1;render()}});
 el.querySelectorAll("img").forEach(function(i){i.addEventListener("load",size)});
 size()}
document.addEventListener("keydown",function(e){if(big<0||!G)return;if(e.key==="Escape"){big=-1;render()}else if(e.key==="ArrowRight"||e.key==="ArrowLeft"){var L=list().map(function(x){return x.i});var p=L.indexOf(big);big=L[(p+(e.key==="ArrowRight"?1:-1)+L.length)%L.length];render()}});
request("ui/initialize",{appInfo:{name:"erp-photo-gallery",version:"1.0.0"},appCapabilities:{},protocolVersion:"2026-01-26"})
 .then(function(r){applyHost(r&&r.hostContext);notify("ui/notifications/initialized",{});size()})
 .catch(function(){notify("ui/notifications/initialized",{})});
if(window.ResizeObserver)new ResizeObserver(size).observe(document.documentElement);
})();
</script></body></html>`;
