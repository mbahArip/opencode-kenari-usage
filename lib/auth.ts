export async function fetchWithAuth(
  url: string,
  apiKey: string | undefined,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (apiKey) headers.set("Authorization", `Bearer ${apiKey}`);
  return fetch(url, { ...init, headers });
}
