// A moon drawn from the real phase: the edge of the light is the true ellipse for that angle.
const SEAS = [[38, 34, 13, 10], [58, 30, 9, 8], [66, 42, 9, 8], [30, 52, 11, 14], [46, 60, 8, 6], [74, 56, 6, 8], [60, 70, 5, 4], [24, 36, 6, 6]];
let n = 0;
export function moonSvg(p, {small = false, south = false} = {}) {
  const c = Math.cos(2 * Math.PI * p), rx = Math.abs(c) * 46, waxing = p < .5, id = 'm' + ++n;
  const lit = `M50 4A46 46 0 0 ${waxing ? 1 : 0} 50 96A${rx.toFixed(2)} 46 0 0 ${(waxing ? c > 0 : c < 0) ? 0 : 1} 50 4Z`;
  return `<svg class="moon${small ? ' sm' : ''}" viewBox="0 0 100 100" aria-hidden="true"${south ? ' style="transform:rotate(180deg)"' : ''}>
    <defs><radialGradient id="${id}g" cx=".42" cy=".38" r=".68"><stop offset="0" stop-color="#fffaf0"/><stop offset=".75" stop-color="#efe2bd"/><stop offset="1" stop-color="#c9b88d"/></radialGradient><clipPath id="${id}c"><path d="${lit}"/></clipPath></defs>
    <circle cx="50" cy="50" r="46" fill="rgba(190,215,245,.16)"/><g clip-path="url(#${id}c)"><circle cx="50" cy="50" r="46" fill="url(#${id}g)"/>${small ? '' : SEAS.map(([x, y, a, b]) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="#a3936f" opacity=".34"/>`).join('')}</g></svg>`;
}
