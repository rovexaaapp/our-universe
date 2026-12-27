export const galaxyCenterX=-.86;

export function memoryStarPosition(index,count,compact) {
  const arms=3;
  const distance=.14+.77*((Math.floor(index/arms)+.5)/Math.ceil(count/arms));
  const angle=index%arms*(Math.PI*2)/arms+distance*(Math.PI*2)*.88;
  const x=Math.cos(angle)*distance*6.55;
  return [
    galaxyCenterX+x*(compact ? .64 : 1),
    Math.sin(angle)*distance*3.6+x*.22,
    3.35+Math.cos(angle)*distance*.55,
  ];
}

export function hiddenMemoryPositions(compact) {
  return compact?
    [[-2.36,1.68,4.2],[2.22,1.47,4.5],[2.75,-1.15,4.4]]:
    [[-4.8,2.7,4.2],[4.8,1.8,4.5],[2.7,-2.8,4.4]];
}
