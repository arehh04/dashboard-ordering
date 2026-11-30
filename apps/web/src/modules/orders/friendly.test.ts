import { describe, expect, it } from 'vitest';
import { canMove, daysUntil, dueText, dueTone, URGENCY_STYLE, moveMessage, primaryAction, secondaryActions, undoTarget, urgencyOf } from './friendly';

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

describe('moving orders', () => {
  it('only allows the moves the order lifecycle allows', () => {
    expect(canMove('PENDING', 'IN_PROGRESS')).toBe(true);
    expect(canMove('IN_PROGRESS', 'PENDING')).toBe(true);
    expect(canMove('PENDING', 'COMPLETED')).toBe(false); // cannot skip Doing
    expect(canMove('COMPLETED', 'IN_PROGRESS')).toBe(false);
    expect(canMove('PENDING', 'PENDING')).toBe(false);
  });

  it('offers Undo only when the old status can be restored', () => {
    expect(undoTarget('PENDING', 'IN_PROGRESS')).toBe('PENDING');
    expect(undoTarget('IN_PROGRESS', 'PENDING')).toBe('IN_PROGRESS');
    expect(undoTarget('IN_PROGRESS', 'COMPLETED')).toBeNull(); // finished is final
    expect(undoTarget('PENDING', 'CANCELLED')).toBeNull();
  });

  it('says what happened in plain words', () => {
    expect(moveMessage('Gear housing', 'IN_PROGRESS')).toBe('Gear housing moved to Doing');
    expect(moveMessage('Gear housing', 'PENDING')).toBe('Gear housing moved back to To do');
    expect(moveMessage('Gear housing', 'COMPLETED')).toBe('Gear housing marked done');
    expect(moveMessage('Gear housing', 'CANCELLED')).toBe('Gear housing cancelled');
  });
});

describe('shared styling rules', () => {
  it('pairs each urgency with a text glyph and theme classes', () => {
    expect(URGENCY_STYLE.Urgent).toEqual({ glyph: '▲', classes: 'bg-danger-tint text-danger' });
    expect(URGENCY_STYLE.Normal.glyph).toBe('○');
  });

  it('colours the due line by days left, and never alarms on a closed order', () => {
    expect(dueTone(-1, false)).toBe('font-semibold text-danger');
    expect(dueTone(2, false)).toBe('font-semibold text-warn');
    expect(dueTone(3, false)).toBe('text-ink-soft');
    expect(dueTone(-5, true)).toBe('text-ink-soft');
  });
});
