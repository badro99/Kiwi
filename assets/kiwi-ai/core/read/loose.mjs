/* Kiwi AI · un mot de la question que la réponse n'emploie pas.
 *
 *   « the lighting repairs », « le brunch de samedi »   le mot compte : l'IA tranche
 *   « stp », « bref », « khoya »                        il ne compte pas
 *
 * Une réponse fausse dite avec assurance est pire qu'une question laissée à l'IA. */
import { norm } from './norm.mjs';

/* Des mots qu'on peut ôter sans rien changer à la question : politesses, hésitations, abréviations. */
const IDLE = new Set(`تال radi ola chwia bonjour bjr salut slt salam slm mrc voulez voudrais dire oki dacc dac daccord ouais euh euhh ben bah bref franchement enfin
bonsoir bsr bonjr bonjou coucou hey mercii merc thx pls tjr bcp idk btw jsp jpp mdrr stpl svpl dsl desole pardon
prdn pense crois fatigue presse occupe chui vrmt vremen vraimen rapidmen exactemen franchemen ouf pff frero frere ami plz thanks hello alright
onto indeed anyway anyways seriously certainly clearly yep yup umm hmm oof ugh phew sigh literally honestly basically frankly precisely fast asap
sorry sry excuse tbh imo fyi guess believe suppose forgot wanna tired exhausted sleepy busy rushed hurried hurry bro mate buddy dude
friend greetings وفي وعلي والي وعن ومع وان بان السلام عليكم وعليكم اهلا مرحبا شكرا وشكرا عفوا تفضل ارجوك رجا بفضلك لطفك
بلطف لطفا اسف معذره واخبرني فاخبرني وانا فانا وانت ونحن وهو وهي فهي وهذا فهذا وهذه وذلك لذلك بذلك وتلك ولي ولك
ولنا عليك وعندي وكان ويمكن واريد اود واظن اعتقد واعتقد نسيت ونسيت نعم حسنا وحسنا طيب وطيب طبعا وطبعا فعلا وفعلا بالفعل
حقا تماما بالتاكيد بصراحه وبصراحه وبسرعه ببساطه بالمناسبه للاسف وللاسف مثلا عموما ايضا وايضا اذن فاذن ولكن متعب مستعجل مشغول اخي صديقي
سلام عافاكم ميرسي سافي واخا اوكي اوك داكور بونجور سيلفوبلي نتوما داكشي عندكم عندو عندها معاك بيا بيك بينا راك راكي راكم
بغا بغاو كنتي تقدري تقدرو وري ورينا كولي كول كوليا شوفو سمعني بيني سمحلي سمحليا سماحلي اسمحلي سمحولي السماح العفو هانيه بارك
والله تبارك تباركالله حمدالله الحمدلله انشالله نشالله ياربي ربي عفاكم هاكا يحفظك خوتي ختي صاحبي عشيري شريكي سيدي لاله ياخويا المهم مهم
بصح صراحه اصلا دغيا بزربه بالزربه فيساع واقيلا كنظن ظنيت حسابلي صحابلي بانلي نسيتها يعني اوا ايوا واه ياك يلاه اجي عيان
زربان ناري slem salaam salm afak 3fak 3afek afek 3afakom afakom 3fakom chokran choukran chokren chkrn mrsi saf sfe wkha wakhha okey
mar7ba marhba mr7ba mrhba mzyan mezyan mzin mzn dyl dyalek dialek dialo dialha ntouma houwa hya houma hado hdchi dik dok dakchi
dkchi 3andi andi 3ndak 3andak 3andek 3andna m3aya m3ak m3ana 3lik 3likom rak raki rakom bgit bghyt bgina t9dar tqdar tqder n9dar
nqdar ymken imken mmkn warrini goli gouliya goliya 9oli 9ouli 9oliya 9ouliya chof chouf chofi sma3ni sm3ni sma7li smahli sm7li sma7liya smahliya
hanya hania khuya sahbi sa7bi s7bi 3chiri khti khouti wallah walah wlh 7amdoulah nchlh tbarkellah tbarklah ya3ni za3ma saraha sara7a bsaraha bsara7a
lmohim lmohm dghiya bzerba bzrba bsa7 wa9ila waqila nsit nssit 3yan 3yane zerban zreban yalah yen قام منو بخصوص ones نظرك اليه
معها معاه تحديدا صوري traou pardo bout صبر brain بلي عييت اسمح lya بمبلغ انها ماعقلتش kano belli ma3reftch aprem apm collectee
bouge mayt mayta ميت ميته tjm3 tjma3 الزايدين زايدين ذروه الذروه للعشا للغدا overtime hrs البنكيه بنكيه bancaire ttes hein cest yavait
dailleurs apparemment normalement vraie reelle totale totaux numbers figures amount ارقام الارقام mjmo3 lmajmou3`.split(/\s+/));
/* Des mots que la règle emploie sans que le lexique les connaisse, avec la recherche où ils ont servi : relevés dans les phrases
 * vérifiées de tools/kiwi-ai (« machine » dans « puis-je m'offrir… », pas dans une question de ventes). */
