"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import type { ActionResult } from "@/server/actions/result";
import type { ComponentProps } from "react";

type Action<T> = (prev: ActionResult<T>, form: FormData) => Promise<ActionResult<T>>;
type FormCtx = { state: ActionResult<unknown>; pending: boolean; hydrated: boolean };
const Ctx = createContext<FormCtx>({ state: { ok: false }, pending: false, hydrated: false });

const noopSubscribe = () => () => {};
/** false during SSR and hydration, true once React owns the form (so it never falls back to a native submit). */
function useHydrated() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/**
 * Form bound to a Server Action. Keeps typed values on validation errors,
 * shows translated toasts, exposes field errors and sends an idempotency key
 * (kept across retries of the same submission, renewed after each success,
 * so double-clicks and retried requests never duplicate an operation).
 */
export function ActionForm<T>({
  action,
  children,
  className,
  resetOnSuccess = false,
  refreshOnSuccess = true,
  toastOnSuccess = true,
  onResult,
  confirmMessage,
}: {
  action: Action<T>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  refreshOnSuccess?: boolean;
  toastOnSuccess?: boolean;
  onResult?: (r: ActionResult<T>) => void;
  confirmMessage?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionResult<T>, FormData>(action, { ok: false });
  const [, startTransition] = useTransition();
  const hydrated = useHydrated();
  const idemKey = useRef<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const lastNonce = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!state.nonce || state.nonce === lastNonce.current) return;
    lastNonce.current = state.nonce;
    if (state.ok) {
      if (toastOnSuccess && state.message) toast.success(t(state.message));
      if (resetOnSuccess) formRef.current?.reset();
      idemKey.current = null;
      if (refreshOnSuccess) router.refresh();
    } else if (state.error) {
      toast.error(t(state.error === "generic" ? "errors.generic" : `errors.${state.error}`, state.errorParams));
    }
    onResult?.(state);
  }, [state, t, resetOnSuccess, refreshOnSuccess, toastOnSuccess, onResult, router]);

  return (
    <Ctx value={{ state: state as ActionResult<unknown>, pending, hydrated }}>
      <form
        ref={formRef}
        className={className}
        method="post"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          if (confirmMessage && !window.confirm(confirmMessage)) return;
          const fd = new FormData(e.currentTarget);
          idemKey.current ??= newKey();
          fd.set("idempotencyKey", idemKey.current);
          startTransition(() => formAction(fd));
        }}
      >
        {children}
      </form>
    </Ctx>
  );
}

export function useFormState() {
  return useContext(Ctx);
}

export function useFieldError(name: string): string | undefined {
  const { state } = useContext(Ctx);
  const { t } = useI18n();
  const code = state.fieldErrors?.[name];
  if (!code) return undefined;
  return t(`errors.${code}`);
}

export function SubmitButton({ children, ...props }: ComponentProps<typeof Button>) {
  const { pending, hydrated } = useContext(Ctx);
  return (
    <Button type="submit" disabled={pending || !hydrated || props.disabled} aria-busy={pending} {...props}>
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}
