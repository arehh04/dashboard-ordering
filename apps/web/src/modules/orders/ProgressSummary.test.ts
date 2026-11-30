import { mount } from '@vue/test-utils';
import type { OrderDto } from '@dashboard/contracts';
import { describe, expect, it } from 'vitest';
import ProgressSummary from './ProgressSummary.vue';

const order = (id: string, status: OrderDto['status'], dueDate: string): OrderDto => ({
  id, code: id, productName: id, quantity: 1, dueDate, status, version: 1, source: 'MANUAL',
  createdAt: '2030-06-01T00:00:00.000Z', updatedAt: '2030-06-01T00:00:00.000Z', priority: { score: 10, reasons: [] },
});

describe('ProgressSummary', () => {
  const orders = [order('a', 'COMPLETED', '2020-01-01'), order('b', 'IN_PROGRESS', '2099-01-01'), order('c', 'PENDING', '2020-01-01'), order('d', 'PENDING', '2099-01-01')];

  it('tells the whole story in words, not only shapes', () => {
    const w = mount(ProgressSummary, { props: { orders } });
    expect(w.get('[role="img"]').attributes('aria-label')).toBe('25 percent done: 1 of 4 orders finished');
    expect(w.text()).toContain('1 of 4 done');
    expect(w.text()).toContain('To do 2');
    expect(w.text()).toContain('Doing 1');
    expect(w.text()).toContain('Done 1');
    expect(w.text()).toContain('1 overdue');
    expect(w.text()).toContain('2 on track');
  });

  it('sizes the bar segments by share', () => {
    const w = mount(ProgressSummary, { props: { orders } });
    const widths = w.findAll('[data-segment]').map((s) => s.attributes('style'));
    expect(widths).toEqual(['width: 50%;', 'width: 25%;', 'width: 25%;']);
  });

  it('shows a friendly message when there is nothing yet', () => {
    expect(mount(ProgressSummary, { props: { orders: [] } }).text()).toContain('No orders yet');
  });
});
