// Tests for release parsing: the build must survive any GitHub answer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearReleaseCache, fetchLatestRelease, formatBytes, pickRelease } from './release';

const fixture = {
  tag_name: 'v1.0.0',
  published_at: '2026-12-01T10:00:00Z',
  html_url: 'https://github.com/jessyforg/Project-Organizer/releases/tag/v1.0.0',
  assets: [
    { name: 'source.zip', size: 10, browser_download_url: 'https://example.com/source.zip' },
    {
      name: 'Katha Setup 1.0.0.exe',
      size: 103179264,
      browser_download_url: 'https://example.com/Katha%20Setup%201.0.0.exe',
    },
    { name: 'latest.yml', size: 5, browser_download_url: 'https://example.com/latest.yml' },
  ],
};

describe('pickRelease', () => {
  it('reads the version, size and the first .exe asset', () => {
    const r = pickRelease(fixture);
    expect(r).toMatchObject({
      version: '1.0.0',
      sizeBytes: 103179264,
      fileName: 'Katha Setup 1.0.0.exe',
      downloadUrl: 'https://example.com/Katha%20Setup%201.0.0.exe',
      pageUrl: fixture.html_url,
    });
    expect(r?.date.toISOString()).toBe('2026-12-01T10:00:00.000Z');
  });

  it('works with the real asset name Katha-Setup.exe, in any case', () => {
    const r = pickRelease({
      ...fixture,
      assets: [
        {
          name: 'Katha-Setup.EXE',
          size: 113737340,
          browser_download_url: 'https://example.com/k.exe',
        },
      ],
    });
    expect(r?.fileName).toBe('Katha-Setup.EXE');
    expect(r?.sizeBytes).toBe(113737340);
  });

  it('returns null for an error body, null, or a release with no .exe', () => {
    expect(pickRelease({ message: 'Not Found' })).toBeNull();
    expect(pickRelease(null)).toBeNull();
    expect(pickRelease({ ...fixture, assets: [fixture.assets[0]] })).toBeNull();
  });
});

describe('fetchLatestRelease', () => {
  beforeEach(() => clearReleaseCache());
  afterEach(() => vi.unstubAllGlobals());

  it('returns null when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await fetchLatestRelease('a/b')).toBeNull();
  });

  it('returns null when the request times out (AbortError)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('The operation was aborted', 'AbortError')),
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await fetchLatestRelease('a/b')).toBeNull();
  });

  it('returns null on a non-OK status such as 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await fetchLatestRelease('a/b')).toBeNull();
  });

  it('makes one fetch for repeated calls with the same repo', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => fixture });
    vi.stubGlobal('fetch', fetchMock);
    const [a, b] = await Promise.all([fetchLatestRelease('c/d'), fetchLatestRelease('c/d')]);
    await fetchLatestRelease('c/d');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it('returns the release on success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => fixture }));
    expect((await fetchLatestRelease('a/b'))?.version).toBe('1.0.0');
  });
});

describe('formatBytes', () => {
  it('formats MB with one decimal', () => {
    expect(formatBytes(103179264)).toBe('98.4 MB');
  });
});
