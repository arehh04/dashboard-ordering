import { mount } from '@vue/test-utils';
import type { OrderSummary } from '@dashboard/contracts';
import { describe, expect, it } from 'vitest';
import ProgressSummary from './ProgressSummary.vue';

const summary = (over: Partial<OrderSummary> = {}): OrderSummary => ({
  total: 4,
  byStatus: { PENDING: 2, IN_PROGRESS: 1, COMPLETED: 1, CANCELLED: 1 },
  bySource: { MANUAL: 4, AGENT: 1, LEGACY_SYNC: 0 },
  due: { overdue: 1, today: 0, soon: 0, onTrack: 2 },
  ...over,
});

describe('ProgressSummary', () => {
  it('tells the whole story in words, not only shapes', () => {
    const w = mount(ProgressSummary, { props: { summary: summary() } });
    expect(w.get('[role="img"]').attributes('aria-label')).toBe('25 percent done: 1 of 4 orders finished');
    expect(w.text()).toContain('1 of 4 done');
    expect(w.text()).toContain('To do 2');
    expect(w.text()).toContain('Doing 1');
    expect(w.text()).toContain('Done 1');
    expect(w.text()).toContain('1 overdue');
    expect(w.text()).toContain('2 on track');
    expect(w.text()).not.toContain('due today'); // zero buckets are hidden
  });

  it('sizes the bar segments by share', () => {
    const w = mount(ProgressSummary, { props: { summary: summary() } });
    expect(w.findAll('[data-segment]').map((s) => s.attributes('style'))).toEqual(['width: 50%;', 'width: 25%;', 'width: 25%;']);
  });

  it('shows how much work the assistant created, the automation measure behind SuDu’s 80% goal', () => {
    expect(mount(ProgressSummary, { props: { summary: summary() } }).text()).toContain('20% created by the assistant');
  });

  it('shows a friendly message when there is nothing yet', () => {
    const empty = summary({ total: 0, byStatus: { PENDING: 0, IN_PROGRESS: 0, COMPLETED: 0, CANCELLED: 0 }, bySource: { MANUAL: 0, AGENT: 0, LEGACY_SYNC: 0 } });
    expect(mount(ProgressSummary, { props: { summary: empty } }).text()).toContain('No orders yet');
  });
});
