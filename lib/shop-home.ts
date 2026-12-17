import type { CatalogItem } from "./shop-planner";

export const homeGroups = [
  ["living","ห้องนั่งเล่น","Living","sofa"],
  ["sleep","ห้องนอน","Bedroom","bed"],
  ["cook","ครัว","Kitchen","tools-kitchen-2"],
  ["dine","ห้องอาหาร","Dining","armchair"],
  ["bath","ห้องน้ำและซักล้าง","Bath & laundry","bath"],
  ["study","ห้องทำงาน","Office","desk"],
  ["kids","ห้องเด็ก","Kids","balloon"],
  ["garden","สวนและระเบียง","Garden","plant"],
] as const;
export type HomeGroup = typeof homeGroups[number][0];
type Entry = [string,string,string,number,number,number,string,number?];
// Stable ID, Thai label, English label, width/depth/height in cm, finish, detail count.
const entries:Record<HomeGroup,Entry[]>={
living:[
["sofa","โซฟา 3 ที่นั่ง","Three seat sofa",220,92,88,"bc7446",3],
["love","โซฟาคู่","Loveseat",155,86,80,"a9b79d",2],
["corner","โซฟาเข้ามุม","Sectional sofa",275,155,86,"d7c7b6",3],
["lounge","อาร์มแชร์นวม","Lounge chair",90,85,92,"536c69",1],
["pouf","สตูลบุผ้ากลม","Pouf",62,62,42,"c58d70"],
["coffee","โต๊ะกลางวงรี","Oval coffee table",115,65,42,"bf9062"],
["media","ตู้วางทีวี","Media unit",180,42,52,"976649",3],
["tv","ทีวีพร้อมขาตั้ง","TV on stand",125,30,82,"30333a"],
["floorlamp","โคมไฟตั้งพื้น","Floor lamp",45,45,165,"dfbb79"],
["book","ชั้นหนังสือสูง","Bookcase",100,34,188,"b6875d",5]],
sleep:[
["king","เตียงคิงไซซ์","King bed",193,213,110,"a27c69",2],
["queen","เตียงควีนไซซ์","Queen bed",165,210,105,"809a98",2],
["single","เตียงเดี่ยว","Single bed",105,205,91,"c09570",1],
["night","ตู้ข้างเตียง","Nightstand",48,42,52,"ba8963",2],
["closet","ตู้เสื้อผ้า 2 บาน","Wardrobe",120,60,210,"d4b68f",2],
["triple","ตู้เสื้อผ้า 3 บาน","Triple wardrobe",180,62,220,"9f795d",3],
["dresser","ตู้ลิ้นชัก","Dresser",115,48,90,"bf8a67",4],
["vanity","โต๊ะเครื่องแป้งพร้อมกระจก","Dressing table",100,50,150,"cfac91"],
["lamp","โคมไฟหัวเตียง","Bedside lamp",32,32,47,"cb9361"],
["ottoman","ม้านั่งปลายเตียง","Bed bench",130,45,45,"949480"]],
cook:[
["fridge","ตู้เย็นสองประตู","Fridge",80,72,180,"aab6bc",2],
["mini","ตู้เย็นเล็ก","Mini fridge",55,56,85,"9eb6a7",1],
["stove","เตาอบพร้อมเตาไฟฟ้า","Range oven",75,65,90,"42484f",4],
["micro","ไมโครเวฟ","Microwave",52,40,32,"505962"],
["sink","เคาน์เตอร์อ่างล้างจาน","Kitchen sink",100,62,115,"ab805e",2],
["island","เคาน์เตอร์เกาะกลาง","Kitchen island",185,95,92,"b38562",4],
["counter","เคาน์เตอร์ครัว","Base cabinet",90,62,90,"82958d",2],
["pantry","ตู้เก็บอาหาร","Pantry",95,58,210,"ba966d",2],
["cart","รถเข็นครัว","Kitchen cart",75,45,88,"a97c52",3],
["bin","ถังขยะมีฝา","Lidded bin",38,38,65,"82909c"]],
dine:[
["dining","โต๊ะอาหาร 6 ที่","Dining table",180,90,76,"b58052"],
["smalltable","โต๊ะอาหาร 4 ที่","Square table",95,95,75,"ceaa80"],
["roundtable","โต๊ะอาหารกลม","Round table",125,125,76,"9c704e"],
["bar","โต๊ะบาร์สูง","Bar table",150,52,105,"99633c"],
["chair","เก้าอี้ไม้","Dining chair",47,52,90,"bb8961",3],
["padchair","เก้าอี้บุเบาะ","Padded chair",52,56,88,"789a92"],
["barstool","เก้าอี้บาร์","Bar stool",43,43,75,"a47451"],
["longbench","ม้านั่งยาว","Dining bench",155,40,45,"ae8052"],
["buffet","ตู้ข้างห้องอาหาร","Sideboard",165,50,84,"8a5840",4],
["china","ตู้โชว์จานชาม","Hutch",120,42,175,"88a097",4]],
bath:[
["tub","อ่างอาบน้ำ","Bathtub",175,78,60,"e5ebee"],
["toilet","โถสุขภัณฑ์","Toilet",42,72,82,"eef2f4"],
["basin","อ่างล้างหน้า","Washstand",72,50,108,"8f674d",2],
["shower","ห้องอาบน้ำ","Shower",95,95,210,"95bfcb"],
["washer","เครื่องซักผ้าฝาหน้า","Washing machine",60,65,85,"dfe3e6"],
["dryer","เครื่องอบผ้า","Dryer",64,67,90,"697684"],
["basket","ตะกร้าผ้า","Hamper",43,43,58,"c3a279"],
["linen","ตู้ผ้าเช็ดตัว","Linen cabinet",55,40,185,"b6c6bf",2],
["towel","ราวผ้าเช็ดตัว","Towel rail",75,35,93,"9ba5a7"],
["bathrack","ชั้นวางของห้องน้ำ","Bath shelf",55,35,135,"a98560",4]],
study:[
["desk","โต๊ะทำงาน","Desk",140,65,75,"ba8a5e"],
["pcdesk","โต๊ะคอมพร้อมจอ","Computer desk",150,72,131,"866954"],
["monitor","จอคอมพิวเตอร์","Monitor",64,23,46,"292d36"],
["office","เก้าอี้ทำงาน","Office chair",65,65,112,"485663"],
["gaming","เก้าอี้เกมมิง","Gaming chair",70,72,130,"454464"],
["file","ตู้เอกสาร","Filing cabinet",50,60,129,"76838b",4],
["lowbook","ชั้นหนังสือเตี้ย","Low bookshelf",125,33,92,"c49668",3],
["conference","โต๊ะประชุม","Meeting table",260,120,75,"936343"],
["reading","โคมไฟอ่านหนังสือ","Reading lamp",26,26,52,"688478"],
["board","กระดานไวท์บอร์ด","Whiteboard",150,55,175,"f1f3f0"]],
kids:[
["bunk","เตียงสองชั้น","Bunk bed",105,205,175,"bc9264"],
["cot","เตียงเด็กอ่อน","Crib",78,138,104,"ceb58e"],
["junior","เตียงเด็ก","Junior bed",90,165,76,"89aabd",1],
["toy","ตู้เก็บของเล่น","Toy organizer",115,40,80,"d8a155",3],
["kidtable","โต๊ะกิจกรรมเด็ก","Play table",82,62,51,"e4ba71"],
["kidchair","เก้าอี้เด็ก","Kids chair",34,35,58,"dc9083",2],
["cubby","ชั้นหนังสือเด็ก","Kids bookshelf",75,30,95,"82bcae",3],
["bean","เบาะนั่งเด็ก","Kids cushion",78,78,50,"c8a0b6"],
["chest","หีบของเล่น","Toy chest",90,45,50,"77a8b8"],
["easel","ขาตั้งวาดรูป","Easel",60,52,110,"e5c18b"]],
garden:[
["patio","ชุดโซฟาสวน","Patio sofa",185,80,83,"7e9180",2],
["sunbed","เตียงอาบแดด","Sun lounger",72,195,65,"ceb98d"],
["cafe","โต๊ะคาเฟ่","Bistro table",70,70,73,"6a877e"],
["deck","เก้าอี้สนาม","Garden chair",55,58,87,"708b76",4],
["umbrella","ร่มสนาม","Parasol",240,240,245,"d9a16d"],
["planter","กระบะต้นไม้","Planter",125,42,65,"aa7959"],
["tree","ต้นไม้กระถางใหญ่","Potted tree",95,95,200,"678459"],
["hedge","แนวพุ่มไม้","Hedge",160,50,105,"688754"],
["stool","สตูลสนาม","Patio stool",44,44,43,"929e83"],
["picnic","โต๊ะปิกนิกพร้อมม้านั่ง","Picnic set",170,155,76,"b58459"]]
};
export const homeCatalog=homeGroups.flatMap(([group])=>entries[group].map(([id,name,en,w,d,h,color,n=0])=>({
  key:"home-"+id,name,en,group,w,d,h,color:"#"+color,price:0,shape:"box" as const,n,id
} satisfies CatalogItem & {en:string;n:number;id:string})));
export const homeByKey=new Map(homeCatalog.map(c=>[c.key,c]));
