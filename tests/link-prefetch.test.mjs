// Links must not prepare their pages in advance (src/components/Link.tsx); the setting once fell out silently because of its order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

test("our link comes before Next's own alias", () => {
  const config = createRequire(import.meta.url)('../next.config.js');
  const out = config.webpack({ plugins: [], resolve: { alias: { next: '/next' } } }, { isServer: true, webpack: {} });
  const [first] = Object.entries(out.resolve.alias);
  assert.equal(first[0], 'next/link$');
  assert.match(first[1], /src[\\/]components[\\/]Link\.tsx$/);
});
