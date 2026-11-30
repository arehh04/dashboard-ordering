import { ORDER_TRANSITIONS, nextStatuses } from './transitions';

describe('shared status transitions', () => {
  it('lets PENDING go to IN_PROGRESS or CANCELLED', () => {
    expect([...nextStatuses('PENDING')].sort()).toEqual(['CANCELLED', 'IN_PROGRESS']);
  });
  it('has no way out of terminal states', () => {
    expect(nextStatuses('COMPLETED')).toEqual([]);
    expect(nextStatuses('CANCELLED')).toEqual([]);
  });
  it('covers every status', () => {
    expect(Object.keys(ORDER_TRANSITIONS).sort()).toEqual(['CANCELLED', 'COMPLETED', 'IN_PROGRESS', 'PENDING']);
  });
});
