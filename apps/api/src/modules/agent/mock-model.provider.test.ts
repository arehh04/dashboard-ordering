import { AppError } from '../../common/errors';
import { MockModelProvider } from './mock-model.provider';

// Wednesday
const now = new Date('2030-06-12T10:00:00.000Z');
const model = new MockModelProvider();

describe('MockModelProvider', () => {
  it.each([
    ['Create an order for 200 steel brackets due 2030-06-20', '2030-06-20'],
    ['create order for 50 gears due tomorrow', '2030-06-13'],
    ['Add a new order for 5 pumps due in 5 days', '2030-06-17'],
    ['create an order for 10 widgets due friday', '2030-06-14'],
    ['create an order for 10 widgets due wednesday', '2030-06-19'],
  ])('understands %p', async (text, dueDate) => {
    const call = await model.interpret(text, now);
    expect(call.tool).toBe('create_order');
    expect(call.args).toMatchObject({ dueDate });
  });

  it('extracts quantity and product name', async () => {
    const call = await model.interpret('Create an order for 200 steel brackets due 2030-06-20', now);
    expect(call.args).toEqual({ productName: 'steel brackets', quantity: 200, dueDate: '2030-06-20' });
  });

  it.each([
    ['start PO-000007', 'IN_PROGRESS'],
    ['mark order PO-7 as completed', 'COMPLETED'],
    ['cancel PO-000012', 'CANCELLED'],
    ['move po-000003 back to pending', 'PENDING'],
  ])('understands status request %p', async (text, status) => {
    const call = await model.interpret(text, now);
    expect(call.tool).toBe('update_order_status');
    expect(call.args).toMatchObject({ status });
  });

  it('pads short order codes', async () => {
    const call = await model.interpret('start PO-7', now);
    expect(call.args).toMatchObject({ orderCode: 'PO-000007' });
  });

  it('refuses text it cannot map to a tool instead of guessing', async () => {
    await expect(model.interpret('what is the weather', now)).rejects.toBeInstanceOf(AppError);
    await expect(model.interpret('create an order for 200 steel brackets', now)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
