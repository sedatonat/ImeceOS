'use client';
import { useEffect, useRef } from 'react';

const still = () => document.documentElement.getAttribute('data-motion') === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Orange pill that slides like a drop between the choices of its parent (menu rows, segment buttons).
 * It follows the child matching `target`; on a move it stretches over both places, then springs back.
 */
export function LiquidPill({ target }: { target: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<[number, number, number, number] | null>(null);
  const place = () => {
    const el = ref.current, box = el?.parentElement;
    if (!el || !box) return;
    const on = box.querySelector<HTMLElement>(target);
    if (!on) { el.style.opacity = '0'; last.current = null; return; }
    const a = on.getBoundingClientRect(), b = box.getBoundingClientRect();
    const now: [number, number, number, number] = [a.left - b.left + box.scrollLeft - box.clientLeft, a.top - b.top + box.scrollTop - box.clientTop, a.width, a.height];
    const css = ([x, y, w, h]: number[]) => ({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    const was = last.current;
    Object.assign(el.style, css(now), { opacity: '1' });
    box.dataset.liquid = 'on';
    if (was && was.some((v, i) => Math.abs(v - now[i]) > 1) && !still()) {
      const x = Math.min(was[0], now[0]), y = Math.min(was[1], now[1]);
      const span = [x, y, Math.max(was[0] + was[2], now[0] + now[2]) - x, Math.max(was[1] + was[3], now[1] + now[3]) - y];
      el.animate([{ ...css(was) }, { ...css(span), offset: 0.42 }, { ...css(now), transform: 'scale(1.05,.93)', offset: 0.78 }, { ...css(now), transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.3,.7,.3,1)' });
    }
    last.current = now;
  };
  useEffect(place);
  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const ro = new ResizeObserver(place);
    ro.observe(box);
    document.fonts?.ready.then(place);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <span ref={ref} aria-hidden className="liquid-pill" />;
}

const MAX = 14;
const FRAG = `precision highp float;
uniform vec2 res; uniform float t, k, wob, dark; uniform vec4 box[${MAX}]; uniform float rad[${MAX}]; uniform vec3 base;
float smin(float a, float b){ float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * .25; }
float sdf(vec2 p){
  p += wob * vec2(sin(p.y * .022 + t * 5.0), cos(p.x * .02 + t * 4.0));
  float d = 1e5;
  for (int i = 0; i < ${MAX}; i++) {
    if (box[i].z <= 0.0) continue;
    vec2 q = abs(p - box[i].xy) - box[i].zw + rad[i];
    d = smin(d, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad[i]);
  }
  return d;
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  float inside = 1.0 - smoothstep(-.6, .6, sdf(p));
  float lo = 1.0 - smoothstep(-16.0, 18.0, sdf(p - vec2(9.0, 11.0)));
  float hi = 1.0 - smoothstep(-16.0, 18.0, sdf(p + vec2(9.0, 9.0)));
  vec3 outc = mix(base, vec3(1.0), hi * mix(.8, .06, dark));
  outc = mix(outc, mix(vec3(.57, .635, .6), vec3(0.0), dark), lo * mix(.5, .45, dark));
  gl_FragColor = vec4(mix(outc, base, inside), 1.0);
}`;

/**
 * Opening: one drop in the middle grows, splits and settles into the cards of the page.
 * The cover is drawn by the server and fades by itself (CSS), so the page is never left hidden if this code does not run.
 */
export function LiquidIntro() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const end = () => { root.style.animation = 'none'; root.style.transition = 'opacity .28s'; root.style.opacity = '0'; setTimeout(() => { root.style.display = 'none'; }, 300); };
    document.cookie = 'liq=1; path=/; max-age=1800; samesite=lax';
    if (still()) { root.style.display = 'none'; return; }
    const cv = document.createElement('canvas');
    const gl = cv.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) { end(); return; }
    const W = innerWidth, H = innerHeight;
    cv.width = W; cv.height = H;
    gl.viewport(0, 0, W, H);
    cv.style.cssText = 'width:100%;height:100%;display:block';
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { end(); return; }
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(pr, n);
    const css = getComputedStyle(document.documentElement);
    const base = css.getPropertyValue('--c-canvas').trim().split(/\s+/).map((v) => Number(v) / 255);
    gl.uniform2f(u('res'), W, H); gl.uniform3f(u('base'), base[0], base[1], base[2]); gl.uniform1f(u('dark'), css.colorScheme.includes('dark') ? 1 : 0);
    const uBox = u('box[0]'), uRad = u('rad[0]'), uT = u('t'), uK = u('k'), uW = u('wob');
    // The outer cards only (a card inside a card comes with it), as they stand on the screen now.
    const all = [...document.querySelectorAll<HTMLElement>('.side-rail, .card')].filter((e) => !e.parentElement?.closest('.card'));
    const goal = all.map((e) => ({ r: e.getBoundingClientRect(), rad: parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0 }))
      .filter(({ r }) => r.width > 8 && r.height > 8 && r.top < H && r.bottom > 0).slice(0, MAX);
    if (!goal.length) { end(); return; }
    root.style.animation = 'none';
    root.replaceChildren(cv);
    const cx = W / 2, cy = H * 0.42, t0 = performance.now();
    const spring = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-6 * x) * Math.cos(7.5 * x) * (1 - x * x));
    const bx = new Float32Array(MAX * 4), rd = new Float32Array(MAX);
    let raf = 0;
    const draw = (now: number) => {
      const t = (now - t0) / 1000;
      const drop = 62 * spring(t / 0.45);
      goal.forEach(({ r, rad }, i) => {
        const p = spring((t - 0.42 - i * 0.035) / 0.85), m = (a: number, b: number) => a + (b - a) * p;
        bx.set([m(cx, r.left + r.width / 2), m(cy, r.top + r.height / 2), Math.max(0.5, m(drop, r.width / 2)), Math.max(0.5, m(drop, r.height / 2))], i * 4);
        rd[i] = Math.min(m(drop, rad), bx[i * 4 + 2], bx[i * 4 + 3]);
      });
      const late = Math.min(1, Math.max(0, (t - 0.55) / 0.7));
      gl.uniform4fv(uBox, bx); gl.uniform1fv(uRad, rd); gl.uniform1f(uT, t);
      gl.uniform1f(uK, 0.5 + 70 * (1 - late) ** 2); gl.uniform1f(uW, 7 * (1 - Math.min(1, t / 0.95)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (t < 1.45) raf = requestAnimationFrame(draw); else end();
    };
    raf = requestAnimationFrame(draw);
    // A background tab gets no frames; never keep the cover longer than this.
    const guard = setTimeout(end, 2600);
    return () => { cancelAnimationFrame(raf); clearTimeout(guard); };
  }, []);
  return <div ref={ref} aria-hidden className="liquid-intro" />;
}
