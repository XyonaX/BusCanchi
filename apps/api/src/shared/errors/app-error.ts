export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  static badRequest(message: string, details?: unknown, code = 'bad_request'): AppError {
    return new AppError(400, code, message, details);
  }

  static unauthorized(message = 'Authentication required', code = 'unauthorized'): AppError {
    return new AppError(401, code, message);
  }

  static forbidden(message = 'Insufficient permissions', code = 'forbidden'): AppError {
    return new AppError(403, code, message);
  }

  static notFound(message = 'Resource not found', code = 'not_found'): AppError {
    return new AppError(404, code, message);
  }

  static conflict(message: string, details?: unknown, code = 'conflict'): AppError {
    return new AppError(409, code, message, details);
  }

  static tooManyRequests(message = 'Too many requests', code = 'rate_limit_exceeded'): AppError {
    return new AppError(429, code, message);
  }

  static badGateway(
    message = 'Upstream service error',
    details?: unknown,
    code = 'bad_gateway',
  ): AppError {
    return new AppError(502, code, message, details);
  }

  static serviceUnavailable(
    message = 'Service temporarily unavailable',
    details?: unknown,
    code = 'service_unavailable',
  ): AppError {
    return new AppError(503, code, message, details);
  }
}
