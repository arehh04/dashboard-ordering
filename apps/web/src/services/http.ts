export interface FieldError {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: FieldError[] = [],
  ) {
    super(message);
  }
}

/** Empty in dev (Vite proxies /api) and in the Docker image (nginx proxies /api); set VITE_API_URL for split hosting. */
const API_BASE = import.meta.env.VITE_API_URL ?? '';

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** The access token lives in memory only (never localStorage), so a script cannot read it from storage. */
export const setToken = (value: string | null) => {
  token = value;
};
export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorized = handler;
};

interface RequestOptions {
  body?: unknown;
  headers?: Record<string, string>;
  /** Login only: a 401 here means "wrong password", not "session expired". */
  public?: boolean;
}

export async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(API_BASE + path, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection and try again.');
  }

  const data = await response.json().catch(() => null);
  if (response.ok) return data as T;

  if (response.status === 401 && !options.public) onUnauthorized?.();
  const error = data?.error;
  throw new ApiError(response.status, error?.code ?? 'UNKNOWN', error?.message ?? 'Something went wrong', error?.details ?? []);
}
