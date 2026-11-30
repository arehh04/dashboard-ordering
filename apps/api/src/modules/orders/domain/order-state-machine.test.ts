import { allowedTransitions, assertTransition, InvalidTransitionError } from './order-state-machine';

describe('order state machine', () => {
  it.each([
    ['PENDING', 'IN_PROGRESS'],
    ['IN_PROGRESS', 'PENDING'],
    ['IN_PROGRESS', 'COMPLETED'],
    ['PENDING', 'CANCELLED'],
    ['IN_PROGRESS', 'CANCELLED'],
  ] as const)('allows %s -> %s', (from, to) => {
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each([
    ['PENDING', 'COMPLETED'],
    ['PENDING', 'PENDING'],
    ['COMPLETED', 'IN_PROGRESS'],
    ['COMPLETED', 'CANCELLED'],
    ['CANCELLED', 'PENDING'],
  ] as const)('rejects %s -> %s', (from, to) => {
    expect(() => assertTransition(from, to)).toThrow(InvalidTransitionError);
  });

  it('treats COMPLETED and CANCELLED as terminal', () => {
    expect(allowedTransitions('COMPLETED')).toEqual([]);
    expect(allowedTransitions('CANCELLED')).toEqual([]);
  });

  it('exposes the transitions the UI may offer for the current state', () => {
    expect(allowedTransitions('PENDING').sort()).toEqual(['CANCELLED', 'IN_PROGRESS']);
  });
});
