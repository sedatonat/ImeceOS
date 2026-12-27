import { forwardRef, type ComponentProps } from 'react';
import type PublicLink from 'next/link';
import AppLink from 'next/dist/client/app-dir/link';

const NextLink = AppLink as typeof PublicLink; // the inner file does not list what an <a> takes

/**
 * Every `next/link` import resolves here (next.config.js). Next prepares each visible link in advance; every screen
 * here is built from live data, so opening one page asked the server for a dozen more and slowed all of them.
 * A page is now fetched when it is clicked. Write `prefetch` on a link to have that one prepared in advance.
 */
const Link = forwardRef<HTMLAnchorElement, ComponentProps<typeof NextLink>>(function Link({ prefetch = false, ...props }, ref) {
  return <NextLink ref={ref} prefetch={prefetch} {...props} />;
});
export default Link;
