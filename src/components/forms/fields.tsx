"use client";

import type { ComponentProps, ReactNode } from "react";
import { Input, Label, Select, Textarea, FieldError } from "@/components/ui/form-controls";
import { useFieldError } from "./action-form";

type Base = { name: string; label: ReactNode; hint?: ReactNode; className?: string };

export function TextField({ name, label, hint, className, ...props }: Base & Omit<ComponentProps<"input">, "name">) {
  const error = useFieldError(name);
  const id = `f-${name}`;
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={name} aria-invalid={!!error} aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && !error && <p id={`${id}-hint`} className="mt-1.5 text-xs text-subtle">{hint}</p>}
      <FieldError>{error}</FieldError>
    </div>
  );
}

export function TextAreaField({ name, label, hint, className, ...props }: Base & Omit<ComponentProps<"textarea">, "name">) {
  const error = useFieldError(name);
  const id = `f-${name}`;
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} name={name} aria-invalid={!!error} {...props} />
      {hint && !error && <p className="mt-1.5 text-xs text-subtle">{hint}</p>}
      <FieldError>{error}</FieldError>
    </div>
  );
}

export function SelectField({ name, label, hint, className, children, ...props }: Base & Omit<ComponentProps<"select">, "name">) {
  const error = useFieldError(name);
  const id = `f-${name}`;
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} name={name} aria-invalid={!!error} {...props}>{children}</Select>
      {hint && !error && <p className="mt-1.5 text-xs text-subtle">{hint}</p>}
      <FieldError>{error}</FieldError>
    </div>
  );
}
