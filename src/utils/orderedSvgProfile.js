import { tokenizePath } from './svgProfile';
import { sampleOrderedEditorPoints } from './orderedExternalProfile';

// Explicitly reject unsupported commands instead of replacing curves with lines.
// SVG's source coordinate system remains y-down until the import boundary.
export function sampleOrderedSvgPath(path) {
  const tokens=tokenizePath(path),anchors=[];
  let i=0,command='',x=0,y=0,previous='',quadratic=null;
  const isCommand=t=>typeof t==='string'&&/^[a-z]$/i.test(t);
  const read=()=>{
    const token=tokens[i++];
    if(token===undefined||isCommand(token)||!Number.isFinite(Number(token))) throw new Error('Malformed SVG path.');
    return Number(token);
  };
  while(i<tokens.length) {
    if(isCommand(tokens[i])) command=tokens[i++];
    const kind=command.toUpperCase(),relative=command!==kind;
    if(!'MLHVCSQT'.includes(kind)||!kind) throw new Error(`Unsupported SVG command: ${command}. Use an open line or Bézier profile.`);
    if(kind==='M'&&anchors.length) throw new Error('A profile must be one continuous SVG subpath.');
    if(kind!=='M'&&!anchors.length) throw new Error('SVG profile must begin with M.');
    const originX=x,originY=y;
    const point=()=>({x:read()+(relative?originX:0),y:read()+(relative?originY:0)});
    let end,c1,c2;
    if(kind==='H') end={x:read()+(relative?x:0),y};
    else if(kind==='V') end={x,y:read()+(relative?y:0)};
    else if(kind==='C') {c1=point();c2=point();end=point();}
    else if(kind==='S') {
      const last=anchors[anchors.length-1];
      c1='CS'.includes(previous)&&last.c1?{x:2*x-last.c1.x,y:2*y-last.c1.y}:{x,y};
      c2=point();end=point();
    } else if(kind==='Q'||kind==='T') {
      const control=kind==='Q'?point():quadratic&&'QT'.includes(previous)?{x:2*x-quadratic.x,y:2*y-quadratic.y}:{x,y};
      end=point();quadratic=control;
      c1={x:x+2*(control.x-x)/3,y:y+2*(control.y-y)/3};
      c2={x:end.x+2*(control.x-end.x)/3,y:end.y+2*(control.y-end.y)/3};
    } else end=point();
    if(c1) anchors[anchors.length-1].c2=c1;
    anchors.push({...end,...(c2?{c1:c2}:{})});x=end.x;y=end.y;
    previous=kind;
    if(kind==='M') command=relative?'l':'L';
    if(anchors.length>10000) throw new Error('SVG profile exceeds the 10,000-anchor limit.');
  }
  const points=sampleOrderedEditorPoints(anchors);
  if(!points) throw new Error('SVG curve exceeds the supported sampling budget or is malformed.');
  return points;
}
