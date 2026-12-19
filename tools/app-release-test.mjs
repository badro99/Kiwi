#!/usr/bin/env node
import coreTestSource from './core-test-source.cjs';
import caisseTestSource from './caisse-test-source.cjs';
import fs from 'node:fs';
import { readNativeRuntime } from './native-runtime-source.mjs';
import pagesProSource from './pages-pro-test-source.cjs'; // pages-pro.js en quatre fichiers depuis le 22 octobre 2026

const read = (file) => coreTestSource.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const runtime = readNativeRuntime();
const appShell = read('app/src/index.html');
const nativeShell = read('app/src/native-shell.js');
const nativeRuntimeCss = read('app/src/native-runtime.css');
const manifest = read('app/android/app/src/main/AndroidManifest.xml');
const privacy = read('app/ios/App/App/PrivacyInfo.xcprivacy');
const project = read('app/ios/App/App.xcodeproj/project.pbxproj');
const runbook = read('docs/ops/APP.md');
const plist = read('app/ios/App/App/Info.plist');
const exportOptions = read('app/ios/ExportOptions.plist');
const archiveScript = read('tools/app-archive.sh');
const androidReleaseScript = read('tools/app-android-release.sh');
const gradle = read('app/android/app/build.gradle');
const appIgnore = read('app/.gitignore');
const gate = read('functions/_middleware.js');
const storeDoc = read('docs/ops/APP_STORE.md');
const interactive = read('assets/interactive.js');
const pagesPro = pagesProSource();
const landingLocaleCss = read('assets/landing-locale-menu.css');
const dashboard = read('dashboard.html');
const launchStoryboard = read('app/ios/App/App/Base.lproj/LaunchScreen.storyboard');
const sceneDelegate = read('app/ios/App/App/SceneDelegate.swift');
const swiftNativeShell = read('app/ios/App/App/KiwiNativeShell.swift');
const composeNativeShell = read('app/android/app/src/main/java/com/kiwios/pro/MainActivity.kt');
const caisse = caisseTestSource(read('kiwi-caisse.html'));
const capacitorConfig = read('app/capacitor.config.ts');
const appPackage = JSON.parse(read('app/package.json'));
const androidStyles = read('app/android/app/src/main/res/values/styles.xml');
const failures = [];
let controls = 0;

function pngSize(file) {
  const data = fs.readFileSync(new URL('../' + file, import.meta.url));
  if (data.length < 24 || data.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), colorType: data[25] };
}

function check(label, condition) {
  controls++;
  if (condition) console.log('  + ' + label);
  else failures.push(label);
}

check('active native termination is reported through the shared redacted reporter',
  runtime.includes("previous.state === 'active'") && runtime.includes('KiwiReportError'));
check('background termination is not classified as a crash',
  runtime.includes("event && event.isActive ? 'active' : 'background'"));
check('failed Capacitor restoration is observable', runtime.includes("appRestoredResult") && runtime.includes('native-restored-result-failed'));
check('Android requests the camera as optional hardware and no notification permission it never uses',
  manifest.includes('android.permission.CAMERA') &&
  /<uses-feature android:name="android\.hardware\.camera" android:required="false" \/>/.test(manifest) &&
  !manifest.includes('android.permission.POST_NOTIFICATIONS'));
check('Android v1 does not request Bluetooth', !manifest.includes('android.permission.BLUETOOTH'));
check('Apple privacy manifest declares no tracking and diagnostic collection',
  privacy.includes('<key>NSPrivacyTracking</key>') && privacy.includes('NSPrivacyCollectedDataTypeCrashData'));
// Customer/guest fields are explicit collection, not merely hypothetical free text.
for (const type of ['PhysicalAddress', 'Health', 'SensitiveInfo', 'PurchaseHistory',
  'OtherDataTypes', 'CustomerSupport', 'PaymentInfo', 'SearchHistory', 'ProductInteraction',
  'PhoneNumber', 'AudioData', 'OtherUserContent', 'EmailsOrTextMessages']) {
  check('privacy manifest discloses ' + type, privacy.includes('NSPrivacyCollectedDataType' + type + '</string>'));
}
const publicPrivacy = read('privacy.html');
check('public policy discloses optional guest health fields and server sync',
  publicPrivacy.includes('allergies') && publicPrivacy.includes('besoins d’accessibilité') &&
  publicPrivacy.includes('synchronisés') && !publicPrivacy.includes('ne quitte pas son appareil'));
