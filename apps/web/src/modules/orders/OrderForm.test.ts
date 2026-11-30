import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../services/http';
import OrderForm from './OrderForm.vue';

const future = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

async function fill(w: ReturnType<typeof mount>, values: { name?: string; qty?: string; due?: string }) {
  if (values.name !== undefined) await w.get('#order-product').setValue(values.name);
  if (values.qty !== undefined) await w.get('#order-quantity').setValue(values.qty);
  if (values.due !== undefined) await w.get('#order-due').setValue(values.due);
}

describe('OrderForm', () => {
  it('blocks submission and explains each invalid field', async () => {
    const submit = vi.fn();
    const w = mount(OrderForm, { props: { submit } });
    await fill(w, { name: '  ', qty: '0', due: '' });
    await w.get('form').trigger('submit');
    expect(submit).not.toHaveBeenCalled();
    expect(w.get('#order-quantity-error').text()).toMatch(/greater than 0/);
    expect(w.find('#order-product-error').exists()).toBe(true);
    expect(w.find('#order-due-error').exists()).toBe(true);
  });

  it('links errors to inputs for assistive technology', async () => {
    const w = mount(OrderForm, { props: { submit: vi.fn() } });
    await fill(w, { name: 'Gear', qty: '-3', due: future });
    await w.get('form').trigger('submit');
    const input = w.get('#order-quantity');
    expect(input.attributes('aria-invalid')).toBe('true');
    expect(input.attributes('aria-describedby')).toContain('order-quantity-error');
    expect(w.get('#order-product').attributes('aria-invalid')).toBeUndefined();
  });

  it('submits trimmed text and a numeric quantity', async () => {
    const submit = vi.fn().mockResolvedValue(undefined);
    const w = mount(OrderForm, { props: { submit } });
    await fill(w, { name: '  Steel bracket ', qty: '200', due: future });
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(submit).toHaveBeenCalledWith({ productName: 'Steel bracket', quantity: 200, dueDate: future });
  });

  it('shows server-side field errors next to the field', async () => {
    const submit = vi.fn().mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'Validation failed', [{ path: 'dueDate', message: 'must not be in the past' }]));
    const w = mount(OrderForm, { props: { submit } });
    await fill(w, { name: 'Gear', qty: '5', due: future });
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(w.get('#order-due-error').text()).toBe('Due date must not be in the past');
  });

  it('clears the form and announces success', async () => {
    const w = mount(OrderForm, { props: { submit: vi.fn().mockResolvedValue(undefined) } });
    await fill(w, { name: 'Gear', qty: '5', due: future });
    await w.get('form').trigger('submit');
    await flushPromises();
    expect((w.get('#order-product').element as HTMLInputElement).value).toBe('');
    expect(w.get('[role="status"]').text()).toMatch(/created/i);
  });

  it('shows a general error and keeps the input when the server is unreachable', async () => {
    const w = mount(OrderForm, { props: { submit: vi.fn().mockRejectedValue(new ApiError(0, 'NETWORK', 'Cannot reach the server.')) } });
    await fill(w, { name: 'Gear', qty: '5', due: future });
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(w.get('[role="alert"]').text()).toContain('Cannot reach the server.');
    expect((w.get('#order-product').element as HTMLInputElement).value).toBe('Gear');
  });
});
