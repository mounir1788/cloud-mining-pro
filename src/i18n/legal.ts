import type { Locale } from "./config";

type Section = { h: string; p?: string[]; list?: string[] };
type LegalDoc = { title: string; updated: string; intro: string; sections: Section[] };

const UPDATED = "2026-12-05";

export const TERMS: Record<Locale, LegalDoc> = {
  en: {
    title: "Terms and Conditions",
    updated: `Last updated: ${UPDATED}`,
    intro: "These Terms govern your use of Cloud Mining Pro (the “Platform”). By creating an account you confirm that you have read and accepted them.",
    sections: [
      { h: "1. Nature of the Platform", p: ["Cloud Mining Pro is a SIMULATION and DEMONSTRATION platform. It does not perform any cryptocurrency mining, does not operate mining hardware, does not connect to any blockchain and does not generate any real investment return."] },
      { h: "2. No real funds", list: [
        "All balances, deposits, withdrawals, mining rewards and transactions displayed are simulated and have no monetary value.",
        "The Platform never accepts real payments and never sends real funds or cryptocurrency.",
        "Demo balances cannot be exchanged, sold, transferred or redeemed for anything of value.",
        "Never send money, private keys or recovery phrases to anyone claiming to represent the Platform.",
      ] },
      { h: "3. Accounts", list: [
        "You must provide accurate information and keep your password confidential.",
        "You are responsible for activity under your account. We recommend enabling two-factor authentication.",
        "One person may not abuse the simulation (automated scripts, attacks, attempts to bypass limits).",
      ] },
      { h: "4. Simulation parameters", p: ["Administrators may change plans, rates, multipliers and limits at any time, pause or resume the simulation, review demo deposits and withdrawals, and reset or adjust demo balances. Simulated figures are illustrative and are not a forecast of real mining profitability."] },
      { h: "5. No financial advice", p: ["Nothing on the Platform is investment, financial, tax or legal advice. Real cloud-mining and cryptocurrency activities involve significant risk, including the total loss of capital."] },
      { h: "6. Acceptable use", list: [
        "Do not use the Platform to deceive third parties, for example by presenting demo balances as real assets.",
        "Do not attempt to access other users' data or administrative functions.",
        "Do not interfere with the security or availability of the service.",
      ] },
      { h: "7. Suspension", p: ["We may suspend or close accounts that breach these Terms, endanger the service or are used to mislead others."] },
      { h: "8. Liability", p: ["The Platform is provided “as is” for demonstration purposes. To the extent permitted by law we are not liable for any loss arising from its use, including decisions taken on the basis of simulated data."] },
      { h: "9. Changes", p: ["We may update these Terms. Material changes will be announced on the Platform. Continued use means acceptance of the updated Terms."] },
      { h: "10. Contact", p: ["Questions about these Terms can be sent through the Contact page."] },
    ],
  },
  ar: {
    title: "الشروط والأحكام",
    updated: `آخر تحديث: ${UPDATED}`,
    intro: "تنظّم هذه الشروط استخدامك لمنصة Cloud Mining Pro (”المنصة“). بإنشائك حسابًا فإنك تؤكد أنك قرأتها ووافقت عليها.",
    sections: [
      { h: "1. طبيعة المنصة", p: ["Cloud Mining Pro منصة محاكاة وعرض توضيحي. لا تقوم بأي تعدين للعملات المشفرة، ولا تشغّل أجهزة تعدين، ولا تتصل بأي بلوكشين، ولا تحقق أي عائد استثماري حقيقي."] },
      { h: "2. لا توجد أموال حقيقية", list: [
        "جميع الأرصدة والإيداعات والسحوبات ومكافآت التعدين والمعاملات المعروضة محاكاة وليست لها أي قيمة مالية.",
        "لا تقبل المنصة أي مدفوعات حقيقية ولا ترسل أبدًا أموالًا أو عملات مشفرة حقيقية.",
        "لا يمكن استبدال الأرصدة التجريبية أو بيعها أو تحويلها أو صرفها مقابل أي شيء ذي قيمة.",
        "لا ترسل أبدًا أموالًا أو مفاتيح خاصة أو عبارات استرداد لأي شخص يدّعي أنه يمثل المنصة.",
      ] },
      { h: "3. الحسابات", list: [
        "يجب عليك تقديم معلومات صحيحة والحفاظ على سرية كلمة المرور.",
        "أنت مسؤول عن النشاط الذي يتم عبر حسابك. نوصي بتفعيل المصادقة الثنائية.",
        "لا يجوز إساءة استخدام المحاكاة (برامج آلية، هجمات، محاولات تجاوز الحدود).",
      ] },
      { h: "4. معايير المحاكاة", p: ["يجوز للمسؤولين في أي وقت تغيير الخطط والمعدلات والمعاملات والحدود، وإيقاف المحاكاة أو استئنافها، ومراجعة الإيداعات والسحوبات التجريبية، وإعادة تعيين الأرصدة التجريبية أو تعديلها. الأرقام المحاكاة توضيحية وليست توقعًا لربحية تعدين حقيقية."] },
      { h: "5. ليست نصيحة مالية", p: ["لا شيء في المنصة يُعد نصيحة استثمارية أو مالية أو ضريبية أو قانونية. تنطوي أنشطة التعدين السحابي والعملات المشفرة الحقيقية على مخاطر كبيرة، بما في ذلك خسارة رأس المال بالكامل."] },
      { h: "6. الاستخدام المقبول", list: [
        "لا تستخدم المنصة لخداع الآخرين، كأن تعرض الأرصدة التجريبية على أنها أصول حقيقية.",
        "لا تحاول الوصول إلى بيانات المستخدمين الآخرين أو إلى وظائف الإدارة.",
        "لا تتدخل في أمان الخدمة أو توفرها.",
      ] },
      { h: "7. الإيقاف", p: ["يجوز لنا إيقاف أو إغلاق الحسابات التي تخالف هذه الشروط أو تعرّض الخدمة للخطر أو تُستخدم لتضليل الآخرين."] },
      { h: "8. المسؤولية", p: ["تُقدَّم المنصة ”كما هي“ لأغراض العرض التوضيحي. في الحدود التي يسمح بها القانون، لسنا مسؤولين عن أي خسارة ناتجة عن استخدامها، بما في ذلك القرارات المتخذة بناءً على بيانات محاكاة."] },
      { h: "9. التعديلات", p: ["قد نحدّث هذه الشروط. سيتم الإعلان عن التغييرات الجوهرية على المنصة. يعني استمرارك في الاستخدام قبولك للشروط المحدّثة."] },
      { h: "10. التواصل", p: ["يمكن إرسال الأسئلة المتعلقة بهذه الشروط عبر صفحة اتصل بنا."] },
    ],
  },
  fr: {
    title: "Conditions générales",
    updated: `Dernière mise à jour : ${UPDATED}`,
    intro: "Les présentes conditions régissent votre utilisation de Cloud Mining Pro (la « Plateforme »). En créant un compte, vous confirmez les avoir lues et acceptées.",
    sections: [
      { h: "1. Nature de la Plateforme", p: ["Cloud Mining Pro est une plateforme de SIMULATION et de DÉMONSTRATION. Elle n'effectue aucun minage de cryptomonnaie, n'exploite aucun matériel de minage, ne se connecte à aucune blockchain et ne génère aucun rendement d'investissement réel."] },
      { h: "2. Aucun fonds réel", list: [
        "Tous les soldes, dépôts, retraits, récompenses de minage et transactions affichés sont simulés et n'ont aucune valeur monétaire.",
        "La Plateforme n'accepte jamais de paiement réel et n'envoie jamais de fonds ou de cryptomonnaie réels.",
        "Les soldes de démonstration ne peuvent être échangés, vendus, transférés ni convertis en quoi que ce soit de valeur.",
        "N'envoyez jamais d'argent, de clés privées ou de phrases de récupération à quiconque prétend représenter la Plateforme.",
      ] },
      { h: "3. Comptes", list: [
        "Vous devez fournir des informations exactes et garder votre mot de passe confidentiel.",
        "Vous êtes responsable de l'activité de votre compte. Nous recommandons d'activer la double authentification.",
        "Il est interdit d'abuser de la simulation (scripts automatisés, attaques, contournement des limites).",
      ] },
      { h: "4. Paramètres de simulation", p: ["Les administrateurs peuvent à tout moment modifier plans, taux, multiplicateurs et limites, mettre en pause ou reprendre la simulation, valider les dépôts et retraits de démonstration et réinitialiser ou ajuster les soldes de démonstration. Les chiffres simulés sont illustratifs et ne constituent pas une prévision de rentabilité réelle."] },
      { h: "5. Aucun conseil financier", p: ["Rien sur la Plateforme ne constitue un conseil en investissement, financier, fiscal ou juridique. Les activités réelles de minage cloud et de cryptomonnaies comportent des risques importants, y compris la perte totale du capital."] },
      { h: "6. Usage acceptable", list: [
        "N'utilisez pas la Plateforme pour tromper des tiers, par exemple en présentant des soldes de démonstration comme des actifs réels.",
        "Ne tentez pas d'accéder aux données d'autres utilisateurs ou aux fonctions d'administration.",
        "N'interférez pas avec la sécurité ou la disponibilité du service.",
      ] },
      { h: "7. Suspension", p: ["Nous pouvons suspendre ou fermer les comptes qui enfreignent ces conditions, mettent le service en danger ou servent à tromper autrui."] },
      { h: "8. Responsabilité", p: ["La Plateforme est fournie « en l'état » à des fins de démonstration. Dans les limites permises par la loi, nous ne sommes pas responsables des pertes découlant de son utilisation, y compris des décisions prises sur la base de données simulées."] },
      { h: "9. Modifications", p: ["Nous pouvons mettre à jour ces conditions. Les changements importants seront annoncés sur la Plateforme. La poursuite de l'utilisation vaut acceptation."] },
      { h: "10. Contact", p: ["Les questions relatives à ces conditions peuvent être envoyées via la page Contact."] },
    ],
  },
};

