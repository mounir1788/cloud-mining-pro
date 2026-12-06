"use client";

import type { ReactNode } from "react";
import { ActionForm, SubmitButton } from "@/components/forms/action-form";
import { markNotificationsReadAction } from "@/server/actions/account";

export function MarkAllReadButton({ label, icon }: { label: string; icon: ReactNode }) {
  return (
    <ActionForm action={markNotificationsReadAction}>
      <SubmitButton size="sm" variant="secondary">{icon}{label}</SubmitButton>
    </ActionForm>
  );
}
