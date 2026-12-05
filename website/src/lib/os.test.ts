// Tests for OS detection, including browsers without userAgentData (Review Focus 5).
import { describe, expect, it } from 'vitest';
import { detectOs } from './os';

describe('detectOs', () => {
  it('uses platform first', () => {
    expect(detectOs('Windows', '')).toBe('windows');
  });
  it('falls back to the user agent', () => {
    expect(detectOs(undefined, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari')).toBe(
      'mac',
    );
    expect(detectOs(undefined, 'Mozilla/5.0 (X11; Linux x86_64) Firefox')).toBe('linux');
    expect(detectOs(undefined, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome')).toBe('windows');
  });
  it('treats Android and iOS as other', () => {
    expect(detectOs(undefined, 'Mozilla/5.0 (Linux; Android 14; Pixel) Chrome')).toBe('other');
    expect(detectOs(undefined, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(
      'other',
    );
    expect(detectOs(undefined, 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('other');
  });
  it('returns other when nothing matches', () => {
    expect(detectOs(undefined, '')).toBe('other');
  });
});
