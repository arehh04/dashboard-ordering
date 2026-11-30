import { flushPromises, mount } from '@vue/test-utils';
import type { OrderDto, OrderEventDto } from '@dashboard/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrderPanel from './OrderPanel.vue';

const events = vi.fn();
vi.mock('../../services/api', () => ({ api: { orderEvents: (id: string) => events(id) } }));

const order = (over: Partial<OrderDto> = {}): OrderDto => ({
  id: 'o1', code: 'PO-000001', productName: 'Steel bracket', quantity: 1200, dueDate: '2099-06-20', status: 'PENDING', version: 1, source: 'MANUAL',
  createdAt: '2030-06-01T09:00:00.000Z', updatedAt: '2030-06-01T09:00:00.000Z', priority: { score: 82, reasons: ['Due in 2 days', 'Quantity 1200 is high'] }, ...over,
});
const created: OrderEventDto = { id: 'e1', orderId: 'o1', type: 'CREATED', fromStatus: null, toStatus: 'PENDING', actorId: 'u1', actorType: 'USER', at: '2030-06-01T09:00:00.000Z' };
const mountPanel = (o = order(), canEdit = true) => mount(OrderPanel, { props: { order: o, canEdit, saving: false, meId: 'u1' } });

describe('OrderPanel', () => {
  beforeEach(() => {
    events.mockReset().mockResolvedValue([created]); // block body: a returned function would run as vitest teardown
  });

  it('shows the facts, why it is urgent, and a plain-words history', async () => {
    const w = mountPanel();
    await flushPromises();
    expect(w.get('h2').text()).toBe('Steel bracket');
    expect(w.text()).toContain('1,200 pcs');
    expect(w.text()).toContain('Why is it Urgent?');
    expect(w.text()).toContain('Quantity 1200 is high');
    expect(w.text()).toContain('Created by you');
  });

  it('describes assistant and moved events without showing internal ids', async () => {
    events.mockResolvedValue([created, { ...created, id: 'e2', type: 'STATUS_CHANGED', fromStatus: 'PENDING', toStatus: 'IN_PROGRESS', actorType: 'AGENT', actorId: 'agent-77' }]);
    const w = mountPanel();
    await flushPromises();
    expect(w.text()).toContain('Moved to Doing by the assistant');
    expect(w.text()).not.toContain('agent-77');
  });

  it('lets the person move the order from the steps and the main button', async () => {
    const w = mountPanel();
    await flushPromises();
    await w.get('button[data-step="IN_PROGRESS"]').trigger('click');
    expect(w.emitted('change-status')![0]).toEqual(['IN_PROGRESS']);
    await w.get('button[data-primary]').trigger('click');
    expect(w.emitted('change-status')![1]).toEqual(['IN_PROGRESS']);
  });

  it('does not offer steps the lifecycle forbids', async () => {
    const w = mountPanel();
    await flushPromises();
    expect(w.get('button[data-step="COMPLETED"]').attributes('disabled')).toBeDefined();
  });

  it('asks to cancel through the page, and hides actions for viewers and finished orders', async () => {
    const w = mountPanel();
    await flushPromises();
    await w.get('button[data-cancel]').trigger('click');
    expect(w.emitted('change-status')![0]).toEqual(['CANCELLED']);
    const viewer = mountPanel(order(), false);
    await flushPromises();
    expect(viewer.find('button[data-primary]').exists()).toBe(false);
    expect(viewer.find('button[data-cancel]').exists()).toBe(false);
    const done = mountPanel(order({ status: 'COMPLETED' }));
    await flushPromises();
    expect(done.find('button[data-primary]').exists()).toBe(false);
  });

  it('closes on the close button and on Escape, and survives a failed history load', async () => {
    events.mockImplementation(() => Promise.reject(new Error('down')));
    const w = mount(OrderPanel, { props: { order: order(), canEdit: true, saving: false, meId: 'u1' }, attachTo: document.body });
    await flushPromises();
    expect(w.text()).toContain("Couldn't load the history");
    await w.get('button[aria-label="Close details"]').trigger('click');
    await w.get('aside').trigger('keydown', { key: 'Escape' }); // bubbles up to the document listener
    expect(w.emitted('close')).toHaveLength(2);
    w.unmount();
  });

  it('still closes on Escape when focus has fallen back to the page (the focused button disappeared)', async () => {
    const onClose = vi.fn();
    const w = mount(OrderPanel, { props: { order: order(), canEdit: true, saving: false, meId: 'u1', onClose }, attachTo: document.body });
    await flushPromises();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    w.unmount();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1); // the listener is removed with the panel
  });

  it('leaves Escape to an open dialog, so cancelling does not also close the panel', async () => {
    const w = mount(OrderPanel, { props: { order: order(), canEdit: true, saving: false, meId: 'u1' }, attachTo: document.body });
    await flushPromises();
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(w.emitted('close')).toBeUndefined();
    dialog.remove();
    w.unmount();
  });
});
