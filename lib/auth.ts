export function authHeaders(apiKey: string | undefined): Record<string, string> {
  if (!apiKey) return {};
  return { Authorization: `Bearer ${apiKey}` };
}

export async function fetchWithAuth(
  url: string,
  apiKey: string | undefined,
  init?: RequestInit,
): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: { ...(init?.headers as Record<string, string> | undefined), ...authHeaders(apiKey) },
  });
}
