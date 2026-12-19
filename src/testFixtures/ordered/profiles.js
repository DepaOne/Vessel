// Synthetic millimetre fixtures; physical y points upwards. Never client data.
const points = pairs => pairs.map(([x,y]) => ({x,y}));
export const validProfiles = Object.fromEntries(Object.entries({
  cylinder: [[0,0],[46,0],[46,59]],
  conventionalCustom: [[0,0],[30,0],[38,8],[46,59]],
  bowl: [[0,0],[12,0],[24,5],[38,20],[46,35]],
  flatBase: [[0,0],[10,0],[30,0],[46,0],[46,59]],
  recessed: [[0,3],[15,3],[30,0],[36,0],[46,8],[46,59]],
  horizontalFoot: [[0,3],[20,2],[30,0],[36,0],[40,4],[46,59]],
  equalHeights: [[0,0],[10,0],[20,0],[30,10],[40,10],[46,59]],
  reversal: [[0,0],[30,0],[40,20],[44,17],[46,59]],
  ledge: [[0,0],[30,0],[30,20],[40,20],[46,59]],
  neck: [[0,0],[30,0],[46,35],[30,50],[30,59]],
  rimBelowHighest: [[0,3],[20,0],[35,0],[46,40],[35,59],[28,48],[36,45]],
  deepRecess: [[0,18],[15,18],[30,0],[36,0],[46,8],[46,59]],
  reentrantCorner: [[0,0],[30,0],[45,40],[32,22],[46,59]],
  reversals: [[0,3],[15,2],[25,0],[30,0],[35,10],[38,8],[40,20],[43,18],[46,59]]
}).map(([name,p]) => [name,points(p)]));
export const invalidProfiles = {
  selfIntersection: points([[0,0],[40,40],[10,40],[40,0],[46,59]]),
  axisCrossing: points([[0,0],[-2,3],[46,59]]),
  degenerate: points([[0,0],[30,0],[30,0],[46,59]]),
  nonFinite: points([[0,0],[NaN,2],[46,59]]),
  insufficient: points([[0,0]])
};

export const curvedRecessEditor = {
  sectionKind:'complete-exterior', mirror:true, lockRight:true,
  anchors:[
    {x:0,y:56,c2:{x:12,y:56}},
    {x:30,y:59,c1:{x:24,y:59}},
    {x:36,y:59,c2:{x:43,y:59}},
    {x:46,y:51,c1:{x:46,y:56}},
    {x:46,y:0}
  ]
};
