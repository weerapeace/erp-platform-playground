/**
 * ☑️ กล่องติ๊กช่องในแชต Claude (MCP Apps · ui://erp/job-checklist) — โชว์ใต้ผลเครื่องมือ start_job
 *   แอป Claude เว็บ/Desktop โชว์เป็นกล่องติ๊ก · แอปที่ยังไม่รองรับ (เช่น มือถือบางรุ่น / Claude Code) AI เห็นแค่ข้อความ แล้วถามเป็นรายการเลขแทน
 *   คุยกับแอปผ่าน postMessage JSON-RPC ตามสเปก MCP Apps 2026-01-26 (เขียนเองไม่พึ่ง SDK / ไม่โหลดอะไรจากนอก — กล่องถูกปิดเน็ต):
 *     ui/initialize → ui/notifications/initialized → รับ ui/notifications/tool-result (structuredContent จาก start_job)
 *     กด "เริ่ม" → ui/message (ส่งข้อความเข้าแชตแทนผู้ใช้) · ขนาดเปลี่ยน → ui/notifications/size-changed
 * ข้อมูลที่รับ = JobChecklistData (lib/mcp/erp-job-tools-server)
 */
export const JOB_CHECKLIST_URI = "ui://erp/job-checklist";
export const MCP_APP_MIME = "text/html;profile=mcp-app";

