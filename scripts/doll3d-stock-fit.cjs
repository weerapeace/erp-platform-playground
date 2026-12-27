 // Run with playwright-core and Chrome against the local doll3d server.
const {chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:860,height:460},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'&&!m.location().url.endsWith('/favicon.ico'))errors.push(m.text().slice(-350))});
  // Expose catalogue visibility only inside this test's isolated browser.
  await page.route('**/doll3d/index.html',async route=>{
   const response=await route.fetch();
   await route.fulfill({response,body:(await response.text()).replace('window.__opt=','window.__tops=sex=>opt.top.items.map(t=>t[0]).filter(k=>!hidOf(sex).top.has(k));window.__opt=')});
  });
  await page.goto(process.env.DOLL_URL||'http://localhost:4776/doll3d/index.html',{waitUntil:'commit'});
  await page.waitForFunction(()=>window.__tops&&!document.querySelector('#load'),null,{timeout:90000});
  const cases=await page.evaluate(()=>['a','m'].flatMap(sex=>__tops(sex).map(top=>[sex,top])));
  if(!cases.length)throw Error('Empty catalogue');
  console.log('Cases',cases.length);
  for(const [sex,top] of cases){
   const pixels=await page.evaluate(async ([fg,top])=>{
    const o={...__opt().PRE.studioSport,fg,top,b6:-2,b23:1,b27:0,pose:'stand',bot:'jeans',bag:'none',nk:'0',hT:'bun',hL:'up',hW:'none',clip:'0',lit:'white',slim:'0',tab:'fit'};
    Object.assign(__pre('soft'),o);
    let attempts=0;
    while(!__piece()){if(++attempts>150)throw Error('Loading '+top);await new Promise(r=>setTimeout(r,80))}
    const render=async chestContour=>{
     const im=new Image();im.src=__thumb({...o,chestContour},.42,.045,4,-1.54);await im.decode();
     const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
     const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
     return ctx.getImageData(c.width*.434,c.height*.31,c.width*.132,c.height*.36).data;
    };
    const a=await render(0),b=await render(2.2);
    let changed=0;
    for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>15)changed++;
    return changed;
   },[sex,top]);
   console.log(sex,top,pixels);
   if(pixels<12)errors.push(sex+' '+top+' did not respond');
  }
  if(errors.length)throw Error(errors.join('\n'));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
