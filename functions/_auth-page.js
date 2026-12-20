// The account gate: sign-in, and the first three steps of a new account.
// Served by functions/_middleware.js for every signed-out visit to the app.
// December 2026 redesign: a form on one side, and on the other a live preview of
// the merchant's shop that builds itself from what they type (assets/gate/).
// Ids the tests and the client script rely on are kept: tab-login, tab-signup,
// form-login, form-signup, li-*, su-*, brand-mark, op-form, staff-toggle,
// till-pair, .pw-toggle, .go. No innerHTML of user input, no eval.
const SUPPORTED = new Set(['fr', 'en', 'ar']);
import { buyer, pricingRoutes } from '../content/site/buyer.mjs';
import { prices, phoneScript } from './_trial-data.js';

const ASSET = { css: '/assets/gate/gate.css?v=2', js: '/assets/gate/gate.js?v=2', icons: '/assets/gate/icons.js?v=1', trades: '/assets/trades.js?v=10' };

const BASE = {
    fr: {
      title: 'Kiwi · Votre compte', welcome: 'Bienvenue <em>chez Kiwi</em>.',
      sub: 'Votre espace commerçant, en un seul lien.', login: 'Se connecter', signup: 'Créer un compte',
      email: 'E-mail', password: 'Mot de passe', forgot: 'Mot de passe oublié ?', name: 'Nom', business: 'Établissement', phone: 'Numéro WhatsApp',
      language: 'Langue', emailPlaceholder: 'vous@exemple.ma',
      namePlaceholder: 'Prénom Nom', businessPlaceholder: 'Café Atlas', passwordHint: 'Au moins 10 caractères.', showPassword: 'Afficher le mot de passe', hidePassword: 'Masquer le mot de passe',
      create: 'Créer mon compte', staff: 'Accès équipe', till: 'Caisse · appairer cette tablette avec un code', revoked: 'Votre session a été fermée. Reconnectez-vous.',
      encrypted: 'Données chiffrées', private: 'Jamais revendues', flexible: 'Sans engagement',
      operatorBad: 'Code opérateur incorrect.', operatorCode: 'Code opérateur', enter: 'Entrer',
      strength: { label: 'Force', weak: 'faible', medium: 'moyen', strong: 'fort' },
      errors: { email: 'Adresse e-mail invalide.', name: 'Indiquez votre nom.', business: 'Indiquez le nom de votre commerce.', phone: 'Numéro invalide. Exemple : 06 12 34 56 78, ou +33… avec l’indicatif.', weak: 'Mot de passe : 10 caractères minimum.', short: 'Au moins 10 caractères.', common: 'Ce mot de passe est trop courant.', personal: 'Évitez votre e-mail ou le nom de votre commerce.', long: 'Mot de passe trop long.', exists: 'Cet e-mail a déjà un compte · connectez-vous.', 'bad-creds': 'E-mail ou mot de passe incorrect.', 'cross-site': 'Cette demande arrive depuis un autre site. Ouvrez kiwi-os.com directement.', 'bad-json': 'Requête invalide.', 'not-configured': 'Service momentanément indisponible.', 'business-taken': 'Ce nom de commerce est déjà utilisé. Choisissez-en un autre ou connectez-vous.', too_many_attempts: 'Trop de tentatives. Patientez quelques minutes puis réessayez.', 'signup-unavailable': 'Création de compte momentanément indisponible. Réessayez dans un instant.', 'rate-limit-unavailable': 'Service momentanément indisponible. Réessayez dans un instant.', 'auth-unavailable': 'Connexion momentanément indisponible. Réessayez dans un instant.', 'totp-required': 'Entrez le code à 6 chiffres de votre application, ou un code de secours.', 'bad-code': 'Code incorrect ou déjà utilisé.', codeLabel: 'Code de vérification', fallback: 'Une erreur est survenue. Réessayez.', network: 'Erreur réseau. Réessayez.' }
    },
    en: {
      title: 'Kiwi · Your account', welcome: 'Welcome <em>to Kiwi</em>.',
      sub: 'Your entire business, one secure sign-in.', login: 'Sign in', signup: 'Create an account',
      email: 'Email', password: 'Password', forgot: 'Forgot your password?', name: 'Name', business: 'Business', phone: 'WhatsApp number',
      language: 'Language', emailPlaceholder: 'you@example.com',
      namePlaceholder: 'First and last name', businessPlaceholder: 'Atlas Café', passwordHint: 'Use at least 10 characters.', showPassword: 'Show password', hidePassword: 'Hide password',
      create: 'Create my account', staff: 'Team access', till: 'Till · pair this tablet with a code', revoked: 'Your session has ended. Please sign in again.',
      encrypted: 'Encrypted data', private: 'Never sold', flexible: 'No commitment',
      operatorBad: 'Incorrect operator code.', operatorCode: 'Operator code', enter: 'Enter',
      strength: { label: 'Strength', weak: 'weak', medium: 'medium', strong: 'strong' },
      errors: { email: 'Enter a valid email address.', name: 'Enter your name.', business: 'Enter your business name.', phone: 'Invalid number. Example: 06 12 34 56 78, or +33… with the country code.', weak: 'Password must contain at least 10 characters.', short: 'At least 10 characters.', common: 'This password is too common.', personal: 'Avoid your email or business name.', long: 'Password is too long.', exists: 'This email already has an account · sign in instead.', 'bad-creds': 'Incorrect email or password.', 'cross-site': 'This request came from another site. Open kiwi-os.com directly.', 'bad-json': 'Invalid request.', 'not-configured': 'Service temporarily unavailable.', 'business-taken': 'This business name is already in use. Choose another one or sign in.', too_many_attempts: 'Too many attempts. Wait a few minutes, then try again.', 'signup-unavailable': 'Account creation is temporarily unavailable. Try again in a moment.', 'rate-limit-unavailable': 'Service temporarily unavailable. Try again in a moment.', 'auth-unavailable': 'Sign-in is temporarily unavailable. Try again in a moment.', 'totp-required': 'Enter the 6-digit code from your app, or a recovery code.', 'bad-code': 'Wrong code, or already used.', codeLabel: 'Verification code', fallback: 'Something went wrong. Please try again.', network: 'Network error. Please try again.' }
    },
    ar: {
      title: 'Kiwi · حسابك', welcome: 'مرحباً بك <em>في Kiwi</em>.',
      sub: 'كل ما تحتاجه لإدارة نشاطك، بحساب واحد.', login: 'تسجيل الدخول', signup: 'إنشاء حساب',
      email: 'البريد الإلكتروني', password: 'كلمة المرور', forgot: 'نسيت كلمة المرور؟', name: 'الاسم', business: 'اسم النشاط', phone: 'رقم الواتساب',
      language: 'اللغة', emailPlaceholder: 'name@example.com',
      namePlaceholder: 'الاسم الكامل', businessPlaceholder: 'مقهى أطلس', passwordHint: 'استعمل 10 أحرف على الأقل.', showPassword: 'إظهار كلمة المرور', hidePassword: 'إخفاء كلمة المرور',
      create: 'إنشاء حسابي', staff: 'دخول فريق العمل', till: 'الصندوق · ربط هذا الجهاز برمز', revoked: 'انتهت جلستك. يرجى تسجيل الدخول من جديد.',
      encrypted: 'بيانات مشفّرة', private: 'لا نبيع بياناتك', flexible: 'دون التزام',
      operatorBad: 'رمز المشغّل غير صحيح.', operatorCode: 'رمز المشغّل', enter: 'دخول',
      strength: { label: 'القوة', weak: 'ضعيفة', medium: 'متوسطة', strong: 'قوية' },
      errors: { email: 'أدخل بريداً إلكترونياً صحيحاً.', name: 'أدخل اسمك.', business: 'أدخل اسم نشاطك التجاري.', phone: 'رقم غير صحيح. مثال: 06 12 34 56 78، أو +33… مع رمز الدولة.', weak: 'يجب أن تتكون كلمة المرور من 10 أحرف على الأقل.', short: '10 أحرف على الأقل.', common: 'كلمة المرور هذه شائعة جداً.', personal: 'تجنب بريدك الإلكتروني أو اسم نشاطك.', long: 'كلمة المرور طويلة جداً.', exists: 'يوجد حساب بهذا البريد · سجّل الدخول.', 'bad-creds': 'البريد الإلكتروني أو كلمة المرور غير صحيحة.', 'cross-site': 'هذا الطلب جاء من موقع آخر. افتح kiwi-os.com مباشرة.', 'bad-json': 'الطلب غير صالح.', 'not-configured': 'الخدمة غير متاحة مؤقتاً.', 'business-taken': 'اسم النشاط هذا مستعمل من قبل. اختر اسماً آخر أو سجّل الدخول.', too_many_attempts: 'محاولات كثيرة. انتظر بضع دقائق ثم حاول مرة أخرى.', 'signup-unavailable': 'إنشاء الحساب غير متاح مؤقتاً. حاول بعد قليل.', 'rate-limit-unavailable': 'الخدمة غير متاحة مؤقتاً. حاول بعد قليل.', 'auth-unavailable': 'تسجيل الدخول غير متاح مؤقتاً. حاول بعد قليل.', 'totp-required': 'أدخل الرمز المكوّن من 6 أرقام من تطبيقك، أو رمزاً احتياطياً.', 'bad-code': 'الرمز غير صحيح أو سبق استعماله.', codeLabel: 'رمز التحقق', fallback: 'حدث خطأ. حاول مرة أخرى.', network: 'تعذر الاتصال بالشبكة. حاول مرة أخرى.' }
    }
};

