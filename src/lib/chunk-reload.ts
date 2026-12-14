// After a new release, a tab still running the old version may ask for code files that no longer exist
// (ChunkLoadError). Reloading once loads the new version; a session flag stops a reload loop.
const KEY = 'imeceos.chunkReload';

export function isChunkError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null;
  const text = `${e?.name ?? ''} ${e?.message ?? ''}`;
  return /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(text);
}

/** Reloads the page once per tab session for a chunk error. Returns true when a reload was started. */
export function reloadOnChunkError(error: unknown): boolean {
  if (typeof window === 'undefined' || !isChunkError(error)) return false;
  try {
    if (sessionStorage.getItem(KEY)) return false;
    sessionStorage.setItem(KEY, '1');
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