const TIED = {
  cancellations: 'bizarres crains discrepancy kanchok kandن reperer soupconne spot عجز كنشك يشير',
  cash_ahead: 'ykfiwni everyone hta khasso l3ajil sortir tiendra tiens tient urgence ykhrej المتاحه خاصو ضروري فوق يتخلص',
  cheques: 'dazch donnes m9bel passent recu recus القادمه عطيت يدوز يصرف',
  customers: 'souvent often frequent frequente frequents viennent ago anciens balance balances call chri connus credit cumules database eleve file identified identifies inscrits kayshriw known manger mayseddch money names nkhelli parmi people pieds profiles repertoire saved spends tabs tard venaient venir vient vue wa3rin الاخيره الانفاق البيانات التواصل العوده الفيديليتي القدام المجي المحفوظين المسجلون المسجلين المعروفون المعروفين انفاقا بياناتي تبين تجمعات جمعت حضروا حميد حيث خلا دفتر زيارتنا سجلي سداد سميت صاحب طويل طويله عليهم فالداتا فالفichier فالكونط فحساب فحسابها فقاعده فكناش فيش فيشه كانوا كيجي كيجيو لديها لفلوس للمره ليسته متصدر مجمعه مجي مده مديونيه مروا مزيدا مستحقات ناحيه نخلي هوياتهم واعرين وفا يزورنا يزورون',
  expenses: 'poste postes lourd lourde lourds lourdes elevee elevees eleve eleves grosses grosse fssel kay9am khsarna mcha mis money فصل يتبقي',
  forecast: 'annonce financially finir ici ndirou ndkhel rythme selon ta9riban tkoun twa9e3 الجاي القادم الوتيره',
  goal: 'b3id faisable track بعيدين سابلغ ل50 لاصل للوصك',
  item: 'adjust error fair faux fix gain ghali goes hbett high jaugmente longue makaybi3ch money montais nsalio rbeht rdit simulate ytra yw9e3 ziydo اسعاري الساك تحضير زاد عالي فتره كتقام كنشريها مابغاش يتباع',
  menu_review: 'analyse arreter keeping n7eyyed npousser promote review احذفها ارفعها الاكله الطعام المونو المينو حذفها حلل مكيتمشاش',
  owed: 'behind casa haja madat money tkhalsouch تخلصو',
  profit: 'akhor brute commerce consider cote degage devenir echoppe fond fridge frigo globale khdit lakher machine makina making materiel minimum nakhod nsalio oven partir prends professionnel rabat rassi reached ready renflouer rentabilite roulement runs suivre takalif tal3 thinking tijara viable vider yjib اخسر اصل التجاري الكريديات الماتريال المعدات ب12000 ب20000 ب50000 ب6000 ب8000 تاني تجاري ثلاجه حان سالم غانغرق فتح فريكو فكازا فلوسي قدره قريب لفران للمشروع ماكينه ناخد يبقي',
  salary: 'affilier affordable akhor deuxieme finances ghatkellefni ghenkhless kaychd khddemt khor ndekhel process supporterait timer اضافي اموالي تسمح لميزانيتي مناسب ميزانيتي ندخل يستطيع',
  sales: 'among aucune bas beat breakdown bring brought champion chere chra classe confirmes ecoule ecoulees evolved fewest graph graphique haja hasn hautes higher historique history hourly impression issued journee katba3 katkharaj kaykoun kaymchi kiy l3am l7ma9 mabigh marche marchent member money moving name nchof often paniers parmi partent performing popular pris processed received recu s7i7 shnu sorti stable stables tbاع typical vedette y9der استقبل استقبلناها استلمناه البياني الجاري الرسم الزحمه اللحظه اللخر اللول المباعه المدفوع المدفوعه المقبوضات بالعشا بالفلوس بعتها بيعا بيعها تبااعت تحقق تسجلو جاب جاتنا حاجات حيث خرجت خرجنا دافير داير سجلناها سله سميت صحابو طابله فات فالتيروار فالتيغوار فالمنيو فترتيب كتتباع كتجي كتربح كتكون كنبعها كيتباعو كيدخل كيمشي لجميع لديه مبيانات متصدر مره مستقر مستقره مقدار نخاف والعشا وصلاتنا يحقق يشتريه يقدر',
  shop_info: 'altogether balance catalog catalogue current disponible etat figurent khدام listed listes money pause people physical physique prevue proposes schedule suite tire ابوابنا ابوابه اجمالا اختيار استراحه اشترك البرنامج الطعام الكاشير الكتالوج اللحظه المدرجه المسجلين المسوول المقرر المناوبون تعطيني حاله دالناس داير صنفا طبقا فالكاتالوغ فالكاطالوغ فالمنيو فالنوبه فكاطالوغ كتالوج كتزيد كله لجميع مدرجا مسجل منشاتي نبقاو يبقي يوجد يوما',
  stock: 'almost available bas critique dispo enough etat first hasn ingredients jusqua little marchandises runs tiendra tient ttsala اعاده الحوايج السلع المتوفره المضفر المكونات بول جيد شهرين فالثلاجه فالخزين قرب قربات قريبا كافي كيكفي لنهايه ماكتيوليزي متوفر مواد نفاذ يرجي يكفي',
  supplier_prices: 'expensive ingredient kanchri overcharging الماده تغيرت زاد كيجيني',
  tax_rule: 'applies audit claim contributions depot ice kat7seb l9it lazem lwe9t n7seb nakhod nrje3 old oubliee refaire regulation restauration retenue setup source valable احتفظ الاجتماعي الادني الحد الماكسيموم بالفاكتورات تخضع زلت ضروري ضريبتها قديمه كيتخلص كيخلص لشي لقيت ناخد نحتافظ نحسب وجدت',
  taxes: 'acceptees claim comptent contribution corporate demander exemption filing found global jami3 kat7seb kwartal l9it m3aha m3fa magasin n7seb nfeute njib nleb old process reformes retrouve retrouvee sociales t3eddit tbeddel traiter trimestrielle vieille vieux الحساب الفاتورات الفصليه تبدلات خصمها ساتجاوز سنوي عاود قديمه كيتخلصو لقيت معفي نسيت',
  team: 'sway3 aiderait finances ici kan3ti khidma names nkhffef ntab3 sauver shifts suivi swa3 tracker weqt افكر بكل تسجلات جمعو رايك سجلو سيساعدني لتقليل نتبع نخفف',
  today_list: 'alertes chalands commence conseilleriez conseilles ghalta money njib others quality steps wrong zbnا اقترح اهتم طرقا غالطه مشكله نعرفها هناك',
  why_changed: 'analyse comprends explains glti happened khayba khla vient yn9es الكاشف وقع',
};
for (const k of Object.keys(TIED)) TIED[k] = new Set(TIED[k].split(' '));
/* Deux écritures d'un même mot : « beradda » et « berrada », « othmne » et « othmane ». */
const near = (a, b) => { if (a === b) return true; if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 2) return false; const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[n] <= (Math.min(m, n) > 6 ? 2 : 1); };
/* Ce que la réponse n'emploie pas et qui compte : ni une politesse, ni un mot déjà dans la recherche. On passe la main quand il en
 * reste deux, ou un seul dans une phrase de neuf mots et plus, ou un seul sur un article en stock (souvent sa couleur).
 * Mesuré le 29 décembre 2026 : dans une phrase longue, 11 réponses sur 14 étaient à côté ; dans une courte, 11 sur 96. */