const publicLegal = read('mentions-legales.html');
check('publisher and postal address are complete using owner supplied details',
  publicLegal.includes('Badr-Eddin Bakkioui Oufrassi') &&
  publicLegal.includes('4 avenue Prince Héritier, 90000 Tanger, Maroc') && !publicLegal.includes('à compléter'));
check('Apple required-reason APIs are declared',
  privacy.includes('NSPrivacyAccessedAPICategoryUserDefaults') && privacy.includes('CA92.1') && privacy.includes('C617.1'));
check('privacy manifest is bundled in the iOS target',
  project.includes('PrivacyInfo.xcprivacy in Resources'));
check('the Apple Team ID has one external source of truth',
  (project.match(/DEVELOPMENT_TEAM = "\$\(KIWI_DEVELOPMENT_TEAM\)";/g) || []).length === 2 && !/DEVELOPMENT_TEAM = [A-Z0-9]{10};/.test(project));
check('runbook covers TestFlight, field proof and rollback',
  runbook.includes('### TestFlight interne') && runbook.includes('POS-8370') && runbook.includes('### Rollback'));

/* ── Ce que les boutiques vérifient avant même la première revue ─────────── */
const legalPages = ['/privacy.html', '/privacy', '/terms.html', '/terms', '/support.html', '/support'];
check('privacy policy and support URLs are public (Apple and Google fetch them without a session)',
  legalPages.every((p) => {
    const re = new RegExp("isRead && \\([^;]*path === '" + p.replace(/[.]/g, '\\.') + "'[^;]*\\)\\) return next\\(\\);");
    return re.test(gate.replace(/\n/g, ' '));
  }));
check('the support page exists and names a contact',
  fs.existsSync(new URL('../support.html', import.meta.url)) && read('support.html').includes('contact@kiwi-os.com'));
check('Info.plist declares camera usage (delivery notes, floor plan, hotel guest ID via <input capture>)',
  plist.includes('NSCameraUsageDescription'));
check('the camera purpose does not promise a barcode scan WebKit cannot do',
  !/code-barres|barcode/i.test(plist.match(/<key>NSCameraUsageDescription<\/key>\s*<string>([^<]*)/)?.[1] || 'barcode'));
// iOS shows the translated purpose, not the Info.plist one: each must name the
// QR scan that links a kitchen or waiter device, the first place it is asked.
for (const lang of ['fr', 'en', 'ar']) {
  const strings = fs.readFileSync(new URL(`../app/ios/App/App/${lang}.lproj/InfoPlist.strings`, import.meta.url), 'utf8');
  const camera = (strings.match(/"NSCameraUsageDescription" = "([^"]*)"/) || [])[1] || '';
  check(`${lang}: the camera purpose names the QR scan and promises no barcode`, /QR/.test(camera) && !/code-barres|barcode|باركود/i.test(camera));
}
check('Info.plist declares Face ID usage for biometric idle unlock',
  plist.includes('<key>NSFaceIDUsageDescription</key>'));
check('Info.plist lists the three store languages', /CFBundleLocalizations[\s\S]*<string>fr<\/string>[\s\S]*<string>en<\/string>[\s\S]*<string>ar<\/string>/.test(plist));
check('Info.plist no longer requires armv7', !plist.includes('<string>armv7</string>') && plist.includes('<string>arm64</string>'));
check('ExportOptions.plist carries no Team ID and targets App Store Connect',
  exportOptions.includes('<string>KIWI_DEVELOPMENT_TEAM</string>') && exportOptions.includes('app-store-connect') && !/<string>[A-Z0-9]{10}<\/string>/.test(exportOptions));
check('the archive script injects the Team ID from the environment only',
  archiveScript.includes('KIWI_DEVELOPMENT_TEAM') && archiveScript.includes('-exportOptionsPlist') && !/(?![X]{10})[A-Z0-9]{10}/.test(archiveScript.replace(/KIWI_[A-Z_]+|PlistBuddy|ExportOptions|DEVELOPER_DIR/g, '')));
check('Android release signing reads keystore.properties or env, never a committed key',
  gradle.includes("rootProject.file('keystore.properties')") && gradle.includes('KIWI_ANDROID_KEYSTORE') && appIgnore.includes('android/keystore.properties') && appIgnore.includes('*.jks'));
