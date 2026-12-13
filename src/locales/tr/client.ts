// Browser stand-in for ./index (swapped in next.config.js): the dictionary is not bundled into pages,
// it arrives once from /api/i18n when the language is Turkish.
export const TR: Record<string, string> = (globalThis as { __TR?: Record<string, string> }).__TR ?? {};
