import type { ApiErrorCode } from '../shared/types.ts';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly fields?: Record<string, string>;

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    fields?: Record<string, string>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

export function notFound(message = 'Resource not found'): AppError {
  return new AppError(404, 'NOT_FOUND', message);
}

export function forbidden(message = 'You do not have permission to access this resource'): AppError {
  return new AppError(403, 'FORBIDDEN', message);
}

export function unauthenticated(message = 'Authentication required'): AppError {
  return new AppError(401, 'UNAUTHENTICATED', message);
}

export function conflict(message: string): AppError {
  return new AppError(409, 'CONFLICT', message);
}

export function validationError(message: string, fields?: Record<string, string>): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, fields);
}
