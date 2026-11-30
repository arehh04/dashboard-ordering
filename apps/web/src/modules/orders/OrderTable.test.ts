import { mount } from '@vue/test-utils';
import type { OrderDto } from '@dashboard/contracts';
import { describe, expect, it } from 'vitest';
import OrderTable from './OrderTable.vue';

const order = (over: Partial<OrderDto> = {}): OrderDto => ({
  id: 'o1',
  code: 'PO-000001',
  productName: 'Steel bracket',
  quantity: 1200,
  dueDate: '2030-06-20',
  status: 'PENDING',
  version: 1,
  source: 'MANUAL',
  createdAt: '2030-06-01T00:00:00.000Z',
  updatedAt: '2030-06-01T00:00:00.000Z',
  priority: { score: 82, reasons: ['Due in 2 days', 'Quantity 1200 is high'] },
  ...over,
});

const mountTable = (orders: OrderDto[], props: Record<string, unknown> = {}) =>
  mount(OrderTable, { props: { orders, savingIds: new Set<string>(), canEdit: true, ...props } });

describe('OrderTable', () => {
  it('shows the required columns with an accessible caption', () => {
    const w = mountTable([order()]);
    expect(w.get('caption').text()).toMatch(/production orders/i);
    expect(w.findAll('th').map((h) => h.text())).toEqual(expect.arrayContaining(['Order ID', 'Product', 'Quantity', 'Status', 'Due date']));
  });

  it('renders one row per order with its values', () => {
    const w = mountTable([order(), order({ id: 'o2', code: 'PO-000002', productName: 'Gear', quantity: 5 })]);
    const rows = w.findAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text()).toContain('PO-000001');
    expect(rows[0]!.text()).toContain('Steel bracket');
    expect(rows[0]!.text()).toContain('1,200');
    expect(rows[0]!.text()).toContain('Pending');
    expect(rows[1]!.text()).toContain('Gear');
  });

  it('states the priority score and why, not just a colour', () => {
    const w = mountTable([order()]);
    expect(w.text()).toContain('82');
    expect(w.html()).toContain('Due in 2 days');
  });

  it('offers only the actions the lifecycle allows, with descriptive labels', () => {
    const labels = (o: OrderDto) => mountTable([o]).findAll('button').map((b) => b.attributes('aria-label'));
    expect(labels(order({ status: 'PENDING' }))).toEqual(['Start order PO-000001', 'Cancel order PO-000001']);
    expect(labels(order({ status: 'IN_PROGRESS' }))).toEqual(['Move order PO-000001 back to pending', 'Complete order PO-000001', 'Cancel order PO-000001']);
    expect(labels(order({ status: 'COMPLETED' }))).toEqual([]);
  });

  it('emits the requested change when an action is clicked', async () => {
    const o = order();
    const w = mountTable([o]);
    await w.get('button[aria-label="Start order PO-000001"]').trigger('click');
    expect(w.emitted('change-status')).toEqual([[o, 'IN_PROGRESS']]);
  });

  it('hides actions for read-only users', () => {
    expect(mountTable([order()], { canEdit: false }).findAll('button')).toHaveLength(0);
  });

  it('disables actions while a change is saving', () => {
    const w = mountTable([order()], { savingIds: new Set(['o1']) });
    expect(w.findAll('button').every((b) => b.attributes('disabled') !== undefined)).toBe(true);
  });

  it('shows an empty state instead of an empty table', () => {
    const w = mountTable([]);
    expect(w.text()).toMatch(/no orders/i);
    expect(w.find('table').exists()).toBe(false);
  });
});
