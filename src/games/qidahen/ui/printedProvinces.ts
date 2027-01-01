import { QIDAHEN_FORTIFICATION_GEOMETRY } from './fortificationGeometry';
import { QIDAHEN_RUNTIME_REGION_DEFINITIONS as regions } from './mapGraph';
import { QIDAHEN_MAP_WIDTH as W,QIDAHEN_MAP_HEIGHT as H } from './mapRegions';

// Workshop 2228142777 TableURL, 1265 × 893. 一条折线只描一次，两个邻区共享。
// 地图上的轮盘、计分栏、字牌不参与分区。图边延伸只用于补齐被印刷物遮挡的地貌。
type Province = number|'辽东'|'辽西'|'宣府'|'朵颜'|'蓟镇';
const named = {辽东:'city-region-15-liaodong',辽西:'city-region-19-liaoxi',宣府:'xuan-fu',朵颜:'duoyan',蓟镇:'city-region-28-jizhen'};
const id=(r:Province)=>typeof r==='number'?'city-region-'+r:named[r];
type Line=number[];
const outlines=new Map<string,Line[]>();
const shared: Line[] = [];
export const provinceBorders:readonly (readonly number[])[] = shared;
export const rivers:Line[]=[];
const edge=(a:Province,b:Province,...line:Line)=>{
    if(a && b)shared.push(line);
    for(const key of [a,b]) if(key){
        const name=id(key);
        if(!outlines.has(name))outlines.set(name,[]);
        outlines.get(name)!.push(line);
    }
    return line;
};
const river=(a:Province,b:Province,...line:Line)=>rivers.push(edge(a,b,...line));
export function sharedRiver(a?:string|null,b?:string|null) {
    if (!a || !b) return;
    return outlines.get(a)?.find(line => rivers.includes(line) && outlines.get(b)?.includes(line));
}
const outer=QIDAHEN_FORTIFICATION_GEOMETRY['outer-wall'].points;
const inner=QIDAHEN_FORTIFICATION_GEOMETRY['inner-wall'].points;
function wall(a:Province,b:Province,points:typeof outer,from:number,to:number) {
    edge(a,b,...points.slice(points.findIndex(p=>p[0]===from),points.findIndex(p=>p[0]===to)+1).flat());
}

// 蒙古诸部及辽河上游
edge(8,0,386,0,0,0,0,389);
river(8,2,386,0,385,25,402,62,390,88,400,103,408,138);
edge(8,20,0,389,77,395,154,384,211,390,271,387,299,376,307,369);
edge(8,16,307,369,336,355,369,316,394,263);
edge(8,16,394,263,426,264,458,280,485,285,506,296);
edge(8,14,506,296,520,270,540,247);
edge(8,6,540,247,565,155);
edge(8,2,565,155,537,152,518,163,485,151,467,146,440,123,417,138,408,138);
edge(2,6,565,155,592,112,614,88);
edge(2,3,614,88,606,44,595,0);
river(3,6,614,88,638,112,677,122,695,147,727,158);
river(3,10,727,158,746,188,764,200,806,207,820,219);
edge(3,7,820,219,828,190,836,165,829,111,832,87);
edge(3,4,832,87,835,64,864,27,881,0);
river(4,7,832,87,853,101,896,105,916,115,945,119,958,128,967,142);
river(4,9,967,142,980,152,1015,139,1060,136,1085,124);
river(4,5,1085,124,1090,104,1124,87,1129,56,1158,49,1177,29,1210,31,1265,24);
edge(5,0,1265,24,1265,226);
river(5,9,1085,124,1076,145,1065,161,1073,194);
river(5,11,1073,194,1104,204,1128,199,1150,207,1192,195,1206,196,1237,219,1265,226);
edge(7,9,967,142,964,185,955,209,953,235);
river(7,10,820,219,828,237,839,246);
river(7,15,839,246,849,273,865,284,880,281,902,266,934,257);
river(7,13,934,257,944,243,953,235);
river(9,13,953,235,982,235,1009,224,1054,220);
river(9,11,1054,220,1064,212,1073,194);
edge(13,11,1054,220,1054,253,1063,278,1065,310,1076,351);
edge(11,0,1265,226,1265,298,1192,278,1154,297,1118,325,1076,351);
edge(6,10,727,158,721,201,721,221,711,235,686,250,676,267,662,276);
river(6,14,540,247,565,253,592,264,626,264,647,274,662,276);

river(10,14,662,276,684,282,703,292);
river(10,17,703,292,751,292,766,312,792,319,817,330);
edge(10,15,839,246,827,264,819,289,821,311,817,330);
edge(17,14,703,292,697,314,700,345);
edge(17,19,700,345,728,354,752,363,768,385,798,401);
river(17,15,817,330,820,349,815,363,818,378);
river(17,'辽东',818,378,811,397,798,401);
edge(19,14,700,345,688,359,678,378,649,399,632,426,615,442);
river(19,'辽东',798,401,799,422);
river(19,'辽西',799,422,786,413,752,414,722,423,683,413,672,416);
river(19,'朵颜',672,416,650,428,630,440,615,442);

// 辽沈、朝鲜北界
edge(15,13,934,257,948,296,952,325,962,363);
edge(15,'辽东',962,363,940,371,918,390,875,394,850,382,818,378);
river('辽东','辽西',799,422,789,446);
edge(13,'辽东',962,363,974,379,994,387,1001,413);
river(13,0,1076,351,1055,341,1033,360,1021,366,1017,401,1001,413);
river('辽东',0,1001,413,991,427,970,437,958,462,933,486,925,507);
edge('辽东','辽西',789,446,784,463,805,470);
edge('辽东',22,805,470,831,468,851,482,887,496,908,499,925,507);

