import type { Locale } from "./config";
import type { TERMS } from "./legal";

/**
 * LIVE MODE legal texts — a starting TEMPLATE written for this implementation. They must be
 * reviewed and completed by a lawyer in the operator's jurisdiction (company identity, governing
 * law, licensing, KYC/AML, refunds, consumer rights) before accepting customer funds.
 */
type LegalDoc = (typeof TERMS)["en"];
const UPDATED = "2026-12-05";

export const TERMS_LIVE: Record<Locale, LegalDoc> = {
  en: {
    title: "Terms and Conditions",
    updated: `Last updated: ${UPDATED}`,
    intro: "These Terms govern your use of Cloud Mining Pro (the “Platform”) and the purchase of hashrate contracts. By creating an account you confirm that you have read and accepted them.",
    sections: [
      { h: "1. The service", p: ["The operator runs Bitcoin mining equipment connected to a public mining pool. A hashrate contract reserves a fixed hashrate of that farm for a fixed number of days, for a price paid once. The mined bitcoin remains the property of the operator; in exchange, the contract pays you a fixed amount in USDT for each day, as described below."] },
      { h: "2. Fixed daily payout", list: [
        "Each contract states, before purchase, its price, its duration, its fixed payout per TH/s per day and the resulting total payout. These figures do not change during the contract.",
        "The payout for a UTC day is credited to your balance once the farm's result for that day has been recorded. A delayed recording delays the payout; no day is skipped.",
        "Payouts are a contractual commitment of the operator, funded by the output of its farm. They are not a bank deposit, are not insured and are not guaranteed by any third party. If the operator cannot honour its commitments (for example after a prolonged shutdown of the farm or insolvency), payouts may be delayed or lost.",
        "To protect existing contracts, new contracts are sold only while the farm's actual earnings per TH/s over its last recorded days cover the fixed payout of the contract.",
      ] },
      { h: "3. Capacity", p: ["The Platform never sells more hashrate than the capacity declared for the farm. A contract may be unavailable (sold out) at any time."] },
      { h: "4. Payments", list: [
        "Deposits are processed by a third-party licensed payment gateway. Your balance is credited only after the gateway confirms the payment.",
        "Withdrawals are sent to the address you provide, after review. You are solely responsible for the address and network you enter; transfers cannot be reversed. Network fees may apply.",
        "We may request identity verification and refuse or delay operations where required by law (anti-money-laundering rules).",
      ] },
      { h: "5. Eligibility", list: [
        "You must be of legal age and allowed by the laws of your country to purchase hashrate contracts.",
        "You must provide accurate information and keep your credentials confidential. We recommend enabling two-factor authentication.",
      ] },
      { h: "6. No financial advice", p: ["Nothing on the Platform is investment, financial, tax or legal advice. Only commit funds you can afford to lose. You are responsible for any taxes on your payouts."] },
      { h: "7. Acceptable use", list: [
        "Do not attempt to access other users' data or administrative functions or to interfere with the service.",
        "Do not use the Platform for unlawful purposes, including money laundering.",
      ] },
      { h: "8. Suspension", p: ["We may suspend accounts that breach these Terms or applicable law. Balances of suspended accounts are handled according to applicable law."] },
      { h: "9. Liability", p: ["To the extent permitted by law, we are not liable for losses caused by third-party gateways, or errors in addresses you provide."] },
      { h: "10. Changes and contact", p: ["We may update these Terms; material changes are announced on the Platform and do not change contracts already purchased. Questions can be sent through the Contact page."] },
    ],
  },
  ar: {
    title: "الشروط والأحكام",
    updated: `آخر تحديث: ${UPDATED}`,
    intro: "تحكم هذه الشروط استخدامك لمنصة Cloud Mining Pro (”المنصة“) وشراء عقود قوة التعدين. بإنشاء حساب تؤكد أنك قرأتها ووافقت عليها.",
    sections: [
      { h: "1. الخدمة", p: ["يشغّل المشغّل أجهزة تعدين بيتكوين متصلة بمجمّع تعدين عام. يحجز عقد قوة التعدين قوة ثابتة من هذه المزرعة لعدد ثابت من الأيام مقابل سعر يُدفع مرة واحدة. يبقى البيتكوين المستخرج ملكًا للمشغّل، وفي المقابل يدفع لك العقد مبلغًا ثابتًا بـ USDT عن كل يوم كما هو موضح أدناه."] },
      { h: "2. الدفعة اليومية الثابتة", list: [
        "يبيّن كل عقد قبل الشراء سعره ومدته ودفعته الثابتة لكل TH/s يوميًا وإجمالي الدفعات الناتج. لا تتغير هذه الأرقام خلال مدة العقد.",
        "تُضاف دفعة كل يوم (UTC) إلى رصيدك بعد تسجيل نتيجة المزرعة لذلك اليوم. تأخر التسجيل يؤخر الدفعة، ولا يُتجاوز أي يوم.",
        "الدفعات التزام تعاقدي من المشغّل يموّله إنتاج مزرعته. ليست وديعة بنكية وغير مؤمَّن عليها ولا يضمنها أي طرف ثالث. إذا عجز المشغّل عن الوفاء بالتزاماته (مثلًا بعد توقف طويل للمزرعة أو إفلاس) فقد تتأخر الدفعات أو تضيع.",
        "لحماية العقود القائمة، لا تُباع عقود جديدة إلا ما دامت أرباح المزرعة الفعلية لكل TH/s في آخر الأيام المسجّلة تغطي الدفعة الثابتة للعقد.",
      ] },
      { h: "3. القدرة", p: ["لا تبيع المنصة أبدًا قوة تعدين أكبر من القدرة المعلنة للمزرعة. قد يكون العقد غير متاح (نفدت الكمية) في أي وقت."] },
      { h: "4. المدفوعات", list: [
        "تُعالَج الإيداعات عبر بوابة دفع مرخّصة تابعة لطرف ثالث. لا يُضاف رصيدك إلا بعد تأكيد البوابة للدفع.",
        "تُرسل السحوبات إلى العنوان الذي تقدّمه بعد المراجعة. أنت وحدك مسؤول عن العنوان والشبكة اللذين تدخلهما؛ التحويلات لا يمكن عكسها، وقد تُطبق رسوم الشبكة.",
        "قد نطلب التحقق من الهوية ونرفض أو نؤخر العمليات حين يقتضي القانون ذلك (قواعد مكافحة غسل الأموال).",
      ] },
      { h: "5. الأهلية", list: [
        "يجب أن تكون بالغًا السن القانونية وأن تسمح قوانين بلدك بشراء عقود قوة التعدين.",
        "يجب تقديم معلومات صحيحة والحفاظ على سرية بيانات الدخول. ننصح بتفعيل المصادقة الثنائية.",
      ] },
      { h: "6. ليست نصيحة مالية", p: ["لا شيء في المنصة يُعد نصيحة استثمارية أو مالية أو ضريبية أو قانونية. لا تستخدم إلا أموالًا تتحمّل خسارتها. أنت مسؤول عن أي ضرائب على دفعاتك."] },
      { h: "7. الاستخدام المقبول", list: [
        "لا تحاول الوصول إلى بيانات المستخدمين الآخرين أو وظائف الإدارة أو التأثير على الخدمة.",
        "لا تستخدم المنصة لأغراض غير قانونية، بما في ذلك غسل الأموال.",
      ] },
      { h: "8. الإيقاف", p: ["قد نوقف الحسابات المخالفة لهذه الشروط أو للقانون. تُعالَج أرصدة الحسابات الموقوفة وفق القانون المعمول به."] },
      { h: "9. المسؤولية", p: ["في حدود ما يسمح به القانون، لسنا مسؤولين عن الخسائر الناتجة عن بوابات الأطراف الثالثة أو أخطاء العناوين التي تقدّمها."] },
      { h: "10. التعديلات والتواصل", p: ["قد نحدّث هذه الشروط؛ يُعلن عن التغييرات الجوهرية على المنصة ولا تغيّر العقود المشتراة مسبقًا. يمكن إرسال الأسئلة عبر صفحة التواصل."] },
    ],
  },
  fr: {
    title: "Conditions générales",
    updated: `Dernière mise à jour : ${UPDATED}`,
    intro: "Les présentes Conditions régissent l'utilisation de Cloud Mining Pro (la « Plateforme ») et l'achat de contrats de hashrate. En créant un compte, vous confirmez les avoir lues et acceptées.",
    sections: [
      { h: "1. Le service", p: ["L'exploitant fait fonctionner du matériel de minage Bitcoin connecté à un pool public. Un contrat de hashrate réserve un hashrate fixe de cette ferme pour un nombre de jours fixe, contre un prix payé une seule fois. Les bitcoins minés restent la propriété de l'exploitant ; en contrepartie, le contrat vous verse un montant fixe en USDT pour chaque jour, comme décrit ci-dessous."] },
      { h: "2. Versement quotidien fixe", list: [
        "Chaque contrat indique, avant l'achat, son prix, sa durée, son versement fixe par TH/s et par jour et le versement total qui en résulte. Ces chiffres ne changent pas pendant le contrat.",
        "Le versement d'un jour UTC est crédité sur votre solde une fois le résultat de la ferme enregistré pour ce jour. Un enregistrement retardé retarde le versement ; aucun jour n'est sauté.",
        "Les versements sont un engagement contractuel de l'exploitant, financé par la production de sa ferme. Ce n'est pas un dépôt bancaire, ils ne sont pas assurés et ne sont garantis par aucun tiers. Si l'exploitant ne peut honorer ses engagements (par exemple après un arrêt prolongé de la ferme ou une insolvabilité), les versements peuvent être retardés ou perdus.",
        "Pour protéger les contrats existants, de nouveaux contrats ne sont vendus que tant que les gains réels de la ferme par TH/s sur ses derniers jours enregistrés couvrent le versement fixe du contrat.",
      ] },
      { h: "3. Capacité", p: ["La Plateforme ne vend jamais plus de hashrate que la capacité déclarée de la ferme. Un contrat peut être indisponible (épuisé) à tout moment."] },
      { h: "4. Paiements", list: [
        "Les dépôts sont traités par une passerelle de paiement agréée tierce. Votre solde n'est crédité qu'après confirmation du paiement par la passerelle.",
        "Les retraits sont envoyés, après examen, à l'adresse que vous indiquez. Vous êtes seul responsable de l'adresse et du réseau saisis ; les transferts sont irréversibles et des frais de réseau peuvent s'appliquer.",
        "Nous pouvons demander une vérification d'identité et refuser ou différer des opérations lorsque la loi l'exige (lutte contre le blanchiment).",
      ] },
      { h: "5. Conditions d'accès", list: [
        "Vous devez être majeur et autorisé par la loi de votre pays à acheter des contrats de hashrate.",
        "Vous devez fournir des informations exactes et garder vos identifiants confidentiels. Nous recommandons d'activer l'authentification à deux facteurs.",
      ] },
      { h: "6. Absence de conseil financier", p: ["Rien sur la Plateforme ne constitue un conseil en investissement, financier, fiscal ou juridique. N'engagez que des fonds que vous pouvez vous permettre de perdre. Vous êtes responsable des impôts dus sur vos versements."] },
      { h: "7. Utilisation acceptable", list: [
        "N'essayez pas d'accéder aux données d'autres utilisateurs ou aux fonctions d'administration, ni de perturber le service.",
        "N'utilisez pas la Plateforme à des fins illégales, y compris le blanchiment d'argent.",
      ] },
      { h: "8. Suspension", p: ["Nous pouvons suspendre les comptes qui enfreignent ces Conditions ou la loi. Les soldes des comptes suspendus sont traités conformément à la loi applicable."] },
      { h: "9. Responsabilité", p: ["Dans les limites permises par la loi, nous ne sommes pas responsables des pertes dues aux passerelles tierces ou aux erreurs dans les adresses que vous fournissez."] },
      { h: "10. Modifications et contact", p: ["Nous pouvons mettre à jour ces Conditions ; les changements importants sont annoncés sur la Plateforme et ne modifient pas les contrats déjà achetés. Vos questions peuvent être envoyées via la page Contact."] },
    ],
  },
};

