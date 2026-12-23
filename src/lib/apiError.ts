export class ApiError extends Error {
  status: number;
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
  data?: unknown;

  constructor(
    message: string,
    status: number,
    extra?: { code?: string; retryable?: boolean; retryAfterSeconds?: number; data?: unknown }
  ) {
    super(message);
    this.status = status;
    this.code = extra?.code;
    this.retryable = extra?.retryable;
    this.retryAfterSeconds = extra?.retryAfterSeconds;
    this.data = extra?.data;
  }
}

