export type Role = 'admin' | 'viewer';
export interface Session {
  admin: { id: string; username: string; role: Role };
  csrfToken: string;
}
export interface Overview { database: 'connected'; version: string }
export interface AuditEntry {
  id: string;
  adminId: string | null;
  action: string;
  requestId: string | null;
  createdAt: string;
}

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/' + path, {
      credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(20000),...init
    });
  } catch {
    throw new RequestError(0, '无法连接服务，请检查网络后重试。');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.ok !== true) {
    if (response.status === 401) throw new RequestError(401, '登录信息无效，请重新登录。');
    if (response.status === 429) throw new RequestError(429, '请求过于频繁，请稍后重试。');
    if (response.status === 403) {
      if (body?.error?.code === 'ORIGIN_DENIED') throw new RequestError(403, '当前后台地址未获授权，请核对服务端 CORS_ORIGINS 中的协议、主机和端口。');
      if (body?.error?.code === 'CSRF_DENIED') throw new RequestError(403, '会话校验信息已变化，请刷新页面后重试。');
      throw new RequestError(403, '当前会话没有执行此操作的权限。');
    }
    if (response.status === 400 && path === 'auth/login') throw new RequestError(400, '请输入有效的管理员账号和密码。');
    if ([400,404,409,413,415,422].includes(response.status)) {
      const message=body?.error?.message ?? (response.status===413?'文件或请求过大。':'请求未通过校验。');
      throw new RequestError(response.status,message);
    }
    throw new RequestError(response.status, '服务暂不可用，请稍后重试。');
  }
  return body.data as T;
}
