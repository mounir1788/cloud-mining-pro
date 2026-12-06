/* Idempotent seed: safe to run many times. */
import "dotenv/config";
import { db } from "../src/lib/db";
import { ensureAdmin, ensureRoles } from "../src/server/services/bootstrap";
import { SETTING_DEFS, SETTING_KEYS } from "../src/server/services/settings";
import { LIVE_FAQS, LIVE_PLAN_DESCRIPTIONS } from "./seed-live-content";

const LIVE = process.env.PLATFORM_MODE === "live";

const PLANS = [
  // Hashrate sized so that, at an assumed 0.021 USDT per TH/s per day reaching the customer
  // (after electricity), the expected total payout is: free 2, Mini 24, Basic 57, Standard 130,
  // Pro 700, Elite 1,520 USDT. Real live payouts follow the pool's actual earnings, not this figure.
  {
    slug: "mini", name: "Mini", sortOrder: 1, isFeatured: false,
    hashrateTh: "24.32", durationDays: 47, priceUsdt: "20", dailyRewardPerTh: "0.021",
    descriptionEn: "The smallest contract: 24.32 TH/s of virtual hashrate for 47 days — the easiest way to try the simulation.",
    descriptionAr: "أصغر عقد: \u206624.32 TH/s\u2069 من قوة التعدين الافتراضية لمدة 47 يومًا — أسهل طريقة لتجربة المحاكاة.",
    descriptionFr: "Le plus petit contrat : 24,32 TH/s de puissance virtuelle pendant 47 jours — la façon la plus simple d'essayer la simulation.",
  },
  {
    slug: "basic", name: "Basic", sortOrder: 2, isFeatured: false,
    hashrateTh: "54.29", durationDays: 50, priceUsdt: "45", dailyRewardPerTh: "0.021",
    descriptionEn: "54.29 TH/s of virtual hashrate for 50 days.",
    descriptionAr: "‏\u206654.29 TH/s\u2069 من قوة التعدين الافتراضية لمدة 50 يومًا.",
    descriptionFr: "54,29 TH/s de puissance virtuelle pendant 50 jours.",
  },
  {
    slug: "standard", name: "Standard", sortOrder: 3, isFeatured: true,
    hashrateTh: "143.97", durationDays: 43, priceUsdt: "105", dailyRewardPerTh: "0.021",
    descriptionEn: "143.97 TH/s of virtual hashrate for 43 days.",
    descriptionAr: "‏\u2066143.97 TH/s\u2069 من قوة التعدين الافتراضية لمدة 43 يومًا.",
    descriptionFr: "143,97 TH/s de puissance virtuelle pendant 43 jours.",
  },
  {
    slug: "pro", name: "Pro", sortOrder: 4, isFeatured: false,
    hashrateTh: "854.71", durationDays: 39, priceUsdt: "500", dailyRewardPerTh: "0.021",
    descriptionEn: "854.71 TH/s of virtual hashrate for 39 days.",
    descriptionAr: "‏\u2066854.71 TH/s\u2069 من قوة التعدين الافتراضية لمدة 39 يومًا.",
    descriptionFr: "854,71 TH/s de puissance virtuelle pendant 39 jours.",
  },
  {
    slug: "elite", name: "Elite", sortOrder: 5, isFeatured: false, salesOpen: false,
    hashrateTh: "2261.91", durationDays: 32, priceUsdt: "1100", dailyRewardPerTh: "0.021",
    descriptionEn: "2261.91 TH/s of virtual hashrate for 32 days — the largest simulated contract.",
    descriptionAr: "‏\u20662261.91 TH/s\u2069 من قوة التعدين الافتراضية لمدة 32 يومًا — أكبر عقد محاكاة.",
    descriptionFr: "2261,91 TH/s de puissance virtuelle pendant 32 jours — le plus grand contrat simulé.",
  },
  {
    // Free welcome contract granted to every new account (never sold, see WELCOME_PLAN_SLUG).
    slug: "welcome-bonus", name: "Welcome Bonus", sortOrder: 0, isFeatured: false, isActive: false,
    hashrateTh: "1.37", durationDays: 70, priceUsdt: "0", dailyRewardPerTh: "0.021",
    descriptionEn: "Free welcome gift: 1.37 TH/s of virtual hashrate for 70 days, granted automatically at registration.",
    descriptionAr: "هدية ترحيبية مجانية: ‏1.37 TH/s من قوة التعدين الافتراضية لمدة 70 يومًا، تُمنح تلقائيًا عند التسجيل.",
    descriptionFr: "Cadeau de bienvenue gratuit : 1,37 TH/s de puissance virtuelle pendant 70 jours, attribué automatiquement à l'inscription.",
  },
];