check('the Android release script gates the commit, signs from outside the repo and proves the signature',
  androidReleaseScript.includes('node tools/check.js') && androidReleaseScript.includes('KIWI_VERSION_CODE must be a new positive integer') &&
  androidReleaseScript.includes('security find-generic-password -s kiwi-android-upload') && androidReleaseScript.includes('.kiwi-signing/') &&
  androidReleaseScript.includes('jarsigner" -verify') && androidReleaseScript.includes('npm ci') &&
  !/storePassword\s*=|-storepass|PASS=['"][^$]/.test(androidReleaseScript));
/* 22 Nov 2026, first Play bundle: `gradlew clean` deletes app/android/build
 * (rootProject.buildDir), and the release folder lived inside it, so every
 * run built and signed the bundle, then failed to copy it. */
check('the Android release folder survives gradle clean',
  /OUT=\$\{KIWI_RELEASE_OUT:-"\$ROOT\/app\/android\/out\/releases"\}/.test(androidReleaseScript) &&
  !androidReleaseScript.includes('app/android/build/releases') && read('app/android/.gitignore').split('\n').includes('out/'));
check('the store pack exists with listing, privacy labels, review notes and demo account',
  storeDoc.includes('## 3. Fiche App Store Connect') && storeDoc.includes('## 4. App Privacy') && storeDoc.includes('## 5. Notes pour la revue') && storeDoc.includes('## 2. Compte démo'));
check('the dashboard offers in-app account deletion (App Store 5.1.1 v)',
  interactive.includes("'settings-delete-account'") && interactive.includes('/api/account/deletion-request') && !interactive.includes('mailto:dpo@kiwi-os.com') && interactive.includes("action: 'settings-delete-account'"));

/* Native first paint must match the dark Kiwi Pro boot stage. Keep the
 * platform resource matrices complete: missing one density/scale otherwise
 * produces a fallback flash only on that device class. */
const iosSplash = [
  'app/ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png',
  'app/ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-1.png',
  'app/ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-2.png',
];
const androidSplash = [
  ['app/android/app/src/main/res/drawable/splash.png', 480, 320],
  ['app/android/app/src/main/res/drawable-land-mdpi/splash.png', 480, 320],
  ['app/android/app/src/main/res/drawable-land-hdpi/splash.png', 800, 480],
  ['app/android/app/src/main/res/drawable-land-xhdpi/splash.png', 1280, 720],
  ['app/android/app/src/main/res/drawable-land-xxhdpi/splash.png', 1600, 960],
  ['app/android/app/src/main/res/drawable-land-xxxhdpi/splash.png', 1920, 1280],
  ['app/android/app/src/main/res/drawable-port-mdpi/splash.png', 320, 480],
  ['app/android/app/src/main/res/drawable-port-hdpi/splash.png', 480, 800],
  ['app/android/app/src/main/res/drawable-port-xhdpi/splash.png', 720, 1280],
  ['app/android/app/src/main/res/drawable-port-xxhdpi/splash.png', 960, 1600],
  ['app/android/app/src/main/res/drawable-port-xxxhdpi/splash.png', 1280, 1920],
];
check('all iOS launch assets are valid 2732px square PNGs',
  iosSplash.every((file) => { const size = pngSize(file); return size && size.width === 2732 && size.height === 2732; }));
check('iOS app icon is an opaque 1024px production PNG', (() => {
  const icon = pngSize('app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
  return icon && icon.width === 1024 && icon.height === 1024 && icon.colorType !== 4 && icon.colorType !== 6;
})());
check('native shells render the approved sculpted icon asset instead of a reconstructed logo', (() => {
  const ios = new URL('../app/ios/App/App/Assets.xcassets/KiwiBrandIcon.imageset/kiwi-brand@2x.png', import.meta.url);
  const android = new URL('../app/android/app/src/main/res/drawable-nodpi/kiwi_brand_icon.png', import.meta.url);
  const iosSize = pngSize('app/ios/App/App/Assets.xcassets/KiwiBrandIcon.imageset/kiwi-brand@2x.png');
  const androidSize = pngSize('app/android/app/src/main/res/drawable-nodpi/kiwi_brand_icon.png');
  return iosSize && iosSize.width === 512 && iosSize.height === 512 &&
    androidSize && androidSize.width === 512 && androidSize.height === 512 &&
    fs.readFileSync(ios).equals(fs.readFileSync(android)) &&
    swiftNativeShell.includes('Image("KiwiBrandIcon")') &&
    composeNativeShell.includes('painterResource(R.drawable.kiwi_brand_icon)') &&
    !swiftNativeShell.includes('Text("kiwi")') && !composeNativeShell.includes('Text("kiwi"');
})());
check('all Android launch assets exist at their density-specific dimensions',
  androidSplash.every(([file, width, height]) => { const size = pngSize(file); return size && size.width === width && size.height === height; }));
check('iOS launch canvas uses Kiwi ink instead of the retired light splash',
  launchStoryboard.includes('red="0.03921568627450980"') && launchStoryboard.includes('green="0.08627450980392157"') && launchStoryboard.includes('blue="0.07058823529411765"'));
check('Android launch theme still owns the branded splash drawable',
  androidStyles.includes('<item name="android:background">@drawable/splash</item>'));
check('native setup uses the vendored Material visibility and direction icons',
  ['visibility.svg', 'visibility_off.svg', 'north_east.svg'].every((name) => {
    const file = new URL('../assets/icons/material/' + name, import.meta.url);
    return fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('viewBox="0 -960 960 960"');
  }));
check('password visibility is localized, stateful and keeps the password field addressable',
  appShell.includes('id="login-password"') && appShell.includes('id="password-toggle"') &&
  nativeShell.includes("tr(reveal ? 'hidePassword' : 'showPassword')") && nativeShell.includes("aria-pressed', reveal ? 'true' : 'false'"));
check('native setup paints edge-to-edge without applying the safe area twice',
  appShell.includes('<body class="native-shell-page">') &&
  nativeRuntimeCss.includes('body:not(.native-shell-page)') &&
  nativeRuntimeCss.includes('body.native-shell-page{min-height:calc(100dvh - var(--kiwi-keyboard));padding:0!important'));
check('iOS uses interactive keyboard dismissal in the embedded workspaces',
  sceneDelegate.includes('scrollView.keyboardDismissMode = .interactive'));
check('native login requests the right mobile keyboard actions',
  appShell.includes('autocapitalize="none"') && appShell.includes('enterkeyhint="next"') && appShell.includes('enterkeyhint="go"'));
check('the automatic launcher keeps the branded boot stage mounted through redirect',
  /if \(role && !manual && !forceSetup && ls\('kiwi:native:identity-revoked:v1'\) !== '1'\) \{ location\.replace\(ROLES\[role\]\); return; \}\s*clearBoot\(\)/.test(nativeShell) &&
  nativeShell.includes("localStorage.removeItem('kiwi:native:identity-revoked:v1')"));
check('the system splash hands off to the native host while the web fallback remains bounded',
  appPackage.dependencies['@capacitor/splash-screen'] === '8.0.2' &&
  capacitorConfig.includes('launchAutoHide: false') && capacitorConfig.includes('launchShowDuration: 350') &&
  runtime.includes("call(splashScreen, 'hide', { fadeOutDuration: 240 })") &&
  runtime.includes('setTimeout(hideLaunchSplash, 8000)') && nativeShell.includes("CustomEvent('kiwi:native-ready')"));
check('iOS setup and navigation are native SwiftUI hosts above the Capacitor workspace',
  swiftNativeShell.includes('UIHostingController<KiwiNativeSetupRoot>') &&
  swiftNativeShell.includes('UIHostingController<KiwiNativeTabRoot>') &&
  sceneDelegate.includes('KiwiNativeShellCoordinator()'));
check('iOS publishes real safe-area insets and sizes its tab host to content plus the home indicator',
  sceneDelegate.includes('override func viewDidLayoutSubviews()') &&
  sceneDelegate.includes('nativeShell.updateSafeAreaInsets(bridgeViewController.view.safeAreaInsets)') &&
  swiftNativeShell.includes("setProperty('--kiwi-host-safe-top'") &&
  swiftNativeShell.includes('Self.tabContentHeight + insets.bottom') &&
  swiftNativeShell.includes('private static let tabContentHeight: CGFloat = 72') &&
  !swiftNativeShell.includes('heightAnchor.constraint(equalToConstant: 100)') &&
  !swiftNativeShell.includes('.padding(.bottom, 34)') &&
  nativeRuntimeCss.includes('--kiwi-safe-top:max(env(safe-area-inset-top,0px),var(--kiwi-host-safe-top),var(--safe-area-inset-top,0px))') &&
  nativeRuntimeCss.includes('--kiwi-host-tab-height,calc(72px + var(--kiwi-safe-bottom))') &&
  runtime.includes("root.classList.add('kiwi-native-' + platform)"));
check('iOS till navigation uses an icon-first floating glass capsule instead of a full-width opaque shelf',
  swiftNativeShell.includes('@Namespace private var selectionLens') &&
  swiftNativeShell.includes('.matchedGeometryEffect(id: "kiwi-tab-selection"') &&
  swiftNativeShell.includes('.glassEffect(.regular.tint(kiwiInk.opacity(0.78)).interactive(), in: Capsule())') &&
  swiftNativeShell.includes('.accessibilityLabel(Text(tab.label))') &&
  swiftNativeShell.includes('tabs.view.widthAnchor.constraint(equalToConstant: 350)') &&
  swiftNativeShell.includes('Text(tab.label)') &&
  !swiftNativeShell.includes('kiwiPaper.opacity(0.98).ignoresSafeArea()'));
check('iOS bridge accepts only main-frame messages from the bundled Capacitor origin',
  swiftNativeShell.includes('message.frameInfo.isMainFrame') &&
  swiftNativeShell.includes('origin.host == "localhost"') &&
  swiftNativeShell.includes('origin.protocol == "capacitor"'));
check('iOS host messages tolerate additive or omitted fields instead of trapping the launch layer',
  swiftNativeShell.includes('decodeIfPresent(String.self, forKey: .screen) ?? "launch"') &&
  swiftNativeShell.includes('decodeIfPresent([KiwiHostTab].self, forKey: .tabs) ?? []'));
check('Android setup and navigation use a Compose host with a local-origin-only bridge',
  composeNativeShell.includes('ComposeView(this)') && composeNativeShell.includes('SetupSurface(hostContext') &&
  composeNativeShell.includes('NativeTabs(hostContext') &&
  composeNativeShell.includes('url.startsWith("https://localhost/")'));
check('native views delegate intent to the existing web state machine and do not duplicate account APIs',
  nativeShell.includes('window.KiwiNativeHostAction = function') &&
  nativeShell.includes("login.requestSubmit()") && runtime.includes("payload.action === 'navigate'") &&
  !swiftNativeShell.includes('/auth/') && !swiftNativeShell.includes('/api/') &&
  !composeNativeShell.includes('/auth/') && !composeNativeShell.includes('/api/'));
check('the browser/PWA setup remains visible unless a native host actually answers',
  nativeShell.includes("var active = nativeHostPost(nativeSetupContext())") &&
  nativeShell.includes("if (active && document.body)") &&
  nativeRuntimeCss.includes('body.kiwi-native-hosted .kiwi-native-tabbar'));
check('the native till removes the empty bill shelf and synchronizes sheet accessibility',
  nativeRuntimeCss.includes('.kiwi-native-cart-empty .rightpanel') && runtime.includes("peek.setAttribute('aria-expanded'") &&
  runtime.includes("attributeFilter: ['hidden', 'style']") &&
  runtime.includes("classList.contains('kiwi-native-cart-empty') !== empty"));
check('successful tender completion emits semantic native feedback',
  caisse.includes('function nativeHapticSuccess()') && caisse.includes('nativeHapticSuccess();'));
check('Arabic KPI mixed-direction numbers are explicitly isolated',
  interactive.includes('<div dir="ltr" style="font-size:42px') &&
  interactive.includes('<bdi dir="ltr">+32%</bdi>') && interactive.includes('<bdi dir="ltr">+1,8</bdi>') &&
  interactive.includes('<bdi dir="ltr" style="font-family:var(--mono); text-align:end; font-weight:500;">${pct} %</bdi>'));
check('dashboard restores RTL from the persisted language, not only the query parameter',
  dashboard.includes("document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'") &&
  !dashboard.includes("document.documentElement.dir = picked === 'ar' ? 'rtl' : 'ltr'"));
check('illustrative terminal figures use stable keyed demo values (the settlements demo was retired on 2 Dec 2026)',
  pagesPro.includes('function demoUnit(key)') && pagesPro.includes('demoUnit(`${id}:beat:${i}`)') &&
  !pagesPro.includes('settlements:forecast') && !pagesPro.includes("'14:' + (28 + Math.floor(Math.random() * 9))"));
check('landing header switches to its real menu before iPad controls collide',
  landingLocaleCss.includes('@media (min-width: 768px) and (max-width: 1100px)') &&
  landingLocaleCss.includes('header nav[aria-label]') && landingLocaleCss.includes('header button[aria-controls="kw-mobile-menu"]'));

if (failures.length) {
  failures.forEach((label) => console.error('  x ' + label));
  console.error('\napp-release-test: ' + failures.length + ' failure(s)');
  process.exit(1);
}
console.log(`\napp-release-test: ${controls} controls green`);
