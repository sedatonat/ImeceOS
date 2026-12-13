// L() for constants that keep codes next to labels: translates the labels only, so a code such as 'draft' or
// 'none' is never replaced even when the same word is a dictionary key.
import { tx } from './tx';

const CODE_PROPS = new Set(['key', 'code', 'en', 'tone', 'cls', 'c', 'kind', 'prefix', 'short', 'unit', 'party', 'resp', 'reply', 'doc_type', 'required_for', 'dot']);

/** In a [code, label, ...] row the first element is the code; very short strings are tone codes. */
export function LC<T>(value: T, row = false): T {
  if (typeof value === 'string') return (value.length > 2 ? tx(value) : value) as T;
  if (value === null || typeof value !== 'object') return value;
  const cache = row ? rowProxies : proxies;
  let p = cache.get(value as object);
  if (!p) cache.set(value as object, (p = new Proxy(value as object, {
    get: (o, k, r) => {
      const v = Reflect.get(o, k, r);
      if (typeof v === 'function' || (typeof k === 'string' && CODE_PROPS.has(k)) || (row && k === '0')) return v;
      return LC(v, Array.isArray(o) && Array.isArray(v));
    },
  })));
  return p as T;
}
const proxies = new WeakMap<object, object>(), rowProxies = new WeakMap<object, object>();
