/**
 * 🧓 ตัวเสริมเบราว์เซอร์รุ่นเก่า (ใส่ใน <head> ของ app/layout.tsx · รันก่อนโค้ดเว็บทุกไฟล์)
 *   ทำไม: กล่องทีวี Mi Box (Android TV 9) ใช้ WebView เก่า (Chrome ~66–79) → ไม่มีคำสั่งรุ่นใหม่บางตัว
 *   Next เติมของพวกนี้ให้เฉพาะเบราว์เซอร์ที่ "เก่ามาก" (nomodule) — รุ่นกลางเก่าแบบนี้ไม่ได้ จึงเติมเอง
 *   - เติมเฉพาะตัวที่ "ไม่มี" (เบราว์เซอร์ใหม่ไม่โดนอะไรเลย) · เขียนแบบ ES5 ล้วน (ห้ามใช้ => ?. ?? let const)
 *   - ส่วนรูปแบบคำสั่ง (syntax เช่น ??) แก้อีกทางที่ next.config.ts › transpilePackages
 *   คู่มือ: docs/tv-mi-box-setup.md (หัวข้อ จอขาว)
 */
export const LEGACY_POLYFILLS = String.raw`(function(){try{
var W=window,d=function(o,k,v){if(o&&!o[k])Object.defineProperty(o,k,{value:v,writable:true,configurable:true})};
if(typeof globalThis==="undefined")W.globalThis=W;
d(Object,"fromEntries",function(it){var o={};Array.from(it).forEach(function(p){o[p[0]]=p[1]});return o});
d(Object,"hasOwn",function(o,k){return Object.prototype.hasOwnProperty.call(o,k)});
var A=Array.prototype,S=String.prototype,P=Promise;
d(A,"flat",function f(n){n=n===undefined?1:Math.floor(n);var r=[];A.forEach.call(this,function(x){if(Array.isArray(x)&&n>0)r.push.apply(r,f.call(x,n-1));else r.push(x)});return r});
d(A,"flatMap",function(fn,t){return A.map.call(this,fn,t).flat()});
var at=function(i){var n=this.length;i=Math.trunc(i)||0;if(i<0)i+=n;return i<0||i>=n?undefined:this[i]};
d(A,"at",at);d(S,"at",at);
d(A,"findLast",function(fn,t){for(var i=this.length-1;i>=0;i--)if(fn.call(t,this[i],i,this))return this[i]});
d(A,"findLastIndex",function(fn,t){for(var i=this.length-1;i>=0;i--)if(fn.call(t,this[i],i,this))return i;return -1});
d(S,"replaceAll",function(s,r){if(s instanceof RegExp)return this.replace(s,r);return this.replace(new RegExp(String(s).replace(/[.*+?^\${}()|[\]\\]/g,"\\$&"),"g"),r)});
d(S,"trimStart",S.trimLeft);d(S,"trimEnd",S.trimRight);
d(S,"matchAll",function(re){var f=re instanceof RegExp?re.flags:"";if(f.indexOf("g")<0)f+="g";var r=new RegExp(re,f),s=String(this),out=[],m;while((m=r.exec(s))!==null){out.push(m);if(m[0]==="")r.lastIndex++}return out[Symbol.iterator]()});
d(P.prototype,"finally",function(f){return this.then(function(v){return P.resolve(f()).then(function(){return v})},function(e){return P.resolve(f()).then(function(){throw e})})});
d(P,"allSettled",function(ps){return P.all(Array.from(ps).map(function(p){return P.resolve(p).then(function(v){return{status:"fulfilled",value:v}},function(e){return{status:"rejected",reason:e}})}))});
if(typeof W.queueMicrotask!=="function")W.queueMicrotask=function(f){P.resolve().then(f)};
}catch(e){}})();`;