/* What the new gate adds. One block per language, same keys. */
const MORE = {
  fr: {
    tagline: 'La caisse qui pense comme votre commerce.',
    taglineSub: 'Restaurant, boutique, salon ou hôtel : Kiwi change ses écrans, son équipe et ses rapports selon votre métier.',
    loginTitle: 'Bon retour.', loginSub: 'Votre journée vous attend.',
    stepOf: 'Étape {n} sur 3',
    s1Title: 'Parlons de votre commerce.', s1Sub: 'Kiwi s’adapte à votre métier : la caisse, les écrans et les rapports changent avec lui.',
    trade: 'Votre activité', moreTrades: 'Autre activité', lessTrades: 'Moins de choix', city: 'Ville', cityPlaceholder: 'Casablanca',
    s2Title: 'Et vous ?', s2Sub: 'Votre nom apparaît sur vos rapports. Votre numéro sert à vous aider à démarrer, jamais à de la publicité.',
    s3Title: 'Votre accès.', s3Sub: 'Un e-mail et un mot de passe pour ouvrir Kiwi sur n’importe quel appareil. Ensuite, deux minutes pour régler votre espace : équipe, réglages du métier, anciennes données.',
    next: 'Continuer', back: 'Retour',
    terms: 'En créant un compte, vous acceptez les <a href="/terms.html">conditions</a> et la <a href="/privacy.html">politique de confidentialité</a>.',
    tradeHint: 'Choisissez votre activité.', creating: 'Création de votre compte…', created: 'Compte créé. On prépare votre espace.',
    pv: { brand: 'Kiwi', zero: '0,00 MAD', yourBiz: 'Votre commerce', ready: 'Prêt à encaisser', manager: 'Gérant', opening: 'Ouverture', today: 'Aujourd’hui', till: 'Caisse', one: 'n° 1', welcome: 'Bon retour', waiting: 'Votre caisse vous attend', live: 'En direct', sales: 'Ventes du jour', team: 'Équipe', stock: 'Stock', city: 'Maroc', trade: 'Activité' },
    chips: { food: ['Plan de salle', 'Écran cuisine', 'Carte et recettes'], retail: ['Catalogue', 'Codes-barres', 'Stock en temps réel'], care: ['Rendez-vous', 'Prestations', 'Fidélité'], stay: ['Chambres', 'Réception', 'Ménage'], none: ['Ventes du jour', 'Équipe', 'Stock'] },
  },
  en: {
    tagline: 'The till that thinks like your business.',
    taglineSub: 'Restaurant, shop, salon or hotel: Kiwi changes its screens, team and reports to fit your trade.',
    loginTitle: 'Welcome back.', loginSub: 'Your day is waiting.',
    stepOf: 'Step {n} of 3',
    s1Title: 'Tell us about your business.', s1Sub: 'Kiwi adapts to your trade: the till, the screens and the reports change with it.',
    trade: 'Your trade', moreTrades: 'Another trade', lessTrades: 'Fewer choices', city: 'City', cityPlaceholder: 'Casablanca',
    s2Title: 'And you?', s2Sub: 'Your name shows on your reports. Your number is only used to help you get started, never for advertising.',
    s3Title: 'Your sign-in.', s3Sub: 'An email and a password, to open Kiwi on any device. Then two minutes to set up your space: team, trade settings, old data.',
    next: 'Continue', back: 'Back',
    terms: 'By creating an account you accept the <a href="/terms.html">terms</a> and the <a href="/privacy.html">privacy policy</a>.',
    tradeHint: 'Choose your trade.', creating: 'Creating your account…', created: 'Account created. Setting up your space.',
    pv: { brand: 'Kiwi', zero: 'MAD 0.00', yourBiz: 'Your business', ready: 'Ready to sell', manager: 'Manager', opening: 'Opening', today: 'Today', till: 'Till', one: 'no. 1', welcome: 'Welcome back', waiting: 'Your till is waiting', live: 'Live', sales: 'Today’s sales', team: 'Team', stock: 'Stock', city: 'Morocco', trade: 'Trade' },
    chips: { food: ['Floor plan', 'Kitchen screen', 'Menu and recipes'], retail: ['Catalogue', 'Barcodes', 'Live stock'], care: ['Bookings', 'Services', 'Loyalty'], stay: ['Rooms', 'Front desk', 'Housekeeping'], none: ['Today’s sales', 'Team', 'Stock'] },
  },
  ar: {
    tagline: 'كاشير يفهم تجارتك.',
    taglineSub: 'مطعم أو متجر أو صالون أو فندق: يغيّر Kiwi شاشاته وفريقه وتقاريره حسب نشاطك.',
    loginTitle: 'مرحباً بعودتك.', loginSub: 'يومك في انتظارك.',
    stepOf: 'الخطوة {n} من 3',
    s1Title: 'حدّثنا عن نشاطك.', s1Sub: 'يتكيّف Kiwi مع نشاطك: الصندوق والشاشات والتقارير تتغيّر معه.',
    trade: 'نشاطك', moreTrades: 'نشاط آخر', lessTrades: 'خيارات أقل', city: 'المدينة', cityPlaceholder: 'الدار البيضاء',
    s2Title: 'وأنت؟', s2Sub: 'يظهر اسمك في تقاريرك. نستعمل رقمك لمساعدتك على البدء فقط، وليس للإشهار أبداً.',
    s3Title: 'بيانات الدخول.', s3Sub: 'بريد إلكتروني وكلمة مرور لفتح Kiwi على أي جهاز. بعدها دقيقتان لضبط مساحتك: الفريق، إعدادات النشاط، بياناتك القديمة.',
    next: 'متابعة', back: 'رجوع',
    terms: 'بإنشاء حساب، فإنك توافق على <a href="/terms.html">الشروط</a> و<a href="/privacy.html">سياسة الخصوصية</a>.',
    tradeHint: 'اختر نشاطك.', creating: 'جارٍ إنشاء حسابك…', created: 'تم إنشاء الحساب. نجهّز مساحتك.',
    pv: { brand: 'Kiwi', zero: '0,00 د.م.', yourBiz: 'نشاطك', ready: 'جاهز للبيع', manager: 'المسيّر', opening: 'الافتتاح', today: 'اليوم', till: 'الصندوق', one: 'رقم 1', welcome: 'مرحباً بعودتك', waiting: 'صندوقك في انتظارك', live: 'مباشر', sales: 'مبيعات اليوم', team: 'الفريق', stock: 'المخزون', city: 'المغرب', trade: 'النشاط' },
    chips: { food: ['مخطط القاعة', 'شاشة المطبخ', 'القائمة والوصفات'], retail: ['الكتالوج', 'الباركود', 'مخزون مباشر'], care: ['المواعيد', 'الخدمات', 'الوفاء'], stay: ['الغرف', 'الاستقبال', 'التنظيف'], none: ['مبيعات اليوم', 'الفريق', 'المخزون'] },
  },
};

