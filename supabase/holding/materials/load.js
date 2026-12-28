/*
 * Reads lines.txt (group;price in TRY;at size;exponent;quantity from;to;description with choices) and gives every description with its
 * group, price and quantities. The descriptions were asked at malzemekodu.com through /api/stock-codes; 105_materials.sql
 * then joins them to the codes that came back (stock_codes.attributes.asked). `$X=` lines are lists of sizes.
 */
function materials(source) {
  const lists = {}, out = new Map();
  for (const line of source.trim().split('\n')) {
    if (line[0] === '$') { lists[line.slice(0, 2)] = line.slice(3); continue; }
    const [c, price, at, exp, lo, hi, ...rest] = line.split(';');
    const parts = rest.join(';').replace(/\$[A-Z]/g, (m) => lists[m]).split(/(\{[^}]*\})/);
    let all = [{ t: '', size: null }];
    for (const p of parts) {
      const choices = p[0] === '{' ? p.slice(1, -1).split('|') : [p];
      // The size is the first number among the choices; words before it do not count.
      all = all.flatMap((x) => choices.map((y) => {
        const n = p[0] === '{' && x.size === null ? y.match(/^[^\d]{0,3}(\d+(?:[.,]\d+)?)/) : null;
        return { t: x.t + y, size: n ? Number(n[1].replace(',', '.')) : x.size };
      }));
    }
    for (const x of all) {
      const cable = x.t.match(/^(?:Güç|Kumanda|Orta gerilim) kablosu.* (\d+)x(\d+(?:,\d+)?)/);
      const size = cable ? cable[1] * cable[2].replace(',', '.') : x.size ?? Number(at);
      let p = price * (size / at) ** exp;
      if (/paslanmaz|AISI 3/i.test(x.t) && !/^Paslanmaz/.test(x.t)) p *= 2.6;
      if (!out.has(x.t)) out.set(x.t, [Number(c), Math.max(0.5, Math.round(p * 100) / 100), Number(lo), Number(hi)]);
    }
  }
  return out;
}
if (typeof module !== 'undefined') module.exports = { materials };
