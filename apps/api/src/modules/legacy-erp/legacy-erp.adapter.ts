import type { OrderStatus } from '@dashboard/contracts';
import { AppError } from '../../common/errors';
import { ErpIntegrationPort, ExternalOrder, RejectedExternalOrder } from '../orders/application/ports/erp-integration.port';

/**
 * ILLUSTRATIVE legacy shape. SuDu's real ERP is unknown to this repo; these field names and codes are
 * assumptions used to demonstrate the anti-corruption layer (see docs/DESIGN.md section 11).
 */
export interface LegacyOrderRow {
  ORDER_NO: string;
  ITEM_DESC: string;
  QTY: string;
  DUE_DT: string; // DD/MM/YYYY
  STAT: string;
}

export interface LegacyErpClient {
  listOrders(): Promise<LegacyOrderRow[]>;
  setStatus(orderNo: string, stat: string): Promise<void>;
}

const FROM_LEGACY: Record<string, OrderStatus> = { OPEN: 'PENDING', REL: 'PENDING', WIP: 'IN_PROGRESS', CLSD: 'COMPLETED', CNCL: 'CANCELLED' };
const TO_LEGACY: Record<OrderStatus, string> = { PENDING: 'REL', IN_PROGRESS: 'WIP', COMPLETED: 'CLSD', CANCELLED: 'CNCL' };

function parseLegacyDate(value: string): string | null {
  const m = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

export class LegacyErpAdapter extends ErpIntegrationPort {
  constructor(private readonly client: LegacyErpClient) {
    super();
  }

  async fetchOrders() {
    const orders: ExternalOrder[] = [];
    const rejected: RejectedExternalOrder[] = [];

    for (const row of await this.client.listOrders()) {
      const reject = (reason: string) => rejected.push({ externalRef: row.ORDER_NO, reason });
      const status = FROM_LEGACY[row.STAT];
      const quantity = Number(row.QTY);
      const dueDate = parseLegacyDate(row.DUE_DT);

      if (!status) reject(`Unmapped legacy status "${row.STAT}"`);
      else if (!Number.isInteger(quantity) || quantity < 1) reject(`Invalid quantity "${row.QTY}"`);
      else if (!dueDate) reject(`Invalid due date "${row.DUE_DT}"`);
      else orders.push({ externalRef: row.ORDER_NO, productName: row.ITEM_DESC, quantity, dueDate, status });
    }
    return { orders, rejected };
  }

  async pushStatus(externalRef: string, status: OrderStatus): Promise<void> {
    try {
      await this.client.setStatus(externalRef, TO_LEGACY[status]);
    } catch (e) {
      // Legacy errors never leak into our domain; they are translated to our codes.
      if (e instanceof Error && e.message.includes('LOCKED')) {
        throw new AppError('VERSION_CONFLICT', 'The order is locked in the ERP. Try again later.');
      }
      throw new AppError('INTERNAL', 'The ERP rejected the change');
    }
  }
}
