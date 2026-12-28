import assert from "node:assert/strict";
import test from "node:test";
import { placement, arrange, panelPixels, headerHeight, railWidth } from "../core/pane-layout";
import { clampPanelWidth, defaults } from "../core/settings";

test("a barra começa à esquerda e o app ao lado direito dos ícones",()=>{
  assert.equal(defaults.railSide,"left");
  assert.equal(defaults.openSide,"right");
  assert.equal(defaults.panelPinned,true);
  assert.equal(railWidth,46);
  assert.deepEqual(placement(1280,350,true),{width:350,inset:396,inline:true});
  assert.deepEqual(placement(1280,350,false),{width:350,inset:46,inline:false});
  assert.deepEqual(placement(932,350,true,60),{width:350,inset:410,inline:true});
  assert.equal(clampPanelWidth(null),350);
  assert.equal(clampPanelWidth(NaN),350);
  assert.equal(clampPanelWidth(210),300);
  assert.equal(clampPanelWidth(961),740);
});

test("a sobreposição em uma área estreita respeita as bordas",()=>{
  for (const view of [285,350,365,524,595,596,770,950,1424,2560]){
    for(const pinned of [true,false]){
      for(const preferred of [300,350,440,740]){
        const {inline,width,inset}=placement(view,preferred,pinned);
        assert(width<=preferred && width+railWidth<=view);
        assert.equal(inline,pinned);
        if(inline){
          assert(width>=Math.min(100,view-railWidth));
          assert(view-inset>=84);
          assert.equal(inset,width+railWidth);
        }else assert.equal(inset,railWidth);
      }
    }
  }
});

test("a área do aplicativo acompanha a barra nos dois lados com zoom e em uma divisão",()=>{
  for(const scale of [.8,1,1.25,1.5,2]){
    const v={width:904,height:825,scale};
    const left=panelPixels({top:0,left:46,right:396,bottom:825},v,"left",true,headerHeight);
    const right=panelPixels({top:0,left:508,right:858,bottom:825},v,"right",true,headerHeight);
    assert(left&&right);
    assert(left.pair&&right.pair);
    assert(!left.right&&right.right);
    assert.equal(left.x,Math.round(46*scale));
    assert.equal(right.x,Math.round(513*scale));
    assert(Math.abs(left.w-right.w)<=1);
    for(const b of [left,right]){
      assert.equal(b.vw,Math.round(v.width*scale));
      assert.equal(b.vh,Math.round(v.height*scale));
      assert.equal(b.y,Math.round(headerHeight*scale));
      assert.equal(b.y+b.h,b.vh);
      assert(b.x+b.w<=b.vw);
      assert.equal(b.outside,0);
    }
  }
});

test("uma área inválida nunca ocupa os controles da navegação",()=>{
  const view={width:500,height:620,scale:1};
  const rect={left:60,right:410,top:56,bottom:620};
  const area=panelPixels(rect,view,"right",false,0,true);
  assert(area);
  assert.equal(area.outside,500);
  assert.equal(area.w,350);
  for(const edit of [{right:80},{bottom:56},{top:0},{left:NaN},{bottom:Infinity}]){
    assert.equal(panelPixels({...rect,...edit},view,"right"),undefined);
  }
});

test("o app fica junto aos ícones nas duas bordas, com e sem sobreposição",()=>{
  for(const side of ["left","right"] as const)for(const openSide of ["left","right"] as const)for(const pinned of [true,false]){
    const state={side,openSide,showRail:true,showPanel:true,drawer:"app",pinned,hidden:false,width:350};
    const a=arrange(1024,state);
    const icons = side==="left" ? a.railOffset : 1024 - a.railOffset - railWidth;
    const app = side==="left" ? a.offset : 1024 - a.offset - a.width;
    assert.equal(app,openSide==="left" ? icons - a.width : icons + railWidth);
    assert.equal(a.left,side==="left" ? pinned ? 396 : 46 : 0);
    assert.equal(a.right,side==="right" ? pinned ? 396 : 46 : 0);
    assert.equal(a.inset,a.left+a.right);
    assert.equal(arrange(1024,{...state,drawer:null}).railOffset,0);
    assert.equal(arrange(1024,{...state,hidden:true}).inset,0);
    assert.equal(arrange(1024,{...state,drawer:null}).inset,46);
    assert.equal(arrange(1024,{...state,showRail:false,showPanel:false}).inset,0);
    assert.equal(arrange(1024,{...state,showPanel:false}).inset,46);
  }
});

test("a seta do app não altera a área reservada à página em uma divisão estreita",()=>{
  const state={side:"left" as const,showRail:true,showPanel:true,drawer:"app",pinned:true,hidden:false,width:488};
  const normal=arrange(510,{...state,openSide:"right"});
  const reversed=arrange(510,{...state,openSide:"left"});
  assert.equal(normal.offset,railWidth);
  assert.equal(normal.railOffset,0);
  assert.equal(reversed.offset,0);
  assert.equal(reversed.railOffset,normal.width);
  assert.equal(normal.left,reversed.left);
  assert.equal(normal.right,reversed.right);
  assert(normal.width < state.width && normal.left < 510);
});
