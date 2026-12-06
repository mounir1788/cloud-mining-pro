import "server-only";
import { ZodError } from "zod";
import { unstable_rethrow } from "next/navigation";
import { isAppError } from "@/lib/errors";

export type ActionResult<T = undefined> = {
  ok: boolean;
  /** i18n key of a success message */
  message?: string;
  /** error code → translated as errors.<code> */
  error?: string;
  errorParams?: Record<string, string | number>;
  fieldErrors?: Partial<Record<string, string>>;
  data?: T;
  /** increments on every submission so clients can react to repeated results */
  nonce?: number;
};

export const initialResult: ActionResult = { ok: false };

/** Converts thrown errors into a serializable result; Next.js internals (redirect…) are re-thrown. */
export async function run<T = undefined>(fn: () => Promise<ActionResult<NoInfer<T>>>): Promise<ActionResult<T>> {
  try {
    return { ...(await fn()), nonce: Date.now() };
  } catch (e) {
    unstable_rethrow(e);
    if (isAppError(e)) return { ok: false, error: e.code, errorParams: e.meta, nonce: Date.now() };
    if (e instanceof ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of e.issues) {
        const k = String(issue.path[0] ?? "form");
        if (!fieldErrors[k]) fieldErrors[k] = /^[A-Z_]+$/.test(issue.message) ? issue.message : "VALIDATION";
      }
      return { ok: false, error: "VALIDATION", fieldErrors, nonce: Date.now() };
    }
    console.error("[action] unexpected error", e);
    return { ok: false, error: "generic", nonce: Date.now() };
  }
}

export function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

export function bool(form: FormData, key: string): boolean {
  const v = form.get(key);
  return v === "on" || v === "true" || v === "1";
}
