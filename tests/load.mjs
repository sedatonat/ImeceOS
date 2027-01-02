// Lets node load src/lib files that import the way Next does: "@/...", "next/..." and no file extension.
// Import this first, then load the source files with `await import(...)`.
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = new URL('../src/', import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    if (/^next\/[\w/-]+$/.test(spec) && !ctx.parentURL?.includes('/node_modules/')) return next(`${spec}.js`, ctx);
    const base = spec.startsWith('@/') ? new URL(spec.slice(2), src)
      : spec.startsWith('.') && ctx.parentURL?.startsWith(src.href) ? new URL(spec, ctx.parentURL) : null;
    if (base && !existsSync(fileURLToPath(base)) || base && !/\.\w+$/.test(base.pathname)) {
      for (const end of ['.ts', '.tsx', '/index.ts']) {
        const url = new URL(base.href + end);
        if (existsSync(fileURLToPath(url))) return next(url.href, ctx);
      }
    }
    return next(base && spec.startsWith('@/') ? base.href : spec, ctx);
  },
});
