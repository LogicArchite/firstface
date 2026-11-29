export class HttpError extends Error {
  constructor(status, message, code = undefined) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const bad = (msg = '请求参数有误') => new HttpError(400, msg, 'BAD_REQUEST');
export const unauthorized = (msg = '请先登录') => new HttpError(401, msg, 'UNAUTHORIZED');
export const forbidden = (msg = '没有权限执行该操作') => new HttpError(403, msg, 'FORBIDDEN');
export const notFound = (msg = '资源不存在') => new HttpError(404, msg, 'NOT_FOUND');
export const conflict = (msg = '操作冲突') => new HttpError(409, msg, 'CONFLICT');

/** 包裹 async 路由，统一交给错误中间件 */
export const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
