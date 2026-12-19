const SVG_NS='http://www.w3.org/2000/svg';
const COLORS=['#2563eb','#9333ea','#047857','#b45309','#be185d'];

export function matchingLinkColor(index){
  return COLORS[Math.max(0,index)%COLORS.length];
}

// Draw only the learner's current links, not the answer key. This view does
// not receive pointer input or affect either the DOM controls or scoring.
export function createMatchingLinks({board,columns,left,right,getLinks}){
  const svg=document.createElementNS(SVG_NS,'svg');
  svg.setAttribute('class','p2lrn-match-connections');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  Object.assign(board.style,{position:'relative',minWidth:'0',isolation:'isolate'});
  Object.assign(columns.style,{
    display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr)',
    gap:'clamp(16px,5vw,36px)',position:'relative',zIndex:'1',minWidth:'0'
  });
  Object.assign(svg.style,{
    position:'absolute',inset:'0',width:'100%',height:'100%',overflow:'visible',
    pointerEvents:'none',zIndex:'2'
  });
  board.prepend(svg);

  let frame=0,wasMounted=false,disposed=false;
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(redraw):null;
  observer?.observe(board);
  observer?.observe(columns);
  function destroy(){
    disposed=true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
  }
  function redraw(){
    if(disposed)return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(!board.isConnected){if(wasMounted)destroy();return;}
      wasMounted=true;
      const rect=board.getBoundingClientRect();
      if(!rect.width||!rect.height)return;
      svg.setAttribute('viewBox',`0 0 ${rect.width} ${rect.height}`);
      svg.replaceChildren();
      const colors=new Map([...left.keys()].map((id,index)=>[id,matchingLinkColor(index)]));
      for(const [leftId,rightId] of getLinks()){
        const source=left.get(leftId),target=right.get(rightId);
        if(!source||!target)continue;
        const a=source.getBoundingClientRect(),b=target.getBoundingClientRect();
        if(!a.width||!a.height||!b.width||!b.height)continue;
        const [x1,y1,x2,y2]=[a.right-rect.left,a.top+a.height/2-rect.top,b.left-rect.left,b.top+b.height/2-rect.top];
        const color=colors.get(leftId)??matchingLinkColor(0);
        const line=document.createElementNS(SVG_NS,'line');
        line.setAttribute('class','p2lrn-match-line');
        for(const [name,value] of Object.entries({x1,y1,x2,y2,stroke:color,'stroke-width':3.5,'stroke-linecap':'round'}))line.setAttribute(name,String(value));
        for(const [cx,cy] of [[x1,y1],[x2,y2]]){
          const dot=document.createElementNS(SVG_NS,'circle');
          dot.setAttribute('class','p2lrn-match-dot');
          for(const [name,value] of Object.entries({cx,cy,r:3.5,fill:color}))dot.setAttribute(name,String(value));
          dot.style.fill=color;
          svg.append(dot);
        }
        // Explicit same-color presentation overrides existing legacy CSS.
        line.style.stroke=color;
        svg.prepend(line);
      }
    });
  }
  redraw();
  return {redraw,destroy};
}
