import {createRequire} from "node:module";
import {expect,it} from "vitest";
import {homeCatalog,homeGroups} from "../shop-home";
import {cleanPlanData,defaultPlanData,itemFromCatalog} from "../shop-planner";
import {homeModel} from "../../app/misc/shop-planner/home-model";
const T=createRequire(import.meta.url)("../../public/vendor/three-r128.min.js");
it("keeps every home group populated and all items editable after save",()=>{
  for(const [group] of homeGroups)expect(homeCatalog.filter(c=>c.group===group).length).toBeGreaterThanOrEqual(10);
  const items=homeCatalog.map(c=>itemFromCatalog(c.key,150,150));
  const result=cleanPlanData({...defaultPlanData(),items});
  expect(result.ok && result.data.items).toMatchObject(items);
});
it("generates furniture inside its footprint with stable ground contact",()=>{
  const bad:string[]=[];
  for(const c of homeCatalog){
    const item=itemFromCatalog(c.key,0,0);
    const g=homeModel(T,item,(color)=>new T.MeshLambertMaterial({color}));
    const box=new T.Box3().setFromObject(g);
    const {w,d,h}=c;
    if(box.isEmpty()||box.min.y<-.01||box.min.y>.01||box.max.y>h+.01||box.min.x< -w/2-.01||box.max.x>w/2+.01||box.min.z< -d/2-.01||box.max.z>d/2+.01)bad.push(c.id);
  }
  expect(bad).toEqual([]);
});
