import nodemailer, { type Transporter } from "nodemailer";
import type { DbOrTx } from "@/lib/db";
import { isLiveMode } from "@/lib/mode";

type Locale = "en" | "ar" | "fr";
type Mail = { to: string; subject: string; text: string };

const DEMO_FOOTER: Record<Locale, string> = {
  en: "Cloud Mining Pro is a DEMO platform. All balances, deposits, mining rewards and transactions are simulated. No real cryptocurrency is generated or transferred.",
  ar: "Cloud Mining Pro منصة تجريبية. جميع الأرصدة والإيداعات ومكافآت التعدين والمعاملات محاكاة. لا يتم توليد أو تحويل أي عملات مشفرة حقيقية.",
  fr: "Cloud Mining Pro est une plateforme de DÉMONSTRATION. Tous les soldes, dépôts, récompenses de minage et transactions sont simulés. Aucune cryptomonnaie réelle n'est générée ni transférée.",
};

/** Live mode: no demo wording — a plain security note instead. */
const LIVE_FOOTER: Record<Locale, string> = {
  en: "Cloud Mining Pro — this message was sent automatically. Never share this link with anyone; our team will never ask you for it.",
  ar: "Cloud Mining Pro — أُرسلت هذه الرسالة تلقائيًا. لا تشارك هذا الرابط مع أي شخص؛ فريقنا لن يطلبه منك أبدًا.",
  fr: "Cloud Mining Pro — ce message a été envoyé automatiquement. Ne partagez jamais ce lien ; notre équipe ne vous le demandera jamais.",
};

const TEMPLATES = {
  verify: {
    en: { subject: "Verify your e-mail — Cloud Mining Pro (Demo)", body: "Hello {name},\n\nPlease confirm your e-mail address by opening this link (valid for 24 hours):\n{link}\n\nIf you did not create an account, ignore this message." },
    ar: { subject: "تأكيد بريدك الإلكتروني — Cloud Mining Pro (تجريبي)", body: "مرحبًا {name}،\n\nيرجى تأكيد بريدك الإلكتروني بفتح الرابط التالي (صالح لمدة 24 ساعة):\n{link}\n\nإذا لم تقم بإنشاء حساب، تجاهل هذه الرسالة." },
    fr: { subject: "Vérifiez votre e-mail — Cloud Mining Pro (Démo)", body: "Bonjour {name},\n\nVeuillez confirmer votre adresse e-mail en ouvrant ce lien (valable 24 heures) :\n{link}\n\nSi vous n'avez pas créé de compte, ignorez ce message." },
  },
  reset: {
    en: { subject: "Reset your password — Cloud Mining Pro (Demo)", body: "Hello,\n\nA password reset was requested for your account. Open this link within 1 hour to choose a new password:\n{link}\n\nIf you did not request this, you can ignore this e-mail; your password stays unchanged." },
    ar: { subject: "إعادة تعيين كلمة المرور — Cloud Mining Pro (تجريبي)", body: "مرحبًا،\n\nتم طلب إعادة تعيين كلمة المرور لحسابك. افتح هذا الرابط خلال ساعة واحدة لاختيار كلمة مرور جديدة:\n{link}\n\nإذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة؛ ستبقى كلمة مرورك كما هي." },
    fr: { subject: "Réinitialisez votre mot de passe — Cloud Mining Pro (Démo)", body: "Bonjour,\n\nUne réinitialisation du mot de passe a été demandée pour votre compte. Ouvrez ce lien dans l'heure pour choisir un nouveau mot de passe :\n{link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail ; votre mot de passe reste inchangé." },
  },
} as const;

export type EmailTemplate = keyof typeof TEMPLATES;

export function renderEmail(template: EmailTemplate, locale: string, vars: Record<string, string>): { subject: string; text: string } {
  const loc: Locale = locale === "ar" || locale === "fr" ? locale : "en";
  const t = TEMPLATES[template][loc];
  const body = t.body.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
  if (isLiveMode()) {
    return { subject: t.subject.replace(/ \((Demo|Démo|تجريبي)\)$/, ""), text: `${body}\n\n—\n${LIVE_FOOTER[loc]}` };
  }
  return { subject: t.subject, text: `${body}\n\n—\n${DEMO_FOOTER[loc]}` };
}

/** "Name <address>" or "address" → Brevo sender object. */
export function parseSender(from: string): { name?: string; email: string } | null {
  const m = from.trim().match(/^(?:"?([^"<]*?)"?\s*<([^<>\s]+@[^<>\s]+)>|([^<>\s]+@[^<>\s]+))$/);
  if (!m) return null;
  const email = m[2] ?? m[3];
  const name = m[1]?.trim();
  return name ? { name, email } : { email };
}

/** Brevo transactional API (official docs: POST https://api.brevo.com/v3/smtp/email, header api-key). */
async function sendWithBrevo(mail: Mail, fetchImpl: typeof fetch = fetch) {
  const sender = parseSender(process.env.SMTP_FROM ?? "");
  if (!sender) throw new Error("SMTP_FROM must be an address or \"Name <address>\"");
  const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY ?? "", "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender, to: [{ email: mail.to }], subject: mail.subject, textContent: mail.text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Brevo HTTP ${res.status}: ${body.slice(0, 300)}`);
  }
}

let transport: Transporter | null = null;
function getTransport() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) return null;
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
  });
  return transport;
}

/** One-time tokens never reach the database or the admin UI: only the delivered e-mail contains them. */
export function redactTokens(text: string): string {
  return text.replace(/([?&]token=)[^\s&]+/g, "$1[redacted]");
}

/**
 * Every e-mail is recorded in `email_outbox` (with security tokens redacted).
 * With SMTP configured it is sent; without SMTP it is marked LOGGED and the full
 * message is printed to the server console only (local development).
 */
export async function sendEmail(db: DbOrTx, mail: Mail) {
  const row = await db.emailOutbox.create({ data: { to: mail.to, subject: mail.subject, text: redactTokens(mail.text) } });
  const brevo = Boolean(process.env.BREVO_API_KEY && process.env.SMTP_FROM);
  const t = brevo ? null : getTransport();
  if (!brevo && !t) {
    await db.emailOutbox.update({ where: { id: row.id }, data: { status: "LOGGED" } });
    if (process.env.NODE_ENV !== "test") {
      console.info(`[email:LOGGED] to=${mail.to} subject="${mail.subject}"\n${mail.text}\n`);
    }
    return { id: row.id, status: "LOGGED" as const };
  }
  try {
    if (brevo) await sendWithBrevo(mail);
    else await t!.sendMail({ from: process.env.SMTP_FROM, to: mail.to, subject: mail.subject, text: mail.text });
    await db.emailOutbox.update({ where: { id: row.id }, data: { status: "SENT", sentAt: new Date() } });
    return { id: row.id, status: "SENT" as const };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await db.emailOutbox.update({ where: { id: row.id }, data: { status: "FAILED", error: error.slice(0, 500) } });
    console.error(`[email:FAILED] to=${mail.to}: ${error}`);
    return { id: row.id, status: "FAILED" as const };
  }
}

export function appUrl(path: string): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}
