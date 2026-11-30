import type { ChangeStatusInput, CreateOrderInput, ListOrdersQuery, LoginResponse, OrderDto, OrderEventDto, OrderPage, OrderSummary, ProposalDto } from '@dashboard/contracts';
import { request } from './http';

const qs = (query: Partial<ListOrdersQuery>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value));
  return params.toString();
};

export const api = {
  login: (email: string, password: string) => request<LoginResponse>('POST', '/api/auth/login', { body: { email, password }, public: true }),
  listOrders: (query: Partial<ListOrdersQuery>) => request<OrderPage>('GET', `/api/orders?${qs(query)}`),
  createOrder: (input: CreateOrderInput) => request<OrderDto>('POST', '/api/orders', { body: input }),
  changeStatus: (id: string, status: ChangeStatusInput['status'], version: number) =>
    request<OrderDto>('PATCH', `/api/orders/${id}`, { body: { status }, headers: { 'If-Match': String(version) } }),
  orderSummary: () => request<OrderSummary>('GET', '/api/orders/summary'),
  orderEvents: (id: string) => request<OrderEventDto[]>('GET', `/api/orders/${id}/events`),
  propose: (text: string) => request<ProposalDto>('POST', '/api/agent/propose', { body: { text } }),
  confirm: (proposalId: string) => request<{ order: OrderDto }>('POST', '/api/agent/confirm', { body: { proposalId } }),
};
