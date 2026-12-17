import type {Three} from "@/lib/three-loader";
import {homeByKey} from "@/lib/shop-home";
import type {PlanItem} from "@/lib/shop-planner";

// Model in a unit footprint, y up, front at +z. Scale once after assembly.
export function homeModel(T:Three,it:Pick<PlanItem,"cat"|"color"|"w"|"d"|"h">,mat:(c:string)=>Three){
  const spec=homeByKey.get(it.cat);
  if(!spec)return null;
  const {id,n}=spec, g=new T.Group(), c=it.color;
  const oak="#966846", cream="#f4ead8", ink="#303944", gold="#d6ab67", blue="#89abba";
  const is=(...names:string[])=>names.includes(id);
  function part(w:number,h:number,d:number,x:number,y:number,z:number,color=c,form="box"){
    const geometry=form==="box"?new T.BoxGeometry(1,1,1):form==="ball"?new T.SphereGeometry(.5,16,10):new T.CylinderGeometry(form==="cone"?.14:.5,.5,1,24);
    const m=new T.Mesh(geometry,mat(color));
    m.scale.set(w,h,d);m.position.set(x,y+h/2,z);g.add(m);return m;
  }
  const sides=[-1,1];
  function legs(h:number,color=oak){
    for(const x of sides)for(const z of sides)part(.055,h,.07,x*.41,0,z*.39,color);
  }
  function table(h=1){legs(h-.08,ink);part(1,.08,1,0,h-.08,0)}
  function display(y:number,h:number){
    part(.45,h*.06,.8,0,y,0,ink);part(.09,h*.25,.13,0,y,0,ink);
    part(1,h*.78,.12,0,y+h*.22,0,ink);part(.95,h*.69,.02,0,y+h*.265,.07,"#42637a");
  }
  function doors(count:number,h:number,drawers=false){
    part(1,h,.91,0,0,-.045,oak);
    for(let i=0;i<count;i++){
      const x=drawers?0:(i+.5)/count-.5,y=drawers?h*i/count:0;
      part((drawers?1:1/count)-.012,(drawers?h/count:h)-.012,.065,x,y+.006,.442);
      part(drawers?.23:.025,drawers?.018:.14,.025,x,y+(drawers?h/count:h)*.51,.487,gold);
    }
  }
  if(is("sofa","love","corner","lounge","patio")){
    const depth=id==="corner"?.58:1;
    for(const x of sides)for(const z of sides)part(.055,.17,.07,x*.41,0,-.5+depth*(.5+z*.39),oak);
    if(id==="corner")for(const x of [.21,.44])part(.055,.17,.07,x,0,.43,oak);
    part(1,.24,depth,0,.14,-.5+depth/2);
    part(1,.64,.18,0,.36,-.41);
    for(const s of sides)part(.11,.4,depth,s*.445,.31,-.5+depth/2);
    for(let i=0;i<n;i++){
      const x=(i+.5)*.78/n-.39;
      part(.77/n,.16,depth*.74,x,.38,-.5+depth*.62);
      part(.77/n,.44,.11,x,.54,-.26);
    }
    if(id==="corner")part(.33,.4,.42,.335,.14,.29);
    for(const s of sides)part(.17,.29,.13,s*.26,.54,-.11,s===1?cream:"#9a6745").rotation.z=s*.15;
  }else if(is("king","queen","single","junior","cot","bunk")){
    const bunk=id==="bunk",cot=id==="cot";
    part(1,1,.055,0,0,-.4725);
    for(const y of bunk?[.06,.68]:[.16]){
      part(1,.13,.94,0,y,.03);part(.96,.13,.92,0,y+.13,.03,cream);
      part(.97,.06,.62,0,y+.26,.18);
      if(!cot)for(let i=0;i<(n||1);i++)part(.86/(n||1),.06,.18,(i+.5)*.9/(n||1)-.45,y+.26,-.3,cream);
    }
    if(bunk||cot)for(const s of sides){
      part(.06,1,.04,s*.47,0,.48);part(.06,.05,1,s*.47,.95,0);
      if(cot)for(let j=0;j<10;j++)part(.035,.68,.02,s*.47,.29,j*.09-.4);
    }
    if(bunk){
      for(const z of [.18,.42])part(.04,.91,.025,.48,0,z,oak);
      for(let i=0;i<5;i++)part(.04,.025,.23,.48,.12*i+.12,.3,oak);
    }
  }else if(is("book","lowbook","bathrack","cubby","cart","china")){
    for(const s of sides)part(.05,1,1,s*.475,0,0);
    for(let j=0;j<=n;j++)part(.9,.035,1,0,j*.965/n,0);
    if(!is("bathrack","cart"))for(let j=0;j<n;j++)for(let k=0;k<4;k++)
      part(.085,.55/n,.62,(j%2?.03:-.41)+k*.093,.035+j*.965/n,0,[blue,cream,oak,gold][k]);
  }else if(is("closet","triple","pantry","linen","media","buffet","night","dresser","file","toy","counter","island","sink","basin","fridge","mini")){
    const wet=is("sink","basin"),top=is("counter","island"),h=wet?.72:top?.92:1;
    doors(n,h,is("night","dresser","file","fridge","mini"));
    if(wet||top)part(1,.08,1,0,h,0,cream);
    if(wet){part(.64,.015,.57,0,.8,.04,blue);part(.045,.2,.055,0,.8,-.36,ink);part(.045,.04,.28,0,.96,-.25,ink)}
  }else if(is("chair","padchair","deck","kidchair","office","gaming")){
    if(is("office","gaming")){
      part(.92,.05,.92,0,0,0,ink,"round");part(.13,.36,.13,0,.04,0,ink,"round");
      for(const s of sides)part(.08,.16,.53,s*.46,.46,0,ink);
    }else legs(.4);
    part(1,.1,1,0,.4,0);
    if(n){for(let i=0;i<n;i++)part(.09,.45,.09,i*.8/(n-1)-.4,.5,-.45);part(1,.09,.1,0,.91,-.45)}
    else part(.92,.5,.15,0,.5,-.425);
  }else if(is("coffee","roundtable","cafe","barstool","stool")){
    part(.62,.07,.62,0,0,0,ink,"round");part(.12,.85,.12,0,.06,0,ink,"round");part(1,.11,1,0,.89,0,c,"round");
  }else if(is("tv","monitor"))display(0,1);
  else if(is("pcdesk","vanity")){
    table(.55);
    if(id==="pcdesk")display(.55,.45);else part(.64,.45,.06,0,.55,-.41,blue);
  }else if(is("lamp","floorlamp","reading","umbrella")){
    part(.45,.06,.45,0,0,0,ink,"round");part(.055,.8,.055,0,.05,0,gold,"round");
    const h=id==="umbrella"?.22:.35;part(1,h,1,0,1-h,0,c,"cone");
  }else if(is("washer","dryer","stove","micro")){
    part(1,.96,.91,0,0,-.045);
    if(is("washer","dryer")){
      part(.7,.085,.55,0,.37,.45,ink,"round").rotation.x=Math.PI/2;
      part(.53,.03,.42,0,.4,.48,blue,"round").rotation.x=Math.PI/2;
    }else part(.8,.58,.05,0,.13,.43,ink);
    part(.18,.07,.04,.28,.82,.44,cream);
    if(id==="stove")for(const x of sides)for(const z of sides)part(.32,.04,.32,x*.24,.96,z*.22,ink,"round");
    else part(1,.04,.91,0,.96,-.045);
  }else if(is("tub","toilet")){
    part(1,.54,.95,0,0,.025,c,"round");part(.77,.02,.65,0,.54,.08,blue,"round");
    if(id==="toilet")part(.89,.8,.25,0,.2,-.375);
    else {part(1,.425,1,0,.56,0,c,"round");part(.8,.015,.75,0,.985,0,blue,"round")}
  }else if(id==="shower"){
    part(1,.06,1,0,0,0,cream);
    for(const s of sides){part(.025,.94,1,s*.48,.06,0);part(.04,.94,.04,s*.48,.06,.48,ink)}
    part(.28,.05,.28,0,.86,-.29,ink,"round");
  }else if(is("tree","hedge","planter")){
    if(id==="tree"){
      part(.46,.28,.46,0,0,0,oak,"round");part(.07,.54,.07,0,.22,0,oak,"round");
      part(.96,.53,.96,0,.47,0,c,"ball");
    }else{
      part(1,.48,1,0,0,0,oak);
      for(let i=0;i<4;i++)part(.31,.62,.94,-.345+i*.23,.38,0,id==="hedge"?c:"#668555","ball");
      if(id==="planter")part(1,.09,1,0,.41,0,c);
    }
  }else if(is("board","easel","towel")){
    for(const s of sides){part(.05,1,.08,.44*s,0,0,oak);part(.1,.035,1,.44*s,0,0,oak)}
    part(1,.05,.08,0,.95,0,oak);part(.81,.58,.06,0,.37,.04);if(id==="board")part(.77,.54,.02,0,.39,.081,"#d9e4ec");
  }else if(is("bin","basket","pouf","bean")){
    if(is("bean","pouf")){
      part(.82,.18,.82,0,0,0,oak,"round");
      part(1,.9,1,0,.1,0,c,"ball");
    }else{
      part(.95,.86,.95,0,0,0,c,"round");part(1,.14,1,0,.86,0,oak,"round");
    }
  }else if(id==="ottoman"){
    legs(.62);part(1,.38,1,0,.62,0);
  }else if(id==="picnic"){
    legs(.54);part(1,.09,.5,0,.91,0);
    for(const s of sides){part(1,.1,.2,0,.54,s*.4);part(.06,.86,.3,s*.38,.05,0)}
  }else if(id==="sunbed"){
    legs(.32);part(1,.13,1,0,.32,0);part(1,.6,.09,0,.38,-.34).rotation.x=-.35;
  }else if(id==="chest"){part(1,.84,1,0,0,0);part(1,.16,1,0,.84,0,oak)}
  else table();
  g.scale.set(it.w,it.h,it.d);
  const root=new T.Group();root.add(g);return root;
}
