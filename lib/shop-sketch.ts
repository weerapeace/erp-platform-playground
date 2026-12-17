import { ITEM_LIMIT, itemFromCatalog, type PlanData, type PlanItem } from "./shop-planner";

export type Tool = "select" | "room" | "wall";
type Point = {x:number; y:number};
type Segment = Point & {w:number; d:number};
export function sketch(tool:Tool, a:Point, b:Point, room:PlanData["room"]) {
  const snap=(p:number,max:number)=>Math.max(0,Math.min(max,Math.round(p/5)*5));
  const ax=snap(a.x,room.w), ay=snap(a.y,room.d);
  const bx=snap(b.x,room.w), by=snap(b.y,room.d);
  const x=Math.min(ax,bx), y=Math.min(ay,by), w=Math.abs(ax-bx), d=Math.abs(ay-by);
  const parts:Segment[]=[];
  function line(left:number,top:number,length:number,vertical=false){
    for(let i=0;i<length;i+=ITEM_LIMIT.max){
      const n=Math.min(length-i,ITEM_LIMIT.max);
      parts.push(vertical?{x:left,y:top+i,w:10,d:n}:{x:left+i,y:top,w:n,d:10});
    }
  }
  if(tool==="room" && Math.min(w,d)>=50){
    line(x,y,w); line(x,y+d-10,w);
    line(x,y+10,d-20,true); line(x+w-10,y+10,d-20,true);
  }
  if(tool==="wall" && Math.max(w,d)>=20){
    if(w>=d)line(x,Math.min(room.d-10,Math.max(0,ay-5)),w);
    else line(Math.min(room.w-10,Math.max(0,ax-5)),y,d,true);
  }
  return {parts,label:tool==="room"?w+" × "+d:String(Math.max(w,d))};
}

export function makeWalls(parts:Segment[],height:number):PlanItem[]{
  return parts.map(({x,y,w,d})=>({
    ...itemFromCatalog("wall-part",x+w/2,y+d/2,height),w,d,h:height,price:0
  }));
}
