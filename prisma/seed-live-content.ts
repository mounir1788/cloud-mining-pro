/* Content seeded when PLATFORM_MODE=live (fresh database). Administrators edit it afterwards. */

const I = (n: string) => `⁦${n} TH/s⁩`;

export const LIVE_PLAN_DESCRIPTIONS: Record<string, { descriptionEn: string; descriptionAr: string; descriptionFr: string }> = {
  mini: { descriptionEn: "24,32 TH/s of our farm's hashrate for 47 days — the smallest contract.", descriptionAr: `${I("24.32")} من قوة تعدين مزرعتنا لمدة 47 يومًا — أصغر عقد.`, descriptionFr: "24,32 TH/s du hashrate de notre ferme pendant 47 jours — le plus petit contrat." },
  basic: { descriptionEn: "54,29 TH/s of our farm's hashrate for 50 days.", descriptionAr: `${I("54.29")} من قوة تعدين مزرعتنا لمدة 50 يومًا.`, descriptionFr: "54,29 TH/s du hashrate de notre ferme pendant 50 jours." },
  standard: { descriptionEn: "143,97 TH/s of our farm's hashrate for 43 days.", descriptionAr: `${I("143.97")} من قوة تعدين مزرعتنا لمدة 43 يومًا.`, descriptionFr: "143,97 TH/s du hashrate de notre ferme pendant 43 jours." },
  pro: { descriptionEn: "854,71 TH/s of our farm's hashrate for 39 days.", descriptionAr: `${I("854.71")} من قوة تعدين مزرعتنا لمدة 39 يومًا.`, descriptionFr: "854,71 TH/s du hashrate de notre ferme pendant 39 jours." },
  elite: { descriptionEn: "2261,91 TH/s of our farm's hashrate for 32 days — the largest contract.", descriptionAr: `${I("2261.91")} من قوة تعدين مزرعتنا لمدة 32 يومًا — أكبر عقد.`, descriptionFr: "2261,91 TH/s du hashrate de notre ferme pendant 32 jours — le plus grand contrat." },
  "welcome-bonus": { descriptionEn: "Free welcome gift: 1,37 TH/s of our farm's hashrate for 70 days, granted at registration while capacity lasts.", descriptionAr: `هدية ترحيبية مجانية: ${I("1.37")} من قوة تعدين مزرعتنا لمدة 70 يومًا، تُمنح عند التسجيل حسب القدرة المتاحة.`, descriptionFr: "Cadeau de bienvenue : 1,37 TH/s du hashrate de notre ferme pendant 70 jours, attribué à l'inscription dans la limite de la capacité." },
};