export const PRIVACY: Record<Locale, LegalDoc> = {
  en: {
    title: "Privacy Policy",
    updated: `Last updated: ${UPDATED}`,
    intro: "This policy explains which personal data Cloud Mining Pro processes, why, and what rights you have.",
    sections: [
      { h: "1. Data we collect", list: [
        "Account data: e-mail address, full name, optional country and phone number, preferred language.",
        "Security data: password hash (Argon2id — we never store your password), two-factor settings (encrypted), session records (IP address, browser user-agent, timestamps), failed login counters.",
        "Simulation data: demo wallet, demo ledger entries, simulated plans and rewards, support tickets and notifications.",
        "Contact form messages and the IP address used to send them.",
      ] },
      { h: "2. What we do NOT collect", p: ["We do not collect payment card numbers, bank account details, cryptocurrency wallet addresses, private keys or recovery phrases. The simulation never needs them."] },
      { h: "3. Why we use your data", list: [
        "To provide the simulation and your account (contract performance).",
        "To secure the service: authentication, fraud and abuse prevention, rate limiting, audit logs (legitimate interest).",
        "To send service e-mails such as verification and password reset links.",
        "To answer your support requests.",
      ] },
      { h: "4. Retention", p: ["Account and simulation data are kept while your account exists. Security and audit logs are kept for the period required to protect the service. You may request deletion of your account at any time."] },
      { h: "5. Sharing", p: ["We do not sell your data. Data may be processed by our hosting and e-mail providers strictly to operate the service, or disclosed when required by law."] },
      { h: "6. Cookies", p: ["We use only strictly necessary cookies: a secure, HttpOnly session cookie and a language preference cookie. No advertising or tracking cookies are used."] },
      { h: "7. Security", p: ["Passwords are hashed with Argon2id, two-factor secrets are encrypted with AES-256-GCM, traffic is protected by HTTPS in production, and access to administrative functions is restricted and fully audited."] },
      { h: "8. Your rights", p: ["Depending on your jurisdiction you may have the right to access, correct, delete or export your data and to object to certain processing. Contact us through the Contact page to exercise these rights."] },
    ],
  },
  ar: {
    title: "سياسة الخصوصية",
    updated: `آخر تحديث: ${UPDATED}`,
    intro: "توضح هذه السياسة البيانات الشخصية التي تعالجها Cloud Mining Pro، وسبب معالجتها، والحقوق التي تتمتع بها.",
    sections: [
      { h: "1. البيانات التي نجمعها", list: [
        "بيانات الحساب: البريد الإلكتروني، الاسم الكامل، الدولة ورقم الهاتف (اختياريان)، اللغة المفضلة.",
        "بيانات الأمان: تجزئة كلمة المرور (Argon2id — لا نخزن كلمة مرورك أبدًا)، إعدادات المصادقة الثنائية (مشفّرة)، سجلات الجلسات (عنوان IP، متصفحك، الأوقات)، عدادات محاولات الدخول الفاشلة.",
        "بيانات المحاكاة: المحفظة التجريبية، قيود دفتر الحسابات التجريبي، الخطط والمكافآت المحاكاة، تذاكر الدعم والإشعارات.",
        "رسائل نموذج التواصل وعنوان IP المستخدم لإرسالها.",
      ] },
      { h: "2. ما لا نجمعه", p: ["لا نجمع أرقام بطاقات الدفع أو تفاصيل الحسابات البنكية أو عناوين محافظ العملات المشفرة أو المفاتيح الخاصة أو عبارات الاسترداد. المحاكاة لا تحتاج إليها أبدًا."] },
      { h: "3. لماذا نستخدم بياناتك", list: [
        "لتقديم المحاكاة وحسابك (تنفيذ العقد).",
        "لتأمين الخدمة: المصادقة، ومنع الاحتيال وإساءة الاستخدام، وتحديد معدل الطلبات، وسجلات التدقيق (مصلحة مشروعة).",
        "لإرسال رسائل الخدمة مثل روابط تأكيد البريد وإعادة تعيين كلمة المرور.",
        "للرد على طلبات الدعم الخاصة بك.",
      ] },
      { h: "4. مدة الاحتفاظ", p: ["تُحفظ بيانات الحساب والمحاكاة طالما كان حسابك موجودًا. تُحفظ سجلات الأمان والتدقيق للمدة اللازمة لحماية الخدمة. يمكنك طلب حذف حسابك في أي وقت."] },
      { h: "5. المشاركة", p: ["لا نبيع بياناتك. قد يعالجها مزودو الاستضافة والبريد الإلكتروني لدينا فقط لتشغيل الخدمة، أو قد يُفصح عنها عندما يقتضي القانون ذلك."] },
      { h: "6. ملفات تعريف الارتباط", p: ["نستخدم فقط ملفات تعريف الارتباط الضرورية: ملف جلسة آمن (HttpOnly) وملف لتفضيل اللغة. لا نستخدم ملفات إعلانية أو تتبعية."] },
      { h: "7. الأمان", p: ["تُجزّأ كلمات المرور باستخدام Argon2id، وتُشفّر أسرار المصادقة الثنائية بـ AES-256-GCM، وتُحمى الاتصالات بـ HTTPS في بيئة الإنتاج، ويُقيَّد الوصول إلى وظائف الإدارة ويخضع للتدقيق الكامل."] },
      { h: "8. حقوقك", p: ["بحسب بلدك، قد يحق لك الوصول إلى بياناتك وتصحيحها وحذفها وتصديرها والاعتراض على بعض أنواع المعالجة. تواصل معنا عبر صفحة اتصل بنا لممارسة هذه الحقوق."] },
    ],
  },
  fr: {
    title: "Politique de confidentialité",
    updated: `Dernière mise à jour : ${UPDATED}`,
    intro: "Cette politique explique quelles données personnelles Cloud Mining Pro traite, pourquoi, et quels sont vos droits.",
    sections: [
      { h: "1. Données collectées", list: [
        "Données de compte : adresse e-mail, nom complet, pays et téléphone facultatifs, langue préférée.",
        "Données de sécurité : empreinte du mot de passe (Argon2id — nous ne stockons jamais votre mot de passe), paramètres de double authentification (chiffrés), sessions (adresse IP, navigateur, horodatages), compteurs d'échecs de connexion.",
        "Données de simulation : portefeuille de démonstration, écritures du registre démo, plans et récompenses simulés, tickets de support et notifications.",
        "Messages du formulaire de contact et adresse IP utilisée pour les envoyer.",
      ] },
      { h: "2. Ce que nous ne collectons PAS", p: ["Nous ne collectons aucun numéro de carte, coordonnées bancaires, adresse de portefeuille crypto, clé privée ni phrase de récupération. La simulation n'en a jamais besoin."] },
      { h: "3. Finalités", list: [
        "Fournir la simulation et votre compte (exécution du contrat).",
        "Sécuriser le service : authentification, prévention de la fraude et des abus, limitation de débit, journaux d'audit (intérêt légitime).",
        "Envoyer des e-mails de service tels que les liens de vérification et de réinitialisation.",
        "Répondre à vos demandes de support.",
      ] },
      { h: "4. Conservation", p: ["Les données de compte et de simulation sont conservées tant que votre compte existe. Les journaux de sécurité et d'audit sont conservés pendant la durée nécessaire à la protection du service. Vous pouvez demander la suppression de votre compte à tout moment."] },
      { h: "5. Partage", p: ["Nous ne vendons pas vos données. Elles peuvent être traitées par nos hébergeurs et prestataires e-mail uniquement pour faire fonctionner le service, ou divulguées lorsque la loi l'exige."] },
      { h: "6. Cookies", p: ["Nous utilisons uniquement des cookies strictement nécessaires : un cookie de session sécurisé (HttpOnly) et un cookie de préférence de langue. Aucun cookie publicitaire ou de suivi."] },
      { h: "7. Sécurité", p: ["Les mots de passe sont hachés avec Argon2id, les secrets de double authentification chiffrés en AES-256-GCM, les échanges protégés par HTTPS en production, et l'accès aux fonctions d'administration est restreint et intégralement audité."] },
      { h: "8. Vos droits", p: ["Selon votre juridiction, vous pouvez disposer de droits d'accès, de rectification, d'effacement, de portabilité et d'opposition. Contactez-nous via la page Contact pour les exercer."] },
    ],
  },
};
