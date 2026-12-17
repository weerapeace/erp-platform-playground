import { expect, it } from "vitest";
import { referenceItems } from "../shop-reference";
const room={w:400,d:300,h:250};
const chair={cat:"armchair",x:-10,y:500,w:80,d:60,h:90,color:"#123456"};
it("constrains furniture and rejects unsafe entries",()=>{
 const items=referenceItems([null,{...chair,cat:"__proto__"},{...chair,x:"x"},chair],room);
 expect(items).toHaveLength(1);
 expect(items[0]).toMatchObject({x:40,y:270,price:0,color:chair.color});
});
it("caps count and dimensions",()=>{
 const items=referenceItems(Array(50).fill({...chair,w:900,h:900}),room);
 expect(items).toHaveLength(24);
 expect(items[0]).toMatchObject({w:400,h:250});
 expect(new Set(items.map(i=>i.id)).size).toBe(24);
});
import { vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../../app/api/shop-planner/reference/route";
import { aiChat } from "@/lib/paid-services-server";
import { guardApi } from "@/lib/api-auth";
vi.mock("@/lib/api-auth",()=>({guardApi:vi.fn()}));
vi.mock("@/lib/paid-services-server",()=>({aiChat:vi.fn()}));
function request(image:string){
 return new NextRequest("http://localhost/api/shop-planner/reference",{method:"POST",body:JSON.stringify({room,image})});
}
it("checks access and image before calling the paid service",async()=>{
 const photo="data:image/jpeg;base64,/9j/AAAA";
 vi.mocked(guardApi).mockResolvedValueOnce(new Response(null,{status:403}) as never);
 expect((await POST(request(photo))).status).toBe(403);
 expect((await POST(request("https://example.org"))).status).toBe(400);
 expect(aiChat).not.toHaveBeenCalled();
 vi.mocked(aiChat).mockResolvedValueOnce({items:[chair]});
 const response=await POST(request(photo));
 expect((await response.json()).items[0].x).toBe(40);
 expect(vi.mocked(aiChat).mock.calls[0][0]).toBe("ai.shop_reference");
});