const FAQS = [
  {
    questionEn: "Is this real cryptocurrency mining?",
    answerEn: "No. Cloud Mining Pro is a demonstration platform. No mining hardware is operated, no blockchain is used and no cryptocurrency is generated. Every hashrate, balance and reward is simulated by our software.",
    questionAr: "هل هذا تعدين حقيقي للعملات المشفرة؟",
    answerAr: "لا. Cloud Mining Pro منصة تجريبية. لا يتم تشغيل أي أجهزة تعدين ولا استخدام أي بلوكشين ولا توليد أي عملات مشفرة. جميع قوى التعدين والأرصدة والمكافآت محاكاة برمجيًا.",
    questionFr: "S'agit-il de minage réel de cryptomonnaies ?",
    answerFr: "Non. Cloud Mining Pro est une plateforme de démonstration. Aucun matériel de minage n'est utilisé, aucune blockchain n'est sollicitée et aucune cryptomonnaie n'est générée. Puissance, soldes et récompenses sont simulés par notre logiciel.",
  },
  {
    questionEn: "Can I deposit or withdraw real money?",
    answerEn: "No. Deposits and withdrawals are demo operations recorded only in our internal simulation ledger. Never send real funds to anyone claiming to represent this platform.",
    questionAr: "هل يمكنني إيداع أو سحب أموال حقيقية؟",
    answerAr: "لا. الإيداعات والسحوبات عمليات تجريبية تُسجَّل فقط في سجل المحاكاة الداخلي. لا ترسل أبدًا أموالًا حقيقية لأي شخص يدّعي أنه يمثل هذه المنصة.",
    questionFr: "Puis-je déposer ou retirer de l'argent réel ?",
    answerFr: "Non. Les dépôts et retraits sont des opérations de démonstration enregistrées uniquement dans notre registre de simulation interne. N'envoyez jamais de fonds réels à quiconque prétendant représenter cette plateforme.",
  },
  {
    questionEn: "How are simulated rewards calculated?",
    answerEn: "Daily simulated reward = virtual hashrate (TH/s) × simulated reward per TH per day × the platform's simulation multiplier. Values are rounded down to 8 decimals and recorded in your demo ledger.",
    questionAr: "كيف تُحسب المكافآت المحاكاة؟",
    answerAr: "المكافأة اليومية المحاكاة = قوة التعدين الافتراضية (TH/s) × المكافأة المحاكاة لكل TH يوميًا × معامل المحاكاة الخاص بالمنصة. تُقرَّب القيم للأسفل إلى 8 خانات عشرية وتُسجَّل في سجلك التجريبي.",
    questionFr: "Comment les récompenses simulées sont-elles calculées ?",
    answerFr: "Récompense quotidienne simulée = puissance virtuelle (TH/s) × récompense simulée par TH et par jour × multiplicateur de simulation de la plateforme. Les valeurs sont arrondies à 8 décimales inférieures et inscrites dans votre registre de démonstration.",
  },
  {
    questionEn: "When are simulated rewards credited?",
    answerEn: "Our backend engine runs on UTC time. The simulated reward for a day is credited after that day closes (00:00 UTC). Each day can only be credited once.",
    questionAr: "متى تُضاف المكافآت المحاكاة؟",
    answerAr: "يعمل محرك المحاكاة على توقيت UTC. تُضاف المكافأة المحاكاة ليوم ما بعد انتهاء ذلك اليوم (00:00 UTC). لا يمكن إضافة مكافأة اليوم الواحد إلا مرة واحدة.",
    questionFr: "Quand les récompenses simulées sont-elles créditées ?",
    answerFr: "Notre moteur fonctionne en heure UTC. La récompense simulée d'une journée est créditée après la clôture de cette journée (00:00 UTC). Chaque jour ne peut être crédité qu'une seule fois.",
  },
  {
    questionEn: "Do simulated results predict real mining profits?",
    answerEn: "No. Simulation parameters are illustrative and configured by administrators. They do not reflect real network difficulty, electricity costs or market prices, and must not be used as financial advice.",
    questionAr: "هل تتنبأ نتائج المحاكاة بأرباح التعدين الحقيقية؟",
    answerAr: "لا. معايير المحاكاة توضيحية ويضبطها المسؤولون. لا تعكس صعوبة الشبكة الحقيقية ولا تكاليف الكهرباء ولا أسعار السوق، ولا يجوز اعتبارها نصيحة مالية.",
    questionFr: "Les résultats simulés prédisent-ils des profits réels ?",
    answerFr: "Non. Les paramètres de simulation sont illustratifs et configurés par les administrateurs. Ils ne reflètent ni la difficulté réelle du réseau, ni le coût de l'électricité, ni les prix du marché, et ne constituent pas un conseil financier.",
  },
  {
    questionEn: "How do I protect my account?",
    answerEn: "Use a unique password and enable two-factor authentication (TOTP) from Account settings. You can also review and revoke your active sessions there.",
    questionAr: "كيف أحمي حسابي؟",
    answerAr: "استخدم كلمة مرور فريدة وفعّل المصادقة الثنائية (TOTP) من إعدادات الحساب. يمكنك أيضًا مراجعة جلساتك النشطة وإلغاؤها من هناك.",
    questionFr: "Comment protéger mon compte ?",
    answerFr: "Utilisez un mot de passe unique et activez l'authentification à deux facteurs (TOTP) dans les paramètres du compte. Vous pouvez aussi y consulter et révoquer vos sessions actives.",
  },
];

