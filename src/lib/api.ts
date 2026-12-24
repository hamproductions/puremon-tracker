const base = import.meta.env.PUBLIC_ENV__API_BASE?.replace(/\/+$/, '');

export const isApiConfigured = Boolean(base);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

export async function api<T = void>(
  path: string,
  { method = 'GET', body }: ApiOptions = {}
): Promise<T> {
  if (!isApiConfigured) throw new Error('api required');
  const binary = body instanceof Blob;
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined || binary ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : binary ? body : JSON.stringify(body)
  });
  const data = (await response.json().catch(() => null)) as T;
  if (!response.ok) {
    const message = (data as { message?: string } | null)?.message;
    throw new ApiError(message ?? `Request failed (${response.status}).`, response.status);
  }
  return data;
}
