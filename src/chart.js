// 單一數列的折線圖（SVG 字串）：線條用品牌色，只標最新一點和上下界；手指或滑鼠移上去看每週的數字
const W = 340, H = 132, L = 6, R = 12, T = 16, B = 20;
export function lineChart(data, { name, format }) {
  const vs = data.map(d => d.v); let lo = Math.min(...vs), hi = Math.max(...vs); if (lo > 0 && lo < hi * 0.7) lo = 0; if (hi < 0) hi = 0; if (hi === lo) hi = lo + 1;
  const x = (i) => L + i / Math.max(1, data.length - 1) * (W - L - R), y = (v) => T + (hi - v) / (hi - lo) * (H - T - B); const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(d.v).toFixed(1)}`), n = data.length - 1, zero = lo <= 0 && hi >= 0;
  const cur = data[n], dif = cur.v - data[n - 1].v;
  return `<figure class="line" data-pts="${data.map((d, i) => [x(i).toFixed(1), y(d.v).toFixed(1), d.label, format(d.v)].join('|')).join(';')}">
    <figcaption>${name} <b>${format(cur.v)}</b> <span class="${dif < 0 ? 'neg' : 'pos'}">${dif === 0 ? '跟上週一樣' : `比上週${dif > 0 ? '多' : '少'} ${format(Math.abs(dif))}`}</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${name}走勢，最近 ${data.length} 週，從 ${format(data[0].v)} 到 ${format(cur.v)}">
      <line class="g" x1="${L}" x2="${W - R}" y1="${y(hi)}" y2="${y(hi)}"/><text x="${L}" y="${y(hi) - 4}">${format(hi)}</text>${zero ? `<line class="z" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>` : ''}
      <polyline points="${pts.join(' ')}"/><circle cx="${x(n)}" cy="${y(cur.v)}" r="4.5"/>
      <text x="${L}" y="${H - 5}">${data[0].label}</text><text x="${W - R}" y="${H - 5}" text-anchor="end">${cur.label}</text>
      <g class="cur" visibility="hidden"><line y1="${T}" y2="${H - B}"/><circle r="4.5"/></g></svg><div class="tip" hidden></div></figure>`;
}
export function bindChart(root) {
  root.querySelectorAll('figure.line').forEach(f => {
    const P = f.dataset.pts.split(';').map(q => { const [x, y, l, t] = q.split('|'); return { x: +x, y: +y, l, t }; }), svg = f.querySelector('svg'), g = f.querySelector('.cur'), tip = f.querySelector('.tip');
    const move = (e) => { const r = svg.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * W; const p = P.reduce((a, b) => Math.abs(b.x - u) < Math.abs(a.x - u) ? b : a); g.setAttribute('visibility', 'visible'); const ln = g.querySelector('line'), c = g.querySelector('circle'); ln.setAttribute('x1', p.x); ln.setAttribute('x2', p.x); c.setAttribute('cx', p.x); c.setAttribute('cy', p.y); tip.hidden = false; tip.textContent = `${p.l}　${p.t}`; tip.style.left = `${Math.max(18, Math.min(82, p.x / W * 100))}%`; };
    svg.onpointermove = svg.onpointerdown = move; svg.onpointerleave = () => { g.setAttribute('visibility', 'hidden'); tip.hidden = true; };
  });
}
