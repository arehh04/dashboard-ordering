import { createOrderSchema, changeStatusSchema, listOrdersQuerySchema } from './order';

describe('createOrderSchema', () => {
  const valid = { productName: '  Steel bracket ', quantity: 200, dueDate: '2030-01-31' };

  it('accepts a valid order and trims the product name', () => {
    expect(createOrderSchema.parse(valid)).toEqual({
      productName: 'Steel bracket',
      quantity: 200,
      dueDate: '2030-01-31',
    });
  });

  it.each([0, -5, 1.5, 1_000_001])('rejects quantity %p', (quantity) => {
    expect(createOrderSchema.safeParse({ ...valid, quantity }).success).toBe(false);
  });

  it('rejects a blank product name', () => {
    expect(createOrderSchema.safeParse({ ...valid, productName: '   ' }).success).toBe(false);
  });

  it.each(['2030-02-30', '31/01/2030', 'tomorrow', '2030-13-01'])('rejects due date %p', (dueDate) => {
    expect(createOrderSchema.safeParse({ ...valid, dueDate }).success).toBe(false);
  });

  it('strips unknown fields such as tenantId so callers cannot set them', () => {
    const parsed = createOrderSchema.parse({ ...valid, tenantId: 'other' }) as Record<string, unknown>;
    expect(parsed.tenantId).toBeUndefined();
  });
});

describe('changeStatusSchema', () => {
  it('accepts a known status and rejects an unknown one', () => {
    expect(changeStatusSchema.safeParse({ status: 'IN_PROGRESS' }).success).toBe(true);
    expect(changeStatusSchema.safeParse({ status: 'DONE' }).success).toBe(false);
  });
});

describe('listOrdersQuerySchema', () => {
  it('applies defaults and coerces numbers from query strings', () => {
    expect(listOrdersQuerySchema.parse({ page: '2' })).toMatchObject({ page: 2, pageSize: 20 });
  });

  it('caps pageSize at 100', () => {
    expect(listOrdersQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });
});
