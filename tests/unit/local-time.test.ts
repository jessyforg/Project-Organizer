import { describe, expect, it } from 'vitest';
import { instantToZoned, reminderMoment, zonedToInstant } from '../../src/shared/local-time';

describe('zonedToInstant', () => {
  it('turns a local date and time into the instant, for zones on both sides of UTC', () => {
    expect(zonedToInstant('2026-06-01', '09:00', 'Europe/London')).toBe('2026-06-01T08:00:00.000Z');
    expect(zonedToInstant('2026-01-15', '09:00', 'America/New_York')).toBe(
      '2026-01-15T14:00:00.000Z',
    );
    expect(zonedToInstant('2026-01-15', '09:00', 'Asia/Kolkata')).toBe('2026-01-15T03:30:00.000Z');
    expect(zonedToInstant('2026-01-15', '09:00', 'UTC')).toBe('2026-01-15T09:00:00.000Z');
  });

  it('moves a time skipped by daylight saving to the first valid minute', () => {
    // On 29 March 2026 London clocks jump from 01:00 to 02:00.
    expect(zonedToInstant('2026-03-29', '01:30', 'Europe/London')).toBe('2026-03-29T01:00:00.000Z');
  });

  it('uses the first of two repeated times when clocks go back', () => {
    // On 25 October 2026 London clocks go back from 02:00 to 01:00; 01:30 happens twice.
    expect(zonedToInstant('2026-10-25', '01:30', 'Europe/London')).toBe('2026-10-25T00:30:00.000Z');
  });
});

describe('instantToZoned', () => {
  it('round-trips', () => {
    expect(instantToZoned('2026-06-01T08:00:00.000Z', 'Europe/London')).toEqual({
      date: '2026-06-01',
      time: '09:00',
    });
    expect(instantToZoned('2026-01-15T03:30:00.000Z', 'Asia/Kolkata')).toEqual({
      date: '2026-01-15',
      time: '09:00',
    });
  });
});

describe('reminderMoment', () => {
  it('counts days before the due date, at a local time', () => {
    expect(reminderMoment('2026-06-02', 1, '09:00', 'Europe/London')).toBe(
      '2026-06-01T08:00:00.000Z',
    );
    expect(reminderMoment('2026-03-01', 0, '23:30', 'America/New_York')).toBe(
      '2026-03-02T04:30:00.000Z',
    );
  });
});
