import { mount } from '@vue/test-utils';
import type { OrderDto } from '@dashboard/contracts';
import { describe, expect, it } from 'vitest';
import OrderBoard from './OrderBoard.vue';
import OrderCard from './OrderCard.vue';

const order = (over: Partial<OrderDto> = {}): OrderDto => ({
  id: 'o1', code: 'PO-000001', productName: 'Steel bracket', quantity: 1200, dueDate: '2099-06-20', status: 'PENDING', version: 1, source: 'MANUAL',
  createdAt: '2030-06-01T00:00:00.000Z', updatedAt: '2030-06-01T00:00:00.000Z', priority: { score: 82, reasons: ['Quantity 1200 is high'] }, ...over,
});
const card = (o: OrderDto, props: Record<string, unknown> = {}) => mount(OrderCard, { props: { order: o, saving: false, canEdit: true, ...props } });

describe('OrderCard', () => {
  it('shows product, quantity and a plain-words urgency label (text, not colour alone)', () => {
    const w = card(order());
    expect(w.text()).toContain('Steel bracket');
    expect(w.text()).toContain('1,200');
    expect(w.text()).toContain('Urgent');
  });

  it('gives exactly one obvious primary action and emits the next status', async () => {
    const w = card(order());
    const primary = w.get('button[aria-label^="Start"]');
    expect(primary.text()).toBe('Start');
    await primary.trigger('click');
    expect(w.emitted('change-status')![0]![1]).toBe('IN_PROGRESS');
  });

  it('puts cancel behind More, and offers Mark done for in-progress orders', async () => {
    const w = card(order({ status: 'IN_PROGRESS' }));
    expect(w.find('button[aria-label^="Mark done"]').exists()).toBe(true);
    expect(w.find('[role="menu"]').exists()).toBe(false);
    await w.get('button[aria-label^="More actions"]').trigger('click');
    const items = w.findAll('[role="menuitem"]').map((i) => i.text());
    expect(items).toEqual(expect.arrayContaining(['Cancel order', 'Move back to To do']));
  });

  it('does not repeat the due date in the reasons line, and never calls a closed order overdue', () => {
    const open = card(order({ dueDate: '2099-06-20', priority: { score: 80, reasons: ['Due in 2 days', 'Quantity 1200 is high'] } }));
    expect(open.text().match(/Due in/g) ?? []).toHaveLength(1);
    expect(open.text()).toContain('Quantity 1200 is high');
    const done = card(order({ status: 'COMPLETED', dueDate: '2020-01-02' }));
    expect(done.text()).toContain('Was due 2 Jan');
    expect(done.text()).not.toMatch(/overdue/i);
  });

  it('hides all actions for viewers and for closed orders', () => {
    expect(card(order(), { canEdit: false }).findAll('button').map((b) => b.text())).toEqual(['Steel bracket']); // only the open-details title
    expect(card(order({ status: 'COMPLETED' })).findAll('button').map((b) => b.text())).toEqual(['Steel bracket']);
  });
});

describe('OrderBoard', () => {
  const props = { savingIds: new Set<string>(), canEdit: true, showCancelled: false };

  it('sorts orders into To do / Doing / Done with counts and friendly empty states', () => {
    const w = mount(OrderBoard, { props: { ...props, orders: [order(), order({ id: 'o2', code: 'PO-2', status: 'IN_PROGRESS' })] } });
    const headings = w.findAll('h2').map((h) => h.text());
    expect(headings).toEqual(['To do 1', 'Doing 1', 'Done 0']);
    expect(w.text()).toContain('Finished orders show up here.');
  });

  it('hides cancelled orders unless asked', () => {
    const cancelled = order({ id: 'o3', code: 'PO-3', status: 'CANCELLED' });
    expect(mount(OrderBoard, { props: { ...props, orders: [cancelled] } }).text()).not.toContain('PO-3');
    expect(mount(OrderBoard, { props: { ...props, showCancelled: true, orders: [cancelled] } }).text()).toContain('PO-3');
  });
});

describe('OrderCard opening and dragging', () => {
  it('opens the details when the title is clicked', async () => {
    const w = card(order());
    await w.get('h3 button').trigger('click');
    expect(w.emitted('open')![0]![0]).toMatchObject({ id: 'o1' });
  });

  it('is draggable only for editors on open orders, and shows a grip', () => {
    expect(card(order()).get('article').attributes('draggable')).toBe('true');
    expect(card(order()).find('[data-grip]').exists()).toBe(true);
    expect(card(order(), { canEdit: false }).get('article').attributes('draggable')).toBe('false');
    expect(card(order({ status: 'COMPLETED' })).get('article').attributes('draggable')).toBe('false');
  });
});

describe('OrderBoard drag and drop', () => {
  const props = { savingIds: new Set<string>(), canEdit: true, showCancelled: false };
  const boardWith = (orders: OrderDto[]) => mount(OrderBoard, { props: { ...props, orders } });
  const column = (w: ReturnType<typeof boardWith>, title: string) => w.findAll('section').find((s) => s.get('h2').text().startsWith(title))!;

  it('moves an order when dropped on the next column', async () => {
    const w = boardWith([order()]);
    await w.get('article').trigger('dragstart');
    await column(w, 'Doing').trigger('drop');
    expect(w.emitted('change-status')![0]).toEqual([expect.objectContaining({ id: 'o1' }), 'IN_PROGRESS']);
  });

  it('refuses a drop the lifecycle does not allow (To do straight to Done)', async () => {
    const w = boardWith([order()]);
    await w.get('article').trigger('dragstart');
    await column(w, 'Done').trigger('drop');
    expect(w.emitted('change-status')).toBeUndefined();
  });

  it('tells the person where the card will land while dragging', async () => {
    const w = boardWith([order()]);
    await w.get('article').trigger('dragstart');
    await column(w, 'Doing').trigger('dragover');
    expect(column(w, 'Doing').text()).toContain('Drop here to move Steel bracket to Doing');
    await w.get('article').trigger('dragend');
    expect(w.text()).not.toContain('Drop here');
  });

  it('ignores drops for viewers', async () => {
    const w = mount(OrderBoard, { props: { ...props, canEdit: false, orders: [order()] } });
    await w.get('article').trigger('dragstart');
    await column(w, 'Doing').trigger('drop');
    expect(w.emitted('change-status')).toBeUndefined();
  });
});