async function main() {
  await ensureRoles(db);

  for (const p of PLANS) {
    const data = LIVE ? { ...p, ...LIVE_PLAN_DESCRIPTIONS[p.slug] } : p;
    await db.miningPlan.upsert({ where: { slug: p.slug }, create: data, update: {} });
  }

  for (const key of SETTING_KEYS) {
    const value = SETTING_DEFS[key].default as unknown as object;
    await db.platformSetting.upsert({ where: { key }, create: { key, value }, update: {} });
  }

  if ((await db.faq.count()) === 0) {
    await db.faq.createMany({ data: (LIVE ? LIVE_FAQS : FAQS).map((f, i) => ({ ...f, sortOrder: i + 1 })) });
  }

  // Live mode starts without announcements (the admin publishes real news).
  if (!LIVE && (await db.announcement.count()) === 0) {
    await db.announcement.create({
      data: {
        level: "INFO",
        titleEn: "Welcome to the simulation",
        titleAr: "مرحبًا بك في المحاكاة",
        titleFr: "Bienvenue dans la simulation",
        bodyEn: "Every figure on this platform is simulated demo data. Explore plans, deposits and rewards safely — no real funds are involved.",
        bodyAr: "كل رقم على هذه المنصة بيانات تجريبية محاكاة. استكشف الخطط والإيداعات والمكافآت بأمان — لا توجد أي أموال حقيقية.",
        bodyFr: "Chaque chiffre de cette plateforme est une donnée de démonstration simulée. Explorez plans, dépôts et récompenses en toute sécurité — aucun fonds réel n'est impliqué.",
      },
    });
  }

  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    const r = await ensureAdmin(db, email, password);
    console.log(`Administrator ${email} ${r.created ? "created" : "already existed (role ensured)"}.`);
  } else {
    console.log("ADMIN_EMAIL / ADMIN_PASSWORD not set: no administrator created (use `npm run admin:create`).");
  }
  console.log("Seed completed.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
