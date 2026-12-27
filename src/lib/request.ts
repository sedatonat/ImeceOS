// What the browser sent with this request, readable in the middle of a sentence. Since Next 15 cookies() and headers()
// give promises only, while tx() and fail() are called in thousands of places that cannot wait. The store of Next behind
// both is read directly instead (tests/did.test.mjs notices when an update of Next moves it).
// It does not tell Next that a page depends on the visitor: a page or a layout asks getLang() or cookies() for that.
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external.js';

const request = () => { const s = workUnitAsyncStorage?.getStore(); return s?.type === 'request' ? s : undefined; };
export const sentCookie = (name: string) => request()?.cookies.get(name)?.value;
export const sentHeader = (name: string) => request()?.headers.get(name) ?? undefined;
