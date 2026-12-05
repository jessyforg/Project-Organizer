import { describe, expect, it } from 'vitest';
import { isoDateSchema } from '../../src/shared/schemas';

describe('isoDateSchema', () => {
  // A date field passes through these while the year 2026 is being typed (ADR-0030).
  it.each(['0002-12-07', '0020-12-07', '0202-12-07', '1899-12-31'])(
    'refuses %s, whose year is too early to be meant',
    (value) => {
      const result = isoDateSchema.safeParse(value);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toBe('Use a year from 1900 onwards.');
    },
  );

  it.each(['1900-01-01', '2026-12-07', '2028-02-29'])('accepts %s', (value) => {
    expect(isoDateSchema.safeParse(value).success).toBe(true);
  });

  it('still refuses days that do not exist', () => {
    const result = isoDateSchema.safeParse('2026-02-30');
    expect(result.error?.issues[0]?.message).toBe('This date does not exist.');
  });
});
