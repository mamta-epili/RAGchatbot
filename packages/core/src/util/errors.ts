/** Error thrown by every adapter so callers can catch one type. */
export class RagError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(code: string, message: string, options?: { status?: number; cause?: unknown }) {
    super(message);
    this.name = "RagError";
    this.code = code;
    this.status = options?.status;
    this.cause = options?.cause;
  }
}

export function assertPresent<T>(value: T | undefined | null, message: string): T {
  if (value === undefined || value === null || value === "") {
    throw new RagError("config", message);
  }
  return value;
}
