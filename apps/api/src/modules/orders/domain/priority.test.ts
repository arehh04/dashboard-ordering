import type { OrderStatus } from '@dashboard/contracts';
import { computePriority } from './priority';

const now = new Date('2030-06-10T09:00:00.000Z');
const order = (over: Partial<{ quantity: number; dueDate: string; status: OrderStatus }> = {}) => ({
  quantity: 100,
  dueDate: '2030-06-20',
  status: 'PENDING' as const,
  ...over,
});

describe('computePriority', () => {
  it('scores an order due today with the quantity cap as 100', () => {
    expect(computePriority(order({ quantity: 1000, dueDate: '2030-06-10' }), now).score).toBe(100);
  });

  it('treats overdue orders as maximum urgency', () => {
    const overdue = computePriority(order({ quantity: 1, dueDate: '2030-06-01' }), now);
    expect(overdue.score).toBe(60);
    expect(overdue.reasons).toContain('Overdue by 9 days');
  });

  it('ranks a closer due date above a later one for equal quantity', () => {
    const soon = computePriority(order({ dueDate: '2030-06-12' }), now).score;
    const later = computePriority(order({ dueDate: '2030-07-05' }), now).score;
    expect(soon).toBeGreaterThan(later);
  });

  it('ranks a larger quantity above a smaller one for equal due date', () => {
    const big = computePriority(order({ quantity: 900 }), now).score;
    const small = computePriority(order({ quantity: 10 }), now).score;
    expect(big).toBeGreaterThan(small);
  });

  it('explains the score in plain words', () => {
    const { reasons } = computePriority(order({ quantity: 900, dueDate: '2030-06-12' }), now);
    expect(reasons).toEqual(['Due in 2 days', 'Quantity 900 is high']);
  });

  it.each(['COMPLETED', 'CANCELLED'] as const)('scores %s orders 0', (status) => {
    expect(computePriority(order({ status }), now)).toEqual({ score: 0, reasons: ['Order is closed'] });
  });
});