const PRIVACY_PAYMENTS = {
  en: { h: "Payments and withdrawals", list: [
    "Deposits are paid on the page of our payment gateway (NOWPayments), which processes the payment data under its own privacy policy. We receive the payment status, amounts and the gateway's payment identifiers.",
    "For withdrawals we store the network and address you enter and the transfer reference recorded by our team.",
    "We never ask for or store card numbers, private keys or recovery phrases.",
    "We use these data to provide the service and perform your contracts. Account, ledger and payment records are kept while your account exists and for as long as the law requires (for example accounting and anti-money-laundering obligations).",
  ] },
  ar: { h: "المدفوعات والسحوبات", list: [
    "تُدفع الإيداعات على صفحة بوابة الدفع (NOWPayments) التي تعالج بيانات الدفع وفق سياسة الخصوصية الخاصة بها. نستلم حالة الدفع والمبالغ ومعرّفات الدفع لدى البوابة.",
    "في السحوبات نخزّن الشبكة والعنوان اللذين تدخلهما ومرجع التحويل الذي يسجّله فريقنا.",
    "لا نطلب ولا نخزّن أبدًا أرقام البطاقات أو المفاتيح الخاصة أو عبارات الاسترداد.",
    "نستخدم هذه البيانات لتقديم الخدمة وتنفيذ عقودك. تُحفظ سجلات الحساب والدفتر والمدفوعات ما دام حسابك قائمًا وللمدة التي يفرضها القانون (مثل الالتزامات المحاسبية ومكافحة غسل الأموال).",
  ] },
  fr: { h: "Paiements et retraits", list: [
    "Les dépôts sont payés sur la page de notre passerelle (NOWPayments), qui traite les données de paiement selon sa propre politique de confidentialité. Nous recevons le statut du paiement, les montants et les identifiants de paiement de la passerelle.",
    "Pour les retraits, nous conservons le réseau et l'adresse saisis ainsi que la référence du transfert enregistrée par notre équipe.",
    "Nous ne demandons ni ne conservons jamais de numéros de carte, de clés privées ou de phrases de récupération.",
    "Nous utilisons ces données pour fournir le service et exécuter vos contrats. Les données de compte, de registre et de paiement sont conservées tant que votre compte existe et aussi longtemps que la loi l'exige (obligations comptables et de lutte contre le blanchiment).",
  ] },
} as const;

/** Live privacy policy = the base policy without the simulation-only statements, plus payments. */
export function livePrivacy(base: LegalDoc, locale: Locale): LegalDoc {
  const SIM = /simulat|محاكا|simul|demo|تجريبي|démo/i;
  const sections = base.sections
    .map((s) => ({ ...s, list: s.list?.filter((l) => !SIM.test(l)), p: s.p?.filter((p) => !SIM.test(p)) }))
    .filter((s) => (s.list?.length ?? 0) + (s.p?.length ?? 0) > 0);
  sections.splice(1, 0, { h: PRIVACY_PAYMENTS[locale].h, list: [...PRIVACY_PAYMENTS[locale].list], p: undefined });
  return { ...base, sections: sections.map((s, i) => ({ ...s, h: s.h.replace(/^\d+\.\s*/, `${i + 1}. `) })) };
}
