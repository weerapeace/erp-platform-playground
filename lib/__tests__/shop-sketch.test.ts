import {expect,it} from "vitest";
import {sketch,makeWalls} from "../shop-sketch";
import {cleanPlanData} from "../shop-planner";
const room={w:500,d:400,h:285};
const a={x:50,y:50}, b={x:350,y:250};
it("draws the same four walls in reverse and saves all of them",()=>{
 const r=sketch("room",a,b,room);
 expect(r).toEqual(sketch("room",b,a,room));
 expect(r.parts).toHaveLength(4);
 expect(r.parts.reduce((sum,p)=>sum+p.w*p.d,0)).toBe(300*200-280*180);
 const items=makeWalls(r.parts,room.h);
 const result=cleanPlanData({room,items,openings:[],checklistSkip:[]});
 expect(result.ok && result.data.items).toMatchObject(items);
});
it("snaps walls to dominant axis and clips to edges",()=>{
 expect(sketch("wall",{x:0,y:0},{x:55,y:600},room).parts).toEqual([{x:0,y:0,w:10,d:400}]);
 expect(sketch("wall",{x:500,y:400},{x:-20,y:333},room).parts).toEqual([{x:0,y:390,w:500,d:10}]);
 expect(sketch("wall",a,a,room).parts).toEqual([]);
 expect(sketch("room",a,{x:60,y:400},room).parts).toEqual([]);
});
it("splits long runs within the saved dimension limit",()=>{
 const parts=sketch("wall",{x:0,y:0},{x:4500,y:0},{...room,w:4500}).parts;
 expect(parts.map(p=>p.w)).toEqual([2000,2000,500]);
});
