import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, request, setToken, setUnauthorizedHandler } from './http';

const respond = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

describe('http client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setToken(null);
    setUnauthorizedHandler(null);
  });

  it('sends the bearer token and JSON body', async () => {
    const fetchMock = respond(200, { ok: true });
    vi.stubGlobal('fetch', fetchMock);
    setToken('abc');
    await request('POST', '/api/orders', { body: { a: 1 }, headers: { 'If-Match': '2' } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/orders');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer abc', 'Content-Type': 'application/json', 'If-Match': '2' });
    expect(init.body).toBe('{"a":1}');
  });

  it('turns the standard error shape into an ApiError', async () => {
    vi.stubGlobal('fetch', respond(400, { error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: [{ path: 'quantity', message: 'must be greater than 0' }] } }));
    const err = await request('POST', '/api/orders', { body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR', details: [{ path: 'quantity', message: 'must be greater than 0' }] });
  });

  it('reports a network failure as ApiError NETWORK', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(request('GET', '/api/orders')).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('calls the unauthorized handler on 401 so the session can be cleared', async () => {
    vi.stubGlobal('fetch', respond(401, { error: { code: 'UNAUTHENTICATED', message: 'Invalid or expired token' } }));
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    await request('GET', '/api/orders').catch(() => undefined);
    expect(handler).toHaveBeenCalledOnce();
  });
});