export const JOB_CHECKLIST_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:var(--color-background-primary,#fff);--bg2:var(--color-background-secondary,#f6f6f4);--tx:var(--color-text-primary,#1f1f1d);--tx2:var(--color-text-secondary,#6b6a66);
--bd:var(--color-border-primary,rgba(0,0,0,.12));--ac:var(--color-text-info,#2563eb);--warn:var(--color-text-warning,#b45309);--warnbg:var(--color-background-warning,#fef3c7);
--r:var(--border-radius-md,8px);font-family:var(--font-sans,system-ui,-apple-system,"Segoe UI",sans-serif)}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:var(--color-background-primary,#262624);--bg2:var(--color-background-secondary,#30302e);--tx:var(--color-text-primary,#f0efe9);--tx2:var(--color-text-secondary,#a8a6a0);--bd:var(--color-border-primary,rgba(255,255,255,.14));--warnbg:var(--color-background-warning,#3b2f12);--warn:var(--color-text-warning,#f5c26b)}}
[data-theme=dark]{--bg:var(--color-background-primary,#262624);--bg2:var(--color-background-secondary,#30302e);--tx:var(--color-text-primary,#f0efe9);--tx2:var(--color-text-secondary,#a8a6a0);--bd:var(--color-border-primary,rgba(255,255,255,.14));--warnbg:var(--color-background-warning,#3b2f12);--warn:var(--color-text-warning,#f5c26b)}
*{box-sizing:border-box}body{margin:0;background:transparent;color:var(--tx);font-size:14px;line-height:1.5}
.w{padding:12px 14px}.h{font-weight:600;font-size:15px}.s{color:var(--tx2);font-size:12px}
.g{margin-top:10px;font-size:12px;color:var(--tx2);display:flex;justify-content:space-between;gap:8px}
.g a{color:var(--ac);cursor:pointer;text-decoration:none}
label.r{display:flex;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--bd);cursor:pointer}
label.r input{width:16px;height:16px;flex:none;accent-color:var(--ac)}
.n{margin-left:auto;font-size:11px;color:var(--tx2);text-align:right}
.ask{color:var(--warn)}.pill{font-size:11px;padding:1px 6px;border-radius:999px;background:var(--warnbg);color:var(--warn);margin-left:4px;white-space:nowrap}
.off{color:var(--tx2)}
details{margin-top:8px}summary{cursor:pointer;font-size:12px;color:var(--tx2)}
.f{display:flex;gap:8px;justify-content:flex-end;align-items:center;margin-top:12px;flex-wrap:wrap}
button{font:inherit;font-size:13px;padding:7px 14px;border-radius:var(--r);border:1px solid var(--bd);background:var(--bg);color:var(--tx);cursor:pointer}
button.p{background:var(--tx);color:var(--bg);border-color:var(--tx)}button:disabled{opacity:.5;cursor:default}
.note{margin-top:8px;padding:6px 10px;border-radius:var(--r);background:var(--bg2);font-size:12px;color:var(--tx2)}
</style></head><body><div class="w" id="app"><div class="s">กำลังโหลด…</div></div>
<script>
(function(){
var nextId=1,pending={},data=null,sent=false;
function post(m){window.parent.postMessage(m,"*")}
function request(method,params){var id=nextId++;post({jsonrpc:"2.0",id:id,method:method,params:params});return new Promise(function(res,rej){pending[id]={res:res,rej:rej};setTimeout(function(){if(pending[id]){delete pending[id];rej(new Error("timeout"))}},15000)})}
function notify(method,params){post({jsonrpc:"2.0",method:method,params:params||{}})}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function applyHost(ctx){if(!ctx)return;var root=document.documentElement;if(ctx.theme){root.setAttribute("data-theme",ctx.theme);root.style.colorScheme=ctx.theme}
var v=ctx.styles&&ctx.styles.variables;if(v)for(var k in v)if(v[k]!=null)root.style.setProperty(k,v[k])}
var lastH=0;function size(){var h=Math.ceil(document.documentElement.getBoundingClientRect().height);if(h!==lastH){lastH=h;notify("ui/notifications/size-changed",{width:Math.ceil(window.innerWidth),height:h})}}
window.addEventListener("message",function(e){var m=e.data;if(!m||m.jsonrpc!=="2.0")return;
 if(m.id!=null&&pending[m.id]&&(("result" in m)||("error" in m))){var p=pending[m.id];delete pending[m.id];m.error?p.rej(m.error):p.res(m.result);return}
 if(m.method==="ui/notifications/tool-result"){var sc=m.params&&m.params.structuredContent;if(sc&&sc.items){data=sc;render()}return}
 if(m.method==="ui/notifications/host-context-changed"){applyHost(m.params);return}
 if(m.id!=null&&m.method){post({jsonrpc:"2.0",id:m.id,result:{}})}
});
function T(th,en){return data&&data.lang==="th"?th:en}
function render(){var el=document.getElementById("app");if(!data)return;
 var groups=data.groups||[],items=data.items;
 var html='<div class="h">'+esc(data.product.code||"")+' · '+esc(data.job.name)+'</div>'
 +'<div class="s">'+esc(T("ติ๊กช่องที่จะให้ Claude ทำรอบนี้ · ","Tick the fields Claude should do this time · "))+esc(data.overwrite_label)+(data.theme?' · Theme: '+esc(data.theme):'')+(data.applied&&data.applied.length?' · '+esc(data.applied.join(", ")):'')+'</div>';
 var hidden=[];
 groups.forEach(function(g){var rows=items.filter(function(it){return it.group===g.key&&it.action!=="skip"});
  items.filter(function(it){return it.group===g.key&&it.action==="skip"}).forEach(function(it){hidden.push(it)});
  if(!rows.length)return;
  html+='<div class="g"><span>'+esc(g.label)+'</span><a data-all="'+g.key+'">'+esc(T("ติ๊กทั้งหมด","Tick all"))+'</a></div>';
  rows.forEach(function(it){html+='<label class="r"><input type="checkbox" data-k="'+esc(it.key)+'"'+(it.checked?" checked":"")+(sent?" disabled":"")+'><span class="'+(it.action==="ask"?"ask":"")+'">'+esc(it.label)+(it.action==="ask"?'<span class="pill">'+esc(T("ถามก่อน","ask"))+'</span>':'')+'</span><span class="n">'+esc(it.note)+'</span></label>'})});
 if(hidden.length){html+='<details><summary>'+esc(T("ข้าม ","Skipped "))+hidden.length+esc(T(" ช่อง (ติ๊กเพิ่มได้)"," fields (you can add them)"))+'</summary>';
  hidden.forEach(function(it){html+='<label class="r off"><input type="checkbox" data-k="'+esc(it.key)+'"'+(sent?" disabled":"")+'><span>'+esc(it.label)+'</span><span class="n">'+esc(it.note)+'</span></label>'});html+='</details>'}
 var n=count();
 html+='<div class="f"><span class="s" id="cnt"></span><button id="go" class="p"'+(sent||!n?" disabled":"")+'>'+esc(sent?T("ส่งแล้ว","Sent"):T("เริ่มทำ ","Start ")+n+T(" ช่อง"," fields"))+'</button></div>';
 if(sent)html+='<div class="note">'+esc(T("ส่งรายการให้ Claude แล้ว — ดูพรีวิวในแชตก่อนบันทึก","Sent to Claude — check the preview in the chat before saving"))+'</div>';
 el.innerHTML=html;
 el.querySelectorAll("input[data-k]").forEach(function(c){c.addEventListener("change",function(){var it=items.find(function(x){return x.key===c.getAttribute("data-k")});if(it)it.checked=c.checked;var b=document.getElementById("go");var k=count();b.disabled=!k;b.textContent=T("เริ่มทำ ","Start ")+k+T(" ช่อง"," fields")})});
 el.querySelectorAll("a[data-all]").forEach(function(a){a.addEventListener("click",function(){var g=a.getAttribute("data-all");items.forEach(function(it){if(it.group===g&&it.action!=="skip")it.checked=true});render()})});
 var go=document.getElementById("go");if(go)go.addEventListener("click",start);
 size()}
function count(){return data.items.filter(function(it){return it.checked}).length}
function start(){if(sent)return;var pick=data.items.filter(function(it){return it.checked});if(!pick.length)return;
 var skip=data.items.filter(function(it){return !it.checked&&it.action!=="skip"});
 var txt=T("เริ่มงาน \\""+data.job.name+"\\" กับ "+data.product.code+" เฉพาะช่อง: ","Start job \\""+data.job.name+"\\" on "+data.product.code+" — only these fields: ")
  +pick.map(function(it){return it.label+(it.action==="ask"?T(" (ถามก่อน)"," (ask me first)"):"")}).join(", ")
  +(skip.length?T(" · ไม่ต้องทำ: "," · skip: ")+skip.map(function(it){return it.label}).join(", "):"")
  +" [fields: "+pick.map(function(it){return it.key}).join(", ")+"]";
 sent=true;render();
 request("ui/message",{role:"user",content:[{type:"text",text:txt}]}).then(function(r){if(r&&r.isError){sent=false;render()}}).catch(function(){sent=false;render()})}
request("ui/initialize",{appInfo:{name:"erp-job-checklist",version:"1.0.0"},appCapabilities:{},protocolVersion:"2026-01-26"})
 .then(function(r){applyHost(r&&r.hostContext);notify("ui/notifications/initialized",{});size()})
 .catch(function(){notify("ui/notifications/initialized",{})});
if(window.ResizeObserver)new ResizeObserver(size).observe(document.documentElement);
})();
</script></body></html>`;
