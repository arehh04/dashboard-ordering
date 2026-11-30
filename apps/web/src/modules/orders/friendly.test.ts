import { describe, expect, it } from 'vitest';
import { daysUntil, dueText, primaryAction, secondaryActions, urgencyOf } from './friendly';

const TODAY = '2030-06-10';

describe('dueText', () => {
  it.each([
    ['2030-06-10', 'Due today'],
    ['2030-06-11', 'Due tomorrow'],
    ['2030-06-15', 'Due in 5 days'],
    ['2030-06-09', '1 day overdue'],
    ['2030-06-05', '5 days overdue'],
  ])('%s reads as "%s"', (due, text) => {
    expect(dueText(due, TODAY)).toBe(text);
  });

  it('counts calendar days across a month boundary', () => {
    expect(daysUntil('2030-07-01', '2030-06-30')).toBe(1);
  });
});

describe('urgencyOf', () => {
  it('uses plain words with fixed thresholds', () => {
    expect(urgencyOf(94)).toBe('Urgent');
    expect(urgencyOf(75)).toBe('Urgent');
    expect(urgencyOf(55)).toBe('Soon');
    expect(urgencyOf(49)).toBe('Normal');
  });
});

describe('card actions', () => {
  it('offers one obvious next step per status', () => {
    expect(primaryAction('PENDING')).toEqual({ to: 'IN_PROGRESS', text: 'Start' });
    expect(primaryAction('IN_PROGRESS')).toEqual({ to: 'COMPLETED', text: 'Mark done' });
    expect(primaryAction('COMPLETED')).toBeNull();
    expect(primaryAction('CANCELLED')).toBeNull();
  });

  it('keeps cancel and move-back in the secondary list, never repeating the primary', () => {
    expect(secondaryActions('PENDING').map((a) => a.to)).toEqual(['CANCELLED']);
    expect(secondaryActions('IN_PROGRESS').map((a) => a.to).sort()).toEqual(['CANCELLED', 'PENDING']);
    expect(secondaryActions('COMPLETED')).toEqual([]);
  });
});
