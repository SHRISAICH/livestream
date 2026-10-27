export const getToken = () => localStorage.getItem("sl_token");
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...((options.headers as Record<string, string>) || {}),
  };
  if (getToken()) headers.Authorization = "Bearer " + getToken();
  if (options.body && !(options.body instanceof FormData))
    headers["Content-Type"] = "application/json";
  const res = await fetch("/api" + path, { ...options, headers });
  if (!res.ok) {
    let msg = "Request failed";
    try {
      msg = (await res.json()).error || msg;
    } catch {}
    throw new Error(msg);
  }
  const body = await res.text();
  if (!body.trim()) return undefined as T;
  return JSON.parse(body) as T;
}
