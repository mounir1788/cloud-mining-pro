/** Business error with a stable code; the UI translates `errors.<code>`. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
    public readonly meta?: Record<string, string | number>,
  ) {
    super(message ?? code);
    this.name = "AppError";
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}
