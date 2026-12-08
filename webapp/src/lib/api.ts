let csrfToken: string | null = null;
let sessionRecovery: Promise<void> | null = null;
const readRetryDelays = [250, 500, 1000];

function wait(delay: number) {
  return new Promise(resolve => window.setTimeout(resolve, delay));
}

async function fetchRead(path: string, options: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; attempt <= readRetryDelays.length; attempt += 1) {
    try {
      const response = await fetch(path, { ...options, method: "GET", credentials: "same-origin" });
      if (![502, 503, 504].includes(response.status) || attempt === readRetryDelays.length) return response;
    } catch {
      if (attempt === readRetryDelays.length) {
        throw new ApiError("无法连接当前本地服务，请保持当前页面并稍后重试", 0, {
          action: "服务恢复后可重新读取；当前输入和本机草稿不会因重试被清空",
        });
      }
    }
    await wait(readRetryDelays[attempt]);
  }
  throw new ApiError("本地服务恢复重试已结束", 0);
}

async function recoverSession() {
  if (!sessionRecovery) sessionRecovery = (async () => {
    const page = await fetchRead(location.pathname.startsWith("/demo") ? "/session-bootstrap" : "/", { cache: "no-store" });
    if (!page.ok) throw new ApiError("本地服务尚未恢复，无法重建会话，请保持当前页面后重试", page.status);
    const response = await fetchRead("/api/topics/bootstrap", { cache: "no-store" });
    let data: any = {};
    try { data = await response.json(); } catch { /* an invalid bootstrap response is handled below */ }
    if (!response.ok || !data.csrf_token) throw new ApiError("无法恢复本地会话，请保持当前页面后重试", response.status);
    csrfToken = data.csrf_token;
  })().finally(() => { sessionRecovery = null; });
  return sessionRecovery;
}

export class ApiError extends Error {
  code?: string;
  field?: string;
  action?: string;
  status: number;
  item?: string;
  constructor(message: string, status = 500, details: Record<string, any> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = details.code;
    this.field = details.field;
    this.action = details.action;
    this.item = details.item;
  }
}

export async function api<T = any>(path: string, options: RequestInit = {}, recovered = false): Promise<T> {
  if(path==='/api/workspace/select')await (await import('./contentDraft')).flushContentDrafts();
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers);
  if (method !== "GET") {
    if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
    if (!headers.has("Idempotency-Key")) headers.set("Idempotency-Key", crypto.randomUUID());
  }
  let response: Response;
  try {
    response = method === "GET"
      ? await fetchRead(path, { ...options, headers })
      : await fetch(path, { ...options, method, headers, credentials: "same-origin" });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("无法连接当前本地服务，请保持当前页面并稍后重试", 0, {
      action: "请确认操作结果后重试；当前输入和本机草稿不会因重试被清空",
    });
  }
  let result: any = {};
  try { result = await response.json(); } catch { /* media responses are handled by download URLs */ }
  if (result?.csrf_token) csrfToken = result.csrf_token;
  if (!response.ok) {
    const details = typeof result.error === "object" && result.error ? result.error : result;
    // Retry only an explicit pre-execution session rejection, never a network error.
    if (!recovered && ((response.status === 401 && details.code === "SESSION_REQUIRED") || (response.status === 403 && details.code === "CSRF_REQUIRED"))) {
      await recoverSession();
      return api<T>(path, { ...options, headers }, true);
    }
    throw new ApiError(details.message || (typeof result.error === "string" ? result.error : `请求失败（HTTP ${response.status}）`), response.status, details);
  }
  return result as T;
}

export function jsonOptions(method: string, payload?: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload ?? {}) };
}

export function uploadOptions(file: File | Blob, method = "POST"): RequestInit {
  return { method, headers: { "Content-Type": "application/octet-stream" }, body: file };
}

export function formatNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return "未读取";
  return typeof value === "number" ? new Intl.NumberFormat("zh-CN").format(value) : String(value);
}

export function errorText(error: unknown) {
  if (error instanceof ApiError) return `${error.message}${error.action ? `\n怎么改：${error.action}` : ""}`;
  return error instanceof Error ? error.message : "操作未完成，请检查当前输入后重试";
}
