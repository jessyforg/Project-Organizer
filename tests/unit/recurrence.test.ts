import { describe, expect, it } from 'vitest';
import {
  describeRule,
  nextAfterCompletion,
  nextOccurrence,
  occurrencesBetween,
  recurrenceRuleSchema,
  type RecurrenceRule,
} from '../../src/shared/recurrence';

const rule = (
  r: Partial<RecurrenceRule> & Pick<RecurrenceRule, 'frequency' | 'start'>,
): RecurrenceRule => ({ interval: 1, mode: 'schedule', ...r });

describe('occurrencesBetween', () => {
  it('steps days from the start, not from the range', () => {
    const r = rule({ frequency: 'daily', interval: 3, start: '2026-01-30' });
    expect(occurrencesBetween(r, '2026-01-30', '2026-02-06')).toEqual([
      '2026-01-30',
      '2026-02-02',
      '2026-02-05',
    ]);
    expect(occurrencesBetween(r, '2026-02-01', '2026-02-06')).toEqual(['2026-02-02', '2026-02-05']);
  });

  it('repeats weekly on the chosen weekdays, every other week', () => {
    const r = rule({ frequency: 'weekly', interval: 2, weekdays: [1, 4], start: '2026-11-16' });
    expect(occurrencesBetween(r, '2026-11-01', '2026-12-05')).toEqual([
      '2026-11-16',
      '2026-11-19',
      '2026-11-30',
      '2026-12-03',
    ]);
  });

  it('uses the start weekday when none are chosen', () => {
    const r = rule({ frequency: 'weekly', start: '2026-11-18' });
    expect(occurrencesBetween(r, '2026-11-18', '2026-12-02')).toEqual([
      '2026-11-18',
      '2026-11-25',
      '2026-12-02',
    ]);
  });

  it('keeps the day of the month, using the last day of short months', () => {
    const r = rule({ frequency: 'monthly', start: '2026-01-31' });
    expect(occurrencesBetween(r, '2026-01-01', '2026-04-30')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });

  it('repeats 29 February on the 28th in other years', () => {
    const r = rule({ frequency: 'yearly', start: '2028-02-29' });
    expect(occurrencesBetween(r, '2029-01-01', '2032-12-31')).toEqual([
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });

  it('stops at an inclusive end date and at the limit', () => {
    const r = rule({ frequency: 'daily', start: '2026-03-01', end: '2026-03-03' });
    expect(occurrencesBetween(r, '2026-01-01', '2026-12-31')).toEqual([
      '2026-03-01',
      '2026-03-02',
      '2026-03-03',
    ]);
    expect(
      occurrencesBetween(
        rule({ frequency: 'daily', start: '2026-01-01' }),
        '2026-01-01',
        '2026-12-31',
        5,
      ),
    ).toHaveLength(5);
  });
});

describe('next dates', () => {
  it('finds the next date after a day', () => {
    const r = rule({ frequency: 'weekly', weekdays: [1, 4], start: '2026-11-16' });
    expect(nextOccurrence(r, '2026-11-16')).toBe('2026-11-19');
    expect(nextOccurrence(r, '2026-11-19')).toBe('2026-11-23');
    expect(nextOccurrence({ ...r, end: '2026-11-20' }, '2026-11-19')).toBeNull();
  });

  it('counts from the completion day in completion mode', () => {
    expect(
      nextAfterCompletion(
        rule({ frequency: 'daily', interval: 2, mode: 'completion', start: '2026-11-01' }),
        '2026-11-20',
      ),
    ).toBe('2026-11-22');
    expect(
      nextAfterCompletion(
        rule({ frequency: 'weekly', mode: 'completion', start: '2026-11-01' }),
        '2026-11-20',
      ),
    ).toBe('2026-11-27');
    expect(
      nextAfterCompletion(
        rule({ frequency: 'monthly', mode: 'completion', start: '2026-11-01' }),
        '2027-01-31',
      ),
    ).toBe('2027-02-28');
    expect(
      nextAfterCompletion(
        rule({ frequency: 'daily', mode: 'completion', start: '2026-11-01', end: '2026-11-20' }),
        '2026-11-20',
      ),
    ).toBeNull();
  });
});

describe('describeRule', () => {
  it('says what the rule does', () => {
    expect(describeRule(rule({ frequency: 'daily', start: '2026-01-01' }))).toBe('Every day');
    expect(describeRule(rule({ frequency: 'daily', interval: 3, start: '2026-01-01' }))).toBe(
      'Every 3 days',
    );
    expect(describeRule(rule({ frequency: 'weekly', weekdays: [4, 1], start: '2026-11-16' }))).toBe(
      'Every week on Mon and Thu',
    );
    expect(
      describeRule(
        rule({ frequency: 'weekly', weekdays: [1, 3, 5], interval: 2, start: '2026-11-16' }),
      ),
    ).toBe('Every 2 weeks on Mon, Wed, and Fri');
    expect(describeRule(rule({ frequency: 'weekly', start: '2026-11-20' }))).toBe(
      'Every week on Fri',
    );
    expect(describeRule(rule({ frequency: 'monthly', start: '2026-01-31' }))).toBe(
      'Every month on day 31 (or the last day)',
    );
    expect(describeRule(rule({ frequency: 'monthly', interval: 2, start: '2026-01-05' }))).toBe(
      'Every 2 months on day 5',
    );
    expect(describeRule(rule({ frequency: 'yearly', start: '2028-02-29' }))).toBe(
      'Every year on 29 Feb (28 Feb in other years)',
    );
    expect(
      describeRule(
        rule({ frequency: 'daily', mode: 'completion', interval: 2, start: '2026-01-01' }),
      ),
    ).toBe('Every 2 days after completion');
    expect(describeRule(rule({ frequency: 'daily', start: '2026-01-01', end: '2027-03-01' }))).toBe(
      'Every day until 1 Mar 2027',
    );
  });
});

describe('recurrenceRuleSchema', () => {
  it('refuses impossible rules', () => {
    const ok = { frequency: 'daily', interval: 1, mode: 'schedule', start: '2026-01-01' };
    expect(recurrenceRuleSchema.safeParse(ok).success).toBe(true);
    expect(recurrenceRuleSchema.safeParse({ ...ok, interval: 0 }).success).toBe(false);
    expect(recurrenceRuleSchema.safeParse({ ...ok, interval: 100 }).success).toBe(false);
    expect(recurrenceRuleSchema.safeParse({ ...ok, weekdays: [7] }).success).toBe(false);
    expect(recurrenceRuleSchema.safeParse({ ...ok, end: '2025-12-31' }).success).toBe(false);
  });
});
