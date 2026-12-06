"use client";

import { Toaster } from "sonner";

export function AppToaster({ dir }: { dir: "rtl" | "ltr" }) {
  return <Toaster theme="dark" position="top-center" dir={dir} richColors closeButton toastOptions={{ className: "!rounded-xl" }} />;
}