export const LIVE_FAQS = [
  {
    questionEn: "Where does my payout come from?",
    answerEn: "From our Bitcoin mining farm connected to Antpool. Your contract pays a fixed amount in USDT per TH/s per day, shown before you buy. After each UTC day, once the farm's result for that day is recorded, every active contract receives its fixed payout. The mined bitcoin stays with the farm.",
    questionAr: "من أين تأتي دفعتي؟",
    answerAr: "من مزرعة تعدين البيتكوين الخاصة بنا المتصلة بـ Antpool. يدفع عقدك مبلغًا ثابتًا بـ USDT لكل TH/s يوميًا يظهر قبل الشراء. بعد كل يوم (UTC) وتسجيل نتيجة المزرعة لذلك اليوم، يستلم كل عقد نشط دفعته الثابتة. يبقى البيتكوين المستخرج للمزرعة.",
    questionFr: "D'où vient mon versement ?",
    answerFr: "De notre ferme de minage Bitcoin connectée à Antpool. Votre contrat verse un montant fixe en USDT par TH/s et par jour, affiché avant l'achat. Après chaque jour UTC, une fois le résultat de la ferme enregistré, chaque contrat actif reçoit son versement fixe. Les bitcoins minés restent à la ferme.",
  },
  {
    questionEn: "Is the payout fixed? What are the risks?",
    answerEn: "Yes, the daily payout of your contract is fixed in USDT and does not follow Bitcoin's price. It is a commitment of the operator funded by the farm's output — not a bank deposit and not insured. If the farm stopped for a long time or the operator could not honour its commitments, payouts could be delayed or lost. To protect existing contracts, new contracts are sold only while the farm's actual recent earnings cover their payouts.",
    questionAr: "هل الدفعة ثابتة؟ وما المخاطر؟",
    answerAr: "نعم، الدفعة اليومية لعقدك ثابتة بـ USDT ولا تتبع سعر البيتكوين. هي التزام من المشغّل يموّله إنتاج المزرعة — ليست وديعة بنكية وغير مؤمَّن عليها. إذا توقفت المزرعة طويلًا أو عجز المشغّل عن الوفاء بالتزاماته فقد تتأخر الدفعات أو تضيع. لحماية العقود القائمة، لا تُباع عقود جديدة إلا ما دامت أرباح المزرعة الفعلية الأخيرة تغطي دفعاتها.",
    questionFr: "Le versement est-il fixe ? Quels sont les risques ?",
    answerFr: "Oui, le versement quotidien de votre contrat est fixe en USDT et ne suit pas le cours du Bitcoin. C'est un engagement de l'exploitant financé par la production de la ferme — ni un dépôt bancaire ni un produit assuré. Si la ferme s'arrêtait longtemps ou si l'exploitant ne pouvait honorer ses engagements, les versements pourraient être retardés ou perdus. Pour protéger les contrats existants, de nouveaux contrats ne sont vendus que tant que les gains réels récents de la ferme couvrent leurs versements.",
  },
  {
    questionEn: "How do I deposit?",
    answerEn: "Choose an amount on the Deposit page; you are sent to the payment page of our licensed gateway (NOWPayments). Your balance is credited automatically once the gateway confirms the payment. We never ask for card data, private keys or seed phrases.",
    questionAr: "كيف أودع؟",
    answerAr: "اختر المبلغ في صفحة الإيداع؛ ستنتقل إلى صفحة الدفع لدى بوابتنا المرخّصة (NOWPayments). يُضاف رصيدك تلقائيًا بعد أن تؤكد البوابة الدفع. لا نطلب أبدًا بيانات البطاقة أو المفاتيح الخاصة أو عبارات الاسترداد.",
    questionFr: "Comment déposer ?",
    answerFr: "Choisissez un montant sur la page Dépôt ; vous êtes redirigé vers la page de paiement de notre passerelle agréée (NOWPayments). Votre solde est crédité automatiquement dès que la passerelle confirme le paiement. Nous ne demandons jamais de données de carte, de clés privées ni de phrases de récupération.",
  },
  {
    questionEn: "How do withdrawals work?",
    answerEn: "Request a withdrawal to your own USDT address (TRC20, BEP20 or ERC20). The amount is held while our team reviews and sends the transfer; the transaction reference then appears in your history. Check the address and network carefully — transfers cannot be reversed.",
    questionAr: "كيف يتم السحب؟",
    answerAr: "اطلب السحب إلى عنوان USDT الخاص بك (TRC20 أو BEP20 أو ERC20). يُحجز المبلغ أثناء مراجعة فريقنا وإرسال التحويل، ثم يظهر مرجع المعاملة في سجلّك. تحقّق جيدًا من العنوان والشبكة — التحويلات لا يمكن عكسها.",
    questionFr: "Comment fonctionnent les retraits ?",
    answerFr: "Demandez un retrait vers votre propre adresse USDT (TRC20, BEP20 ou ERC20). Le montant est bloqué pendant que notre équipe examine et envoie le transfert ; la référence de la transaction apparaît ensuite dans votre historique. Vérifiez soigneusement l'adresse et le réseau — les transferts sont irréversibles.",
  },
  {
    questionEn: "Can a contract be sold out?",
    answerEn: "Yes. We never sell more hashrate than our farm really has. When the remaining capacity is lower than a contract's hashrate — or the farm's recent earnings do not cover its payout — that contract is shown as unavailable.",
    questionAr: "هل يمكن أن تنفد العقود؟",
    answerAr: "نعم. لا نبيع أبدًا قوة تعدين أكبر مما تملكه مزرعتنا فعلًا. عندما تكون القدرة المتبقية أقل من قوة عقد ما — أو لا تغطي أرباح المزرعة الأخيرة دفعته — يظهر ذلك العقد على أنه غير متاح.",
    questionFr: "Un contrat peut-il être épuisé ?",
    answerFr: "Oui. Nous ne vendons jamais plus de hashrate que notre ferme n'en possède réellement. Lorsque la capacité restante est inférieure au hashrate d'un contrat — ou que les gains récents de la ferme ne couvrent pas son versement — celui-ci est affiché comme indisponible.",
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
