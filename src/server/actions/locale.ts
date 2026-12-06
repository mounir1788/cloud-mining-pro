"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/server/auth/current";

export async function setLocaleAction(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365, httpOnly: false });
  const user = await getCurrentUser();
  if (user) await db.userProfile.updateMany({ where: { userId: user.id }, data: { locale } });
  revalidatePath("/", "layout");
}
