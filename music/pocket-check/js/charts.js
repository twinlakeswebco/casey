// <!-- Code by Twin Lakes Web Co. -->
const INK = '#242424', MUTED = '#5b574f', GRID = '#d9d6d0', ORANGE = '#a9441c', GREEN = '#55634a';
function setup(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return null;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr); ctx.font = '11px Inter, sans-serif'; ctx.textBaseline = 'middle';
  return { ctx, w, h, left:46, right:w-18, top:15, bottom:h-26 };
}
function axes(g, ticks, y, unit, last, first = '1') {
  const {ctx,left,right,top,bottom} = g;
  ctx.lineWidth = 1; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
  for (const tick of ticks) {
    const pos = y(tick); ctx.strokeStyle = GRID;
    ctx.beginPath(); ctx.moveTo(left,pos); ctx.lineTo(right,pos); ctx.stroke();
    ctx.fillText(tick + unit, left - 5, pos);
  }
  ctx.fillStyle = MUTED; ctx.textAlign = 'left'; ctx.fillText(String(first),left,bottom+14);
  ctx.textAlign = 'right'; ctx.fillText(String(last),right,bottom+14);
  ctx.strokeStyle = GRID;ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,bottom);ctx.stroke();
}
export function drawTiming(canvas, rows, selected = -1) {
  const g = setup(canvas); if (!g || !rows.length) return;
  const {ctx,left,right,top,bottom} = g;
  const max = Math.max(50, Math.ceil(Math.max(...rows.map(r => Math.abs(r.error ?? 0))) / 25) * 25);
  const y = v => top + (max - v) / (2 * max) * (bottom - top);
  const x = i => left + (right-left) * i / Math.max(1, rows.length-1);
  axes(g,[-max,0,max],y,'',rows.length);
  ctx.strokeStyle=INK; ctx.beginPath();ctx.moveTo(left,y(0));ctx.lineTo(right,y(0));ctx.stroke();
  if (selected >= 0) {ctx.strokeStyle='#918b80';ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(x(selected),top);ctx.lineTo(x(selected),bottom);ctx.stroke();ctx.setLineDash([]);}
  for (const r of rows) {
    const px=x(r.index), py=y(r.error ?? 0);
    ctx.fillStyle=r.error === null ? MUTED : r.error < 0 ? ORANGE : GREEN;
    if (r.error === null) {
      ctx.strokeStyle=MUTED;ctx.beginPath();ctx.moveTo(px-3,py-3);ctx.lineTo(px+3,py+3);ctx.moveTo(px+3,py-3);ctx.lineTo(px-3,py+3);ctx.stroke();
    } else {
      ctx.beginPath();ctx.arc(px,py,r.index===selected?5:Math.min(3.5,Math.max(1.6,(right-left)/rows.length*.4)),0,Math.PI*2);ctx.fill();
    }
  }
}
export function drawTempo(canvas, points, target, count) {
  const g = setup(canvas); if (!g) return;
  const {ctx,left,right,top,bottom} = g;
  const spread = Math.max(5,Math.ceil(Math.max(0,...points.map(p=>Math.abs(p.bpm-target)))/5)*5);
  const y = v => top+(target+spread-v)/(spread*2)*(bottom-top);
  const x = i => left+(right-left)*i/Math.max(1,count-1);
  axes(g,[target-spread,target,target+spread],y,'',count);
  ctx.strokeStyle=ORANGE;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(left,y(target));ctx.lineTo(right,y(target));ctx.stroke();ctx.setLineDash([]);
  if (!points.length) { ctx.fillStyle=MUTED;ctx.textAlign='center';ctx.fillText('Not enough taps to estimate tempo',(left+right)/2,(top+bottom)/2);return; }
  ctx.strokeStyle=GREEN;ctx.lineWidth=2;ctx.beginPath();points.forEach((p,i)=> i?ctx.lineTo(x(p.index),y(p.bpm)):ctx.moveTo(x(p.index),y(p.bpm)));ctx.stroke();
  if(points.length===1){ctx.fillStyle=GREEN;ctx.beginPath();ctx.arc(x(points[0].index),y(points[0].bpm),4,0,7);ctx.fill();}
}
export function drawHistory(canvas, rows) {
  const g = setup(canvas); if (!g) return;
  const {ctx,left,right,top,bottom}=g;
  const items=rows.slice(0,20).reverse(), y=v=> bottom-v/100*(bottom-top);
  const x=i=>left+(right-left)*i/Math.max(1,items.length-1);
  axes(g,[0,50,100],y,'',items.length);
  ctx.strokeStyle=GREEN;ctx.lineWidth=2;ctx.beginPath();items.forEach((r,i)=>i?ctx.lineTo(x(i),y(r.score)):ctx.moveTo(x(i),y(r.score)));ctx.stroke();
  ctx.fillStyle=GREEN;items.forEach((r,i)=>{ctx.beginPath();ctx.arc(x(i),y(r.score),3,0,7);ctx.fill();});
}