// 长城、宣大、京畿
edge(16,20,307,369,298,399,299,408);
edge(16,21,299,408,327,422,357,426,394,478);
edge(16,14,394,478,419,427,451,384,474,334,506,296);
edge(14,'朵颜',451,438,477,443,513,452,546,448,576,452,606,443,615,442);
edge(14,'朵颜',451,438,438,470);
wall(14,'宣府',outer,394,438);
edge(14,'宣府',394,478,394,487);
edge(21,'宣府',394,478,394,487);
wall(21,'宣府',outer,306,394);
wall(21,1,outer,202,306);
edge(21,20,299,408,289,440,276,452,253,467,210,473,177,501,140,518,117,546);
river(20,26,0,519,22,515,42,522,61,541,105,548,117,546);
edge(20,0,0,389,0,519);
river(21,26,117,546,142,557,183,568,195,581,189,601,202,611);
wall(26,1,outer,177,202);
wall(26,31,outer,76,177);
edge(26,31,76,748,0,805);
edge(26,0,0,805,0,519);
edge(31,0,0,805,0,893);
river(31,30,177,640,164,675,166,685,150,716,153,738,166,754,166,771,150,802,165,842,156,870,163,893);
edge(1,'宣府',306,521,312,552,331,579,359,605,406,628,413,634);
wall(1,30,inner,177,413);
wall('宣府',27,inner,413,428);
wall('宣府',28,inner,428,444);
edge('宣府',28,444,580,444,561);
edge('宣府','蓟镇',444,561,443,549,448,537,458,522,469,513,477,511);
wall('朵颜','宣府',outer,438,477);
wall('朵颜','蓟镇',outer,477,621);
edge('朵颜','辽西',672,416,655,454,639,478,621,515);
edge('辽西','蓟镇',621,515,642,540,651,554);
edge(28,'蓟镇',444,561,483,577,509,589,532,603,550,609,566,632);
edge(28,27,428,618,451,644,464,666,493,677,513,689,549,679,566,657,566,632);
edge(30,27,413,634,391,671,397,713,389,759,377,817,366,893);
river(27,33,661,681,638,702,618,714,598,743,574,751,545,793,510,810,478,842,464,878,451,893);
edge(33,32,661,681,665,736,660,765,681,796,691,824,702,893);
const south=edge(32,0,702,893,740,816,758,808,778,783,811,767,852,740,865,711,866,690,843,682,828,690,803,687,779,694,759,669,721,686,697,726,678,728,670,710,661,681);
const baoding=edge(27,0,661,681,656,661,621,676,577,661,566,632);
const ji=edge('蓟镇',0,566,632,576,604,600,622,621,614,629,598,647,592,651,554);
const west=edge('辽西',0,651,554,677,540,706,505,726,499,735,470,763,461,794,481,805,470);
const east=edge(22,0,805,470,787,501,759,537,750,553,782,570,755,589,751,612,776,604,797,596,823,580,834,550,855,543,875,521,904,518,925,507);


// 印刷图只提供朝鲜三座点位，半岛轮廓不再划出额外领地。
const rim=[...south,...baoding.slice(2),...ji.slice(2),...west.slice(2),...east.slice(2)];
const reversed:number[]=[];
for(let i=rim.length-2;i>=0;i-=2)reversed.push(rim[i],rim[i+1]);
export const coast=[-800,-800,2100,-800,2100,112,1450,188,1310,280,1200,338,1140,382,
    1097,415,1107,481,1131,512,1147,570,1194,648,1192,695,1150,731,1112,758,1077,736,
    1061,689,1040,635,994,588,1011,550,985,508,995,429,973,444,964,462,929,491,
    ...reversed,849,972,1104,1190,1552,1620,-800,1620,-800,-800];
edge(2,0,386,0,595,0);
edge(3,0,595,0,881,0);
edge(4,0,881,0,1265,0,1265,24);
edge(31,0,0,893,163,893);
edge(30,0,163,893,366,893);
edge(27,0,366,893,451,893);
edge(33,0,451,893,702,893);

// 每区独立扫描转换，交点以像素中心为准。左右共边使用同一半开区间。
const areas = new Map<string,number>();
export function provinceArea(id:string) {
    provinceOwnership();
    return areas.get(id) ?? 0;
}
let cached:(string|null)[]|undefined;
export function provinceOwnership(){
    if(cached)return cached;
    const pixels=Array<string|null>(W*H).fill(null);
    for(const [region,lines] of outlines){
        const rows=Array.from({length:H},()=>[] as number[]);
        for(const line of lines)for(let i=2;i<line.length;i+=2){
            const a=line[i-2],b=line[i-1],x=line[i],y=line[i+1];
            for(let j=Math.min(b,y);j<Math.max(b,y);j++)
                rows[j].push(Math.ceil(a+(j+.5-b)*(x-a)/(y-b)-.5));
        }
        let area=0;
        rows.forEach((row,y)=>{
            if(row.length%2)throw new Error('未闭合的区域 '+region+' y='+y);
            row.sort((a,b)=>a-b);
            for(let i=0;i<row.length;i+=2) for(let x=row[i];x<row[i+1];x++){
                if(pixels[y*W+x])throw new Error('版图重叠 '+region+' '+pixels[y*W+x]+' '+x+','+y);
                pixels[y*W+x]=region;
                area++;
            }
        });
        areas.set(region,area);
    }
    for(const r of regions)if(r.mapRole==='point'&&r.seed){
        const {x,y}=r.seed;
        for(let j=-23;j<=23;j++){
            const dx=Math.round(17*Math.sqrt(1-(j/23)**2));
            pixels.fill(r.id,(y+j)*W+x-dx,(y+j)*W+x+dx+1);
        }
    }
    cached=pixels;
    return pixels;
}

