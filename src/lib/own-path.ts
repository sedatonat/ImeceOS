/** A return address on this site, or null. A browser takes "//other.site", "/\other.site" and a tab between the slashes for another site. */
export const ownPath = (p: string | null | undefined): string | null => (p && /^\/(?![/\\])[^\\\t\r\n]*$/.test(p) ? p : null);
