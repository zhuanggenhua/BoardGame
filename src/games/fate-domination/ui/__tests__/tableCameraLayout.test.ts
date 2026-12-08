import {expect,it} from 'vitest';
import {constrainFateTableCamera, fitFateTableCamera, focusFateTableRegion, interpolateFateTableCamera, resizeFateTableCamera} from '../tableCameraLayout';

it.each([.25, 1.5])('缩放为 %s 时斜向拖出边界仍保留棋盘主体', (zoom) => {
 const width=1169, height=719, mapWidth=1927, mapHeight=1179;
 for(const [panX,panY] of [[1500,-900],[-1000,850],[909,-265]]){
  const pose=constrainFateTableCamera({zoom,panX,panY},width,height,mapWidth,mapHeight);
  expect(Math.min(width,pose.panX+mapWidth*zoom)-Math.max(0,pose.panX)).toBeGreaterThanOrEqual(Math.min(width,mapWidth*zoom)*.85-.01);
  expect(Math.min(height,pose.panY+mapHeight*zoom)-Math.max(0,pose.panY)).toBeGreaterThanOrEqual(Math.min(height,mapHeight*zoom)*.85-.01);
 }
});

it.each([[1920,1080],[1366,768],[1180,757]] as const)('默认取景在%s×%s按完整视口居中适配，不因浮动牌区缩小棋盘', (width,height)=>{
 const pose=fitFateTableCamera(width,height,1927,1179);
 expect(pose.panX).toBeGreaterThanOrEqual(-.001);
 expect(pose.panY).toBeGreaterThanOrEqual(-.001);
 expect(pose.panX+1927*pose.zoom/2).toBeCloseTo(width/2);
 expect(pose.panY+1179*pose.zoom/2).toBeCloseTo(height/2);
 expect(pose.panX+1927*pose.zoom).toBeLessThanOrEqual(width+.001);
 expect(pose.panY+1179*pose.zoom).toBeLessThanOrEqual(height+.001);
 expect(Math.max(1927*pose.zoom/width,1179*pose.zoom/height)).toBeCloseTo(1);
});

it('窗口缩小时默认取景随视口重算，用户主动平移缩放则保持',()=>{
 const before=fitFateTableCamera(1920,1080,1927,1179);
 const after=fitFateTableCamera(1366,768,1927,1179);
 expect(resizeFateTableCamera(before,before,after)).toEqual(after);
 const manual={zoom:before.zoom*1.2,panX:before.panX-80,panY:before.panY+20};
 expect(resizeFateTableCamera(manual,before,after)).toEqual(manual);
 expect(resizeFateTableCamera(manual,null,after)).toEqual(after);
});

it('依次结算聚焦深山町、新都、侦察与胜利轨时平稳切换取景并保持合法边界', () => {
 const miyama = focusFateTableRegion({ x: 397, y: 410, w: 1036, h: 357 }, 1366, 768, 1927, 1179);
 const shinto = focusFateTableRegion({ x: 397, y: 790, w: 1036, h: 357 }, 1366, 768, 1927, 1179);
 const recon = focusFateTableRegion({ x: 34, y: 788, w: 344, h: 358 }, 1366, 768, 1927, 1179, { maxZoomMultiplier: 1.52, widthCoverage: 0.65, heightCoverage: 0.65 });
 const track = focusFateTableRegion({ x: 1120, y: 80, w: 807, h: 1020 }, 1366, 768, 1927, 1179, { maxZoomMultiplier: 1.18, widthCoverage: 0.62, heightCoverage: 0.88, verticalBias: 0.48 });
 const fit = fitFateTableCamera(1366, 768, 1927, 1179);
 expect(miyama.zoom).toBeGreaterThan(fit.zoom);
 expect(shinto.panY).toBeLessThan(miyama.panY - 120);
 expect(recon.panX).toBeGreaterThan(shinto.panX + 120);
 expect(track.panX).toBeLessThan(recon.panX);
 const mid = interpolateFateTableCamera(miyama, shinto, 0.5);
 expect(mid.panY).toBeLessThan(miyama.panY);
 expect(mid.panY).toBeGreaterThan(shinto.panY);
 expect(interpolateFateTableCamera(miyama, shinto, 1)).toEqual(shinto);
});