export function weighty(best, odd, sound, text) {
  /* « est-ce que je devrais… », « est-ce que je perds de l'argent ? » : ces lectures-là pèsent déjà la phrase entière */
  if (!best || best.reply || best.compose || best.decided || best.focus === 'losing' || !odd.length || !(best.calls || []).length || best.calls.some((k) => /^(?:change|message|file|memory|how_to)$/.test(k.name))) return [];
  const flat = (v) => (v && typeof v === 'object' ? Object.values(v).flatMap(flat) : [v]), said = norm(best.calls.flatMap((k) => flat(k.args || {})).filter((v) => typeof v === 'string').join(' ')).split(' ').filter((w) => w.length > 2), bones = said.map(sound);
  const tied = TIED[best.calls[0].name] || new Set();
  const left = odd.filter((w) => !IDLE.has(w) && !tied.has(w) && !(/^[وفبل]/.test(w) && IDLE.has(w.slice(1))) && !said.some((x) => near(w, x)) && !(w.length > 3 && sound(w).length > 2 && bones.includes(sound(w))));
  /* « total points and last redemption » : la moitié après « et » n'a pas été comprise */
  const tail = / (?:et|and|plus|w|و) ((?:\S+ ){0,2}\S+) ?$/.exec(' ' + norm(String(text).replace(/\sو(?=\S{4,}(?:\s|$))/g, ' و '))); if (tail && best.calls.length === 1 && left.some((w) => tail[1].split(' ').includes(w))) return left;
  return left.length > 1 || left.length && (best.calls[0].name === 'stock' || String(text).trim().split(/\s+/).length > 8) ? left : [];
}
