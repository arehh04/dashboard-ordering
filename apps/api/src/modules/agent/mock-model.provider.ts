import { AppError } from '../../common/errors';
import { ModelProvider, ToolCall } from './model.provider';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MS_PER_DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const unclear = (message: string) => new AppError('VALIDATION_ERROR', message, [{ path: 'text', message }]);

function parseDue(raw: string, now: Date): string | null {
  const text = raw.trim().toLowerCase();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const plus = (days: number) => iso(new Date(today.getTime() + days * MS_PER_DAY));

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  if (text === 'today') return plus(0);
  if (text === 'tomorrow') return plus(1);
  const inDays = text.match(/^in (\d{1,3}) days?$/);
  if (inDays) return plus(Number(inDays[1]));
  const weekday = DAYS.indexOf(text.replace(/^next /, ''));
  if (weekday >= 0) {
    const delta = (weekday - today.getUTCDay() + 7) % 7 || 7; // always the next occurrence, never today
    return plus(delta);
  }
  return null;
}

function parseStatus(text: string): string | null {
  const t = text.toLowerCase();
  if (/cancel/.test(t)) return 'CANCELLED';
  if (/complet|finish|done/.test(t)) return 'COMPLETED';
  if (/in[ -]progress|start|begin/.test(t)) return 'IN_PROGRESS';
  if (/pending|reopen|pause|back/.test(t)) return 'PENDING';
  return null;
}

/** Deterministic stand-in for an LLM: keeps the demo and the tests key-free and repeatable. */
export class MockModelProvider extends ModelProvider {
  async interpret(text: string, now: Date): Promise<ToolCall> {
    const code = text.match(/\bPO-(\d{1,6})\b/i);
    if (code) {
      const status = parseStatus(text);
      if (!status) throw unclear('I found an order code but not what to do with it. Try "start PO-000001".');
      return { tool: 'update_order_status', args: { orderCode: `PO-${code[1]!.padStart(6, '0')}`, status } };
    }

    const create = text.match(/\b(?:create|add|new|make)\b[^\d]*?(\d+)\s+(.+?)\s+due\s+(.+?)\s*$/i);
    if (/\border\b/i.test(text) && /\b(?:create|add|new|make)\b/i.test(text)) {
      if (!create) throw unclear('I need a quantity, a product and a due date. Try "Create an order for 200 steel brackets due Friday".');
      const dueDate = parseDue(create[3]!, now);
      if (!dueDate) throw unclear(`I could not read the due date "${create[3]}". Use YYYY-MM-DD, tomorrow, in 5 days, or a weekday.`);
      return { tool: 'create_order', args: { productName: create[2]!.trim(), quantity: Number(create[1]), dueDate } };
    }

    throw unclear('I can create an order or change an order status. Try "Create an order for 200 steel brackets due Friday" or "start PO-000001".');
  }
}
