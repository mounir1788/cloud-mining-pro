/* Idempotent seed: safe to run many times. */
import "dotenv/config";
import { db } from "../src/lib/db";
import { ensureAdmin, ensureRoles } from "../src/server/services/bootstrap";
import { SETTING_DEFS, SETTING_KEYS } from "../src/server/services/settings";

const PLANS = [
  {
    slug: "starter", name: "Starter", sortOrder: 1, isFeatured: false,
    hashrateTh: "10", durationDays: 30, priceUsdt: "30", dailyRewardPerTh: "0.055",
    descriptionEn: "Entry-level simulation: 10 TH/s of virtual hashrate for 30 days. Ideal to discover how the simulation works.",
    descriptionAr: "محاكاة للمبتدئين: 10 TH/s من قوة التعدين الافتراضية لمدة 30 يومًا. مثالية لاكتشاف كيفية عمل المحاكاة.",
    descriptionFr: "Simulation d'initiation : 10 TH/s de puissance virtuelle pendant 30 jours. Idéale pour découvrir le fonctionnement de la simulation.",
  },
  {
    slug: "professional", name: "Professional", sortOrder: 2, isFeatured: true,
    hashrateTh: "50", durationDays: 60, priceUsdt: "250", dailyRewardPerTh: "0.06",
    descriptionEn: "50 TH/s of virtual hashrate for 60 days with a slightly higher simulated rate per TH.",
    descriptionAr: "‏50 TH/s من قوة التعدين الافتراضية لمدة 60 يومًا بمعدل محاكاة أعلى قليلًا لكل TH.",
    descriptionFr: "50 TH/s de puissance virtuelle pendant 60 jours avec un taux simulé par TH légèrement supérieur.",
  },
  {
    slug: "advanced", name: "Advanced", sortOrder: 3, isFeatured: false,
    hashrateTh: "100", durationDays: 90, priceUsdt: "700", dailyRewardPerTh: "0.065",
    descriptionEn: "100 TH/s of virtual hashrate for 90 days — the largest simulated contract.",
    descriptionAr: "‏100 TH/s من قوة التعدين الافتراضية لمدة 90 يومًا — أكبر عقد محاكاة.",
    descriptionFr: "100 TH/s de puissance virtuelle pendant 90 jours — le plus grand contrat simulé.",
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
    await db.miningPlan.upsert({ where: { slug: p.slug }, create: p, update: {} });
  }

  for (const key of SETTING_KEYS) {
    const value = SETTING_DEFS[key].default as unknown as object;
    await db.platformSetting.upsert({ where: { key }, create: { key, value }, update: {} });
  }

  if ((await db.faq.count()) === 0) {
    await db.faq.createMany({ data: FAQS.map((f, i) => ({ ...f, sortOrder: i + 1 })) });
  }

  if ((await db.announcement.count()) === 0) {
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
