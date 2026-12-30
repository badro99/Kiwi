/* Kiwi AI · les mots comme on les tape vraiment : « cmb », « clts », « factr », « lkridi », « الروطار ».
 *
 * Chaque ligne : le mot que les règles connaissent, puis ses autres écritures. Un mot n'est ici que s'il n'a qu'un sens :
 * « marchandise », « fact », « rja3t » n'y sont pas. Le texte d'origine reste intact, pour les noms et les notes. */
import { norm } from './norm.mjs';
const SAME = `
combien: cmb cmbn cmbien combie comben cobien comb1 b9adach b9dach gaddach ch7aal chhaal che7al combn
ventes: ba3t tanbi3 tanbi3o vnt vnte vntes nb3o
مبيعات: فونت المبيع البيوع
pieces: pcs pce pces piassa piassat lpiassa
best: a7ssen ahssen la7san afdal l2afdal akthar
flop: flop flops aswa2
stock: lstock lstok stck stk sotck stoock stokk makhzoun lmakhzoun
reste: b9ali b9alna bqali bqalna katb9a rste restnt restan
باقي: بقالي بقالنا
manque: manq manqe mank ruptur oos
ناقص: روبتور
commander: cmnd cmnde comd comnd comnde commd nkomandi ncomandi ncomandiw nkomandiw ntlbo ntlbou talabiya tlabya
نطلب: نطلبو نكومونديها
client: clt clts clnt clnts clinet cilent cliyon kliyon lkliyon klyoun klioun zaba2in lzaboun lzaba2in
زبون: كليون الكليونات
visites: ziyara ziyarat lziyara
زيارات: زيارات
credit: cridi lcridi cridiyat kridiyat lkredi crdt lcarnet
كريدي: كريديات الكرني كرني
points: pts pnt pnts lpoint lpoints pointat lpointat n9at ln9at lnoqat nqat
نقاط: بوانات فيديليتي نقاطهم نقاطا بالبوان
fournisseur: fourn fournis fourniss frnsr fornisor lfornisor forniseur lforniseur fornisorat mowared lmowared
مورد: لموزع
facture: facts fctr fature lfacture lfatourat lfatora fatorat ftoura factoura lfactoura factourat faktora faktoura
فاتوره: لفاكطورات الفكتوره
depenses: depns depans
charges: chrg charg chargat
paye: mkhalles mkhales mkhalsa mkhallsa mkhalsin tkhlsat khlasna mkhalssa khlsat
مدفوع: تخلصات سددناها دفعها خلصو خلصاتهم دفعناه
achats: mochtarayat lmochtarayat
salaire: salry salair salr salir lsalir saler lsaler salirat chahriya lchahriya chhriya kholsa lkholsa l2ojra ratib rawatib lpaie
راتب: شهريه السالير
equipe: eqp equip staf personel khaddam likip
الفريق: ليكيب
retards: rtd retar retart retrd retardataire rotar lrotar rutar rootaar ta2khir ta2khirat mt2akher
تاخير: روطار المتاخره التاخيرات الروطار
absences: absnt abscent abscence abssent ghyab lghyab ghiyab lghiyab
heures: heur heurs lsa3a lsa3at lswaye3 swi3a
ساعات: ليزور
khdam: trv kankhdem katkhdem
cash: lkach lcash espes na9d na9dan naqdi lna9d
نقدا: اسبيس
carte: karta lkarta lcarta lkart ltpe bita9a lbita9a
بالبطاقه: كارطه الكارطه
caisse: kissa kassa lkassa caiss cais lcaiss mjar lmjar lsandou9 sando9 lsando9 sandok
الصندوق: تيروار كاسا فالكيس
tickets: tkt tkts tickt tcket tiquet tiquets teket ltiki ltikit tikat
تذاكر: تيكات دالتيكي دالتيكيات
remise: remiz lremiz rmiz lrmiz discnt disc ltakhfid tn9is
remboursement: remb rembrs ranbours renbours ramborsi nramborsi mramborsi rfnd refnd rtr retor rotor lrotor rotourat istirja3
استرجاع: الرتور رمبورسي رمبورصمون دالروطور ارجاعه الروطور
annules: anl annl cncl cancl cncel lghat lghit lghina tlgha tlghat ilgha malghi malghiya t2annulaw
ملغاه: الغاات الغاها
prix: prx ltaman tmn ltmn l2atmina tamanat soum souma lsouma lprix lbrix tarifa tarifat
ثمن: طريفه تعريفه
coute: prixderevient t9amt t9amat t9amli tqam tqamat tqamli kayt9am katt9am ltaklifa koulfa kolfa
كلفه: تقامت
marge: mrg mrgs marg margs marjes lamarge lamarj margebrute grossmargin netmargin markups hamich lhamich hamch
benefice: bnf bnfs lbenef lbnef rslt lrb7 lreb7 arba7 kayrba7
ربح: فايده بينيف
pertes: prte prtes deficitaire lkhsara khssara khosara khsro lpertes
خساير: خساير ضاعت
impots: impts ldariba ldara2ib ltaks
ضرايب: زامبو
declaration: decl dcl decla deklar ndeklari ndiklari diklari diklarit diklarina deklarit deklarina diklarasyon deklarasyon tasrih ltasri7
augmente: augm augmt augmnt grow tal3a tal3in tla3at tla3o kaytla3 irtifa3 hike grew
ارتفع: طالعه يطلع
baisse: bais hbatat hbato kayhbat nazla nzlat ta7t ta7o hbt
انخفض: الطيحه
pourquoi: alach alch prquoi prkoi pkwa pqoi pkw porquoi porkoi pouquoi pourqoi pkoua
علاش: علااش سباب وسببها
quand: qund whn dlai iimta imtaa emta fokach fu9ach fuqach w9tach
متي: امتا
qui: chkn chkoon chkounn chkonn chkone chkown shkoon lchkoun dchkoun bchkoun fchkoun quii
شكون: شكوون
quel: kls wich whch laquel chman chmn
rappelle: rpl rapl rmnd remndr fkrna tfakrni tfakerni nbhni tadkir tanbih tdfkir
ذكرني: نبهني
ecris: ecr envye envois rdg redig wsp ktb ktbli ktbha nsift
اكتب: كتبلي بارسال
taille: taill taile tailes pointur siz formats ltaya ltayat ltay tayya bwantour bwantora pwantour pwantora maqas maqasat lmaqas lqiyas
مقاس: السايز بالحجم الاحجام
سفري: اونبورتي
nouveaux: nvs nvl nvle nvll nvlles nouv nouvo nouvau nouvaux nouvele nouveaute nouveautes newest recents ljdid ljdida ljdad novo jdded
جديد: نوفو
sejjel: sjel
اضف: زيدو
معدل: المويين مويان
`;
const TO = new Map(); for (const l of SAME.split('\n')) { const i = l.indexOf(':'); if (i > 0) for (const w of l.slice(i + 1).trim().split(' ')) TO.set(w, l.slice(0, i)); }
/* Les mots de la boutique passent avant : un plat qui s'appelle « Kart » reste un plat. */
export function spell(s, own) { return s.replace(/[a-z0-9\u0621-\u064a]+/g, (w) => (TO.has(w) && !(own && own(w)) ? TO.get(w) : w)); }
/* La langue se lit sur ce qui a été tapé, pas sur le mot remis au propre. */
export const respelt = (raw) => (norm(raw).match(/[a-z0-9\u0621-\u064a]+/g) || []).some((w) => TO.has(w));
