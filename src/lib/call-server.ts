import { callServer as send } from 'next/dist/client/sequential-call-server';
import { isRedirectError } from 'next/dist/client/components/redirect-error';

/**
 * Sends a server action from the browser. next.config.js puts this file in the place of Next's own `client/app-call-server`.
 * An action that ends with `ok()`, `fail()` or `redirect()` has already moved the router to its address when it answers. Next still
 * rejects it since version 15, only to draw the page again from nothing: rows added in the browser, open parts and what was typed
 * into other forms would be lost with every save, also with a refused one. Here such an action is simply done, as it was in version 14.
 */
export async function callServer(id: string, args: any[]): Promise<unknown> {
  try { return await send(id, args); } catch (e) {
    if (isRedirectError(e) && 'handled' in e) return undefined;
    throw e;
  }
}
