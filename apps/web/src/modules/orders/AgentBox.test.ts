import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../services/api';
import { ApiError } from '../../services/http';
import AgentBox from './AgentBox.vue';

vi.mock('../../services/api', () => ({ api: { propose: vi.fn(), confirm: vi.fn(), listOrders: vi.fn() } }));
const mocked = vi.mocked(api);
const proposal = { id: 'p1', action: 'create_order' as const, summary: 'Create order: 200 × steel brackets, due 2030-06-20', payload: {}, expiresAt: '2030-01-01T00:00:00.000Z' };

const mountBox = () => mount(AgentBox, { global: { plugins: [createPinia()] } });

describe('AgentBox', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    mocked.listOrders.mockResolvedValue({ data: [], page: 1, pageSize: 10, total: 0 });
  });

  it('shows what the assistant would do and does NOT execute it until confirmed', async () => {
    mocked.propose.mockResolvedValue(proposal);
    const w = mountBox();
    await w.get('textarea').setValue('Create an order for 200 steel brackets due Friday');
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(w.text()).toContain('Create order: 200 × steel brackets');
    expect(mocked.confirm).not.toHaveBeenCalled();
  });

  it('executes only after the user confirms, then announces the result', async () => {
    mocked.propose.mockResolvedValue(proposal);
    mocked.confirm.mockResolvedValue({ order: { code: 'PO-000009' } as never });
    const w = mountBox();
    await w.get('textarea').setValue('x');
    await w.get('form').trigger('submit');
    await flushPromises();
    await w.get('button[data-action="confirm"]').trigger('click');
    await flushPromises();
    expect(mocked.confirm).toHaveBeenCalledWith('p1');
    expect(w.get('[role="status"]').text()).toContain('PO-000009');
    expect(w.find('button[data-action="confirm"]').exists()).toBe(false);
  });

  it('lets the user dismiss a proposal without executing it', async () => {
    mocked.propose.mockResolvedValue(proposal);
    const w = mountBox();
    await w.get('textarea').setValue('x');
    await w.get('form').trigger('submit');
    await flushPromises();
    await w.get('button[data-action="dismiss"]').trigger('click');
    expect(w.text()).not.toContain('Create order: 200');
    expect(mocked.confirm).not.toHaveBeenCalled();
  });

  it('explains when a proposal went stale', async () => {
    mocked.propose.mockResolvedValue(proposal);
    mocked.confirm.mockRejectedValue(new ApiError(409, 'STALE_PROPOSAL', 'The order changed after this was proposed. Please ask again.'));
    const w = mountBox();
    await w.get('textarea').setValue('x');
    await w.get('form').trigger('submit');
    await flushPromises();
    await w.get('button[data-action="confirm"]').trigger('click');
    await flushPromises();
    expect(w.get('[role="alert"]').text()).toContain('changed after this was proposed');
    expect(w.find('button[data-action="confirm"]').exists()).toBe(false);
  });

  it('shows the assistant\'s help message when it cannot understand', async () => {
    mocked.propose.mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'I can create an order or change an order status.'));
    const w = mountBox();
    await w.get('textarea').setValue('weather?');
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(w.get('[role="alert"]').text()).toContain('I can create an order');
  });
});