const CITIES = ['Casablanca', 'Rabat', 'Marrakech', 'Tanger', 'Fès', 'Agadir', 'Meknès', 'Oujda', 'Kénitra', 'Tétouan', 'Salé', 'Témara', 'El Jadida', 'Mohammedia', 'Nador', 'Essaouira', 'Ifrane', 'Laâyoune', 'Dakhla', 'Béni Mellal'];

const attr = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JSON for a <script> body: no "</script" can close the block early.
const inlineJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16));

export function authPage(opts) {
  const allowStaff = opts && opts.allowStaff;
  const operatorError = opts && opts.operatorError;
  const revoked = opts && opts.revoked;
  const operatorPath = (opts && opts.operatorPath) || '/__operator';
  const lang = SUPPORTED.has(opts && opts.lang) ? opts.lang : 'fr';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const t = Object.assign({}, BASE[lang], MORE[lang]);
  const pw = (id, auto, ph, min) => `<span class="pw-field"><input id="${id}" type="password" autocomplete="${auto}" placeholder="${attr(ph)}"${min ? ' minlength="10"' : ''} required /><button type="button" class="pw-toggle" aria-controls="${id}" aria-pressed="false" aria-label="${attr(t.showPassword)}"><span data-kg-icon="visibility"></span></button></span>`;
  /* Où aller après : le serveur le dit, la langue suit (tools/locale-handoff-test.mjs). */
  /* L'offre choisie sur le site (?plan, ?period, ?trade) reste visible pendant
   * l'inscription, dans la langue de la page ; le prix vient de la grille. */
  const b = buyer[lang];
  const trial = { prices, names: { basic: 'Kiwi Basic', plus: 'Kiwi Plus', pro: 'Kiwi Pro' }, pricing: pricingRoutes[lang], choice: b.choice, tax: b.tax, per: b.per, annual: b.annual, edit: b.edit };
  const client = { lang, trial, next: { login: `/dashboard?lang=${lang}`, signup: `/dashboard?onboarding=1&lang=${lang}` }, t: { errors: t.errors, strength: t.strength, passwordHint: t.passwordHint, showPassword: t.showPassword, hidePassword: t.hidePassword, stepOf: t.stepOf, tradeHint: t.tradeHint, creating: t.creating, created: t.created, moreTrades: t.moreTrades, lessTrades: t.lessTrades, pv: t.pv, chips: t.chips, create: t.create, next: t.next } };

  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<script src="/assets/origin-move.js?r=3"></script>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="robots" content="noindex, nofollow" />
<meta name="theme-color" content="#053B2C" />
<title>${t.title}</title>
<script>try{localStorage.setItem('kiwiLang','${lang}');document.cookie='kiwi_lang=${lang}; Path=/; Max-Age=2592000; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'')}catch(_){}
try{var th=localStorage.getItem('kiwiDashTheme');document.documentElement.setAttribute('data-theme',th==='dark'?'dark':'light')}catch(_){document.documentElement.setAttribute('data-theme','light')}
</script>
<link rel="stylesheet" href="/assets/tokens.css" />
<link rel="stylesheet" href="${ASSET.css}" />
</head>
<body class="kg vx-auth-page">
<div class="kg-shell">
  <section class="kg-side">
    <header class="kg-bar">
      <div class="brand gate-brand" id="brand-mark" aria-label="Kiwi"><img class="kg-logo kg-logo-light" src="/images/kiwi-logo-ink.svg" alt="" draggable="false" /><img class="kg-logo kg-logo-dark" src="/images/kiwi-logo.svg" alt="" draggable="false" /></div>
      <nav class="auth-langs kg-langs" aria-label="${t.language}">
        <a href="/dashboard?lang=fr" aria-current="${lang === 'fr'}">FR</a>
        <a href="/dashboard?lang=en" aria-current="${lang === 'en'}">EN</a>
        <a href="/dashboard?lang=ar" aria-current="${lang === 'ar'}">AR</a>
      </nav>
    </header>

    <main class="card vx-auth-card kg-card" id="kg-card">
      ${revoked ? `<p class="revoked kg-note" role="alert">${t.revoked}</p>` : ''}
      <div class="tabs kg-tabs" data-mode="login" role="tablist">
        <button type="button" class="tab" id="tab-login" role="tab" aria-selected="true">${t.login}</button>
        <button type="button" class="tab" id="tab-signup" role="tab" aria-selected="false">${t.signup}</button>
        <span class="pill" aria-hidden="true"></span>
      </div>

      <form class="pane kg-pane" id="form-login" novalidate>
        <div class="head kg-head">
          <h1>${t.loginTitle}</h1>
          <p class="sub">${t.loginSub}</p>
        </div>
        <label>${t.email}
          <input id="li-email" type="email" autocomplete="email" placeholder="${attr(t.emailPlaceholder)}" required />
        </label>
        <label>${t.password}
          ${pw('li-pass', 'current-password', '••••••••')}
        </label>
        <label id="li-2fa" style="display:none">${t.errors.codeLabel}<input id="li-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="11" /></label>
        <a class="forgot" id="li-forgot" href="/reset.html?lang=${lang}">${t.forgot}</a>
        <p class="err" id="li-err" role="alert"></p>
        <button class="go" type="submit">${t.login}<span data-kg-icon="arrow_forward"></span></button>
      </form>

      <form class="pane hidden kg-pane" id="form-signup" novalidate data-step="1">
        <div class="kg-progress" aria-hidden="true"><i></i><i></i><i></i></div>
        <p class="kg-offer" id="trial-choice" hidden></p>
        <p class="kg-eyebrow" id="su-step-label">${t.stepOf.replace('{n}', '1')}</p>

        <fieldset class="kg-step" data-step="1">
          <legend class="kg-legend"><span class="kg-h">${t.s1Title}</span><span class="sub">${t.s1Sub}</span></legend>
          <label>${t.business}
            <input id="su-biz" type="text" autocomplete="organization" required maxlength="60" placeholder="${attr(t.businessPlaceholder)}" />
          </label>
          <div class="kg-field" role="group" aria-labelledby="su-trade-label">
            <span class="kg-label" id="su-trade-label">${t.trade}</span>
            <div class="kg-trades" id="su-trades" data-more="0"></div>
            <input type="hidden" id="su-trade" />
          </div>
          <label>${t.city}
            <input id="su-city" type="text" autocomplete="address-level2" maxlength="60" list="su-cities" placeholder="${attr(t.cityPlaceholder)}" />
            <datalist id="su-cities">${CITIES.map((c) => `<option value="${attr(c)}"></option>`).join('')}</datalist>
          </label>
        </fieldset>

        <fieldset class="kg-step" data-step="2" hidden>
          <legend class="kg-legend"><span class="kg-h">${t.s2Title}</span><span class="sub">${t.s2Sub}</span></legend>
          <label>${t.name}
            <input id="su-name" type="text" autocomplete="name" maxlength="80" placeholder="${attr(t.namePlaceholder)}" required />
          </label>
          <label>${t.phone}<input id="su-phone" type="tel" dir="ltr" inputmode="tel" autocomplete="tel" placeholder="06 12 34 56 78" required /></label>
          <p class="hint" id="wa-help"><bdi dir="ltr">06… / 07… / +212…</bdi> · <a href="/${lang}/?demo=1">${b.call}</a></p>
        </fieldset>

        <fieldset class="kg-step" data-step="3" hidden>
          <legend class="kg-legend"><span class="kg-h">${t.s3Title}</span><span class="sub">${t.s3Sub}</span></legend>
          <label>${t.email}
            <input id="su-email" type="email" autocomplete="email" placeholder="${attr(t.emailPlaceholder)}" required />
          </label>
          <label>${t.password}
            ${pw('su-pass', 'new-password', t.passwordHint, true)}
          </label>
          <div class="kg-meter" aria-hidden="true"><i></i><i></i><i></i></div>
          <p class="hint">${t.passwordHint}</p>
          <p class="kg-terms">${t.terms}</p>
        </fieldset>

        <p class="err" id="su-err" role="alert"></p>
        <div class="kg-nav">
          <button type="button" class="kg-back" id="su-back" hidden><span data-kg-icon="arrow_back"></span>${t.back}</button>
          <button class="go" type="submit"><span class="go-label">${t.next}</span><span data-kg-icon="arrow_forward"></span></button>
        </div>
      </form>

      ${allowStaff ? `<div class="kg-alt">
        <a class="staff-link" id="staff-toggle" href="/kiwi-serveur"><span data-kg-icon="group"></span>${t.staff}</a>
        <a class="staff-link" id="till-pair" href="/kiwi-caisse?pair=1"><span data-kg-icon="point_of_sale"></span>${t.till}</a>
      </div>` : ''}
      <form class="staff op" id="op-form" method="POST" action="${operatorPath}"${operatorError ? '' : ' hidden'}>
        ${operatorError ? `<p class="err staff-err" role="alert">${t.operatorBad}</p>` : ''}
        <div class="staff-row">
          <input name="code" type="password" inputmode="numeric" autocomplete="off" placeholder="${attr(t.operatorCode)}" aria-label="${attr(t.operatorCode)}" />
          <button type="submit">${t.enter}</button>
        </div>
      </form>
    </main>

    <footer class="foot kg-foot">
      <span><span data-kg-icon="lock"></span>${t.encrypted}</span>
      <span><span data-kg-icon="shield"></span>${t.private}</span>
      <span><span data-kg-icon="task_alt"></span>${t.flexible}</span>
    </footer>
  </section>

  <aside class="kg-stage" aria-hidden="true">
    <div class="kg-aura"></div>
    <div class="kg-stage-copy">
      <p class="kg-stage-title">${t.tagline}</p>
      <p class="kg-stage-sub">${t.taglineSub}</p>
    </div>
    <div class="kg-scene" id="kg-scene" data-family="none" data-mode="login">
      <div class="kg-ticket">
        <div class="kg-ticket-top">
          <span class="kg-ticket-icon" id="pv-icon"></span>
          <span class="kg-ticket-id"><b id="pv-name"></b><small id="pv-sub"></small><small class="kg-ticket-cap" id="pv-cap"></small></span>
          <span class="kg-live"><i></i><span id="pv-live"></span></span>
        </div>
        <div class="kg-ticket-rows" id="pv-rows"></div>
        <div class="kg-ticket-total"><span id="pv-state"></span><b id="pv-big"></b></div>
        <div class="kg-ticket-code"></div>
        <p class="kg-ticket-foot">kiwi-os.com</p>
      </div>
      <ul class="kg-chips" id="pv-chips"></ul>
    </div>
  </aside>
</div>
<script id="kg-data" type="application/json">${inlineJson(client)}</script>
<script src="${phoneScript}"></script>
<script src="${ASSET.icons}"></script>
<script src="${ASSET.trades}"></script>
<script src="${ASSET.js}"></script>
</body>
</html>`;
}
