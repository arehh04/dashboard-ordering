import { AppError } from '../../common/errors';
import { LegacyErpAdapter, LegacyErpClient, LegacyOrderRow } from './legacy-erp.adapter';

const row = (over: Partial<LegacyOrderRow> = {}): LegacyOrderRow => ({
  ORDER_NO: 'MO-20931',
  ITEM_DESC: 'Steel bracket',
  QTY: '200.000',
  DUE_DT: '20/06/2030',
  STAT: 'WIP',
  ...over,
});

const clientReturning = (rows: LegacyOrderRow[]): LegacyErpClient => ({
  listOrders: async () => rows,
  setStatus: async () => undefined,
});

describe('LegacyErpAdapter (anti-corruption layer)', () => {
  it('translates a legacy row into our vocabulary and keeps the legacy key as externalRef', async () => {
    const { orders } = await new LegacyErpAdapter(clientReturning([row()])).fetchOrders();
    expect(orders).toEqual([{ externalRef: 'MO-20931', productName: 'Steel bracket', quantity: 200, dueDate: '2030-06-20', status: 'IN_PROGRESS' }]);
  });

  it.each([
    ['OPEN', 'PENDING'],
    ['REL', 'PENDING'],
    ['WIP', 'IN_PROGRESS'],
    ['CLSD', 'COMPLETED'],
    ['CNCL', 'CANCELLED'],
  ])('maps legacy status %s to %s', async (stat, expected) => {
    const { orders } = await new LegacyErpAdapter(clientReturning([row({ STAT: stat })])).fetchOrders();
    expect(orders[0]?.status).toBe(expected);
  });

  it('surfaces unknown statuses and bad rows instead of guessing', async () => {
    const rows = [row({ STAT: 'HOLD' }), row({ ORDER_NO: 'MO-2', QTY: 'abc' }), row({ ORDER_NO: 'MO-3', DUE_DT: '31/02/2030' }), row({ ORDER_NO: 'MO-4' })];
    const result = await new LegacyErpAdapter(clientReturning(rows)).fetchOrders();
    expect(result.orders.map((o) => o.externalRef)).toEqual(['MO-4']);
    expect(result.rejected.map((r) => [r.externalRef, r.reason])).toEqual([
      ['MO-20931', 'Unmapped legacy status "HOLD"'],
      ['MO-2', 'Invalid quantity "abc"'],
      ['MO-3', 'Invalid due date "31/02/2030"'],
    ]);
  });

  it('translates a legacy rejection into our error vocabulary when pushing a status', async () => {
    const client: LegacyErpClient = { listOrders: async () => [], setStatus: async () => { throw new Error('ERR_LOCKED: order locked by planner'); } };
    await expect(new LegacyErpAdapter(client).pushStatus('MO-1', 'COMPLETED')).rejects.toBeInstanceOf(AppError);
    await expect(new LegacyErpAdapter(client).pushStatus('MO-1', 'COMPLETED')).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  });

  it('maps our status back to the legacy code when pushing', async () => {
    const calls: Array<[string, string]> = [];
    const client: LegacyErpClient = { listOrders: async () => [], setStatus: async (no, stat) => void calls.push([no, stat]) };
    await new LegacyErpAdapter(client).pushStatus('MO-1', 'IN_PROGRESS');
    expect(calls).toEqual([['MO-1', 'WIP']]);
  });
});
