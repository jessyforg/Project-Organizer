// Reads the latest GitHub release at build time so the Download page always links to the real installer.
// Every failure path returns null: a missing release must never break the build (it shows "Coming soon").

export type Release = {
  version: string;
  date: Date;
  sizeBytes: number;
  downloadUrl: string;
  fileName: string;
  pageUrl: string;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Turns GitHub's release JSON into a Release, or null if it is malformed or has no .exe installer. */
export function pickRelease(json: unknown): Release | null {
  if (!isObject(json)) return null;
  const { tag_name, published_at, html_url, assets } = json;
  if (
    typeof tag_name !== 'string' ||
    typeof published_at !== 'string' ||
    typeof html_url !== 'string'
  )
    return null;
  if (!Array.isArray(assets)) return null;

  // Only a Windows installer counts: a release with just source archives is "no release" (no broken button).
  const asset = assets.find(
    (a) => isObject(a) && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe'),
  );
  if (!asset || typeof asset.size !== 'number' || typeof asset.browser_download_url !== 'string')
    return null;

  const date = new Date(published_at);
  if (Number.isNaN(date.getTime())) return null;

  return {
    version: tag_name.replace(/^v/, ''),
    date,
    sizeBytes: asset.size,
    downloadUrl: asset.browser_download_url,
    fileName: asset.name as string,
    pageUrl: html_url,
  };
}

// One lookup per repo per build, so the Home and Download pages share a single API call and always agree.
const cache = new Map<string, Promise<Release | null>>();

/** Empties the cache. Only the tests need this, to keep each test independent. */
export function clearReleaseCache(): void {
  cache.clear();
}

/** Fetches the latest published release (once per repo). Drafts are ignored by GitHub, so a draft means null. */
export function fetchLatestRelease(repo: string): Promise<Release | null> {
  let result = cache.get(repo);
  if (!result) {
    result = lookupLatestRelease(repo);
    cache.set(repo, result);
  }
  return result;
}

async function lookupLatestRelease(repo: string): Promise<Release | null> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
  // The token is recommended: it raises the API rate limit. It is never logged.
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
      // A hung connection must not stall the build; the timeout rejects and we fall back to null.
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.warn(
        `Latest release lookup failed with status ${res.status}; showing "Coming soon".`,
      );
      return null;
    }
    return pickRelease(await res.json());
  } catch (err) {
    console.warn(
      `Latest release lookup failed (${err instanceof Error ? err.message : 'unknown error'}); showing "Coming soon".`,
    );
    return null;
  }
}

/** Formats a byte count as megabytes with one decimal, e.g. "98.4 MB". */
export function formatBytes(n: number): string {
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
