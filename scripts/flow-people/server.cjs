const http=require("http"),fs=require("fs"),path=require("path");
/* ใช้: node server.cjs <โฟลเดอร์ doll3d> */ const ROOT=process.argv[2],PORT=+process.argv[3]||4656,OUT=path.join(__dirname,"out");fs.mkdirSync(OUT,{recursive:true});
http.createServer((q,s)=>{const u=new URL(q.url,"http://x");
 if(q.method==="POST"){const n=path.basename(u.searchParams.get("n")||"x.bin"),b=[];q.on("data",d=>b.push(d));q.on("end",()=>{fs.writeFileSync(path.join(OUT,n),Buffer.concat(b));s.end("ok")});return}
 if(u.pathname==="/cap.js"){s.setHeader("content-type","text/javascript");return s.end(fs.readFileSync(path.join(__dirname,"cap.js")))}
 if(u.pathname==="/rig.js"){s.setHeader("content-type","text/javascript");return s.end(fs.readFileSync(path.join(__dirname,"rig.js")))}
 const rel=u.pathname.replace(/^\/+/,"")||"index.html",f=path.join(ROOT,rel);if(rel.includes("..")){s.statusCode=404;return s.end()}if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){s.statusCode=404;return s.end()}
 let d=fs.readFileSync(f);if(f.endsWith("index.html"))d=d.toString("utf8").replace("canvas:cv,antialias:true,alpha:true}","canvas:cv,antialias:true,alpha:true,preserveDrawingBuffer:true}").replace("window.__pre=p=>","window.__x={DEF,PRE,scene,R,girl,seat,poses,HS,base,BO,S,pose:t=>{mixT=1;pose(t)}};window.__pre=p=>").replace("</body>","<script src=cap.js></script><script src=rig.js></script></body>");
 s.setHeader("content-type",({".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".webp":"image/webp",".png":"image/png"})[path.extname(f)]||"application/octet-stream");s.end(d)}).listen(PORT,"127.0.0.1",()=>console.log("up"));
