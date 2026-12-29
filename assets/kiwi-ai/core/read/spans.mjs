/* Kiwi AI · « de tel jour à tel jour », dit de toutes les façons.
 *
 *   « du 1er décembre à aujourd'hui », « mn 1 htal 24 dec »    du 1er au 24
 *   « من فاتح دجنبر الى 15 دجنبر », « jusqu'à hier »            un seul moment, pas deux comparés
 *   « depuis le premier décembre », « منذ فاتح دجنبر »          jusqu'à aujourd'hui, pas ce jour-là seul
 *   « ch7al bi3na f lsimana »                                   cette semaine ; « ch7al kanbi3o f lsimana », une semaine normale
 *
 * Lu avant toutes les autres dates (when.mjs), qui verraient deux jours séparés. */
import { add } from '../period.mjs';

const FROM = '(?:du|depuis|de|d|from|since|a partir du|mn|men|mnd|من|منذ|مند|ابتدا من|بدايه من)', THE = '(?:le |l |the |nhar |yom |نهار |يوم )?';
const TO = '(?:jusqu au|jusqu a|jusqu en|et le|au|a|et|to|and|until|till?|through|7tta l|7tta|7ta l|7ta|hta l|hta|htal|7tal|7ttal|tal|l|الي غايه|الي|حتي ل|حتي|حتال|تال|لل|ل|و)';
const OF = '(?: (?:of|de|d|dyal|ديال|د|من|شهر))?', NTH = '(?: er| ere| st| nd| rd| th)?', ONE1 = 'premier|first|1er|(?:ال)?فاتح';
const NOW = "aujourd ?hui|today|lyoum\\w*|lyom\\w*|liyoum|maintenant|now|daba|db|اليوم|ليوم|يوم|الان|دابا|الحين", EVE = 'hier|yesterday|lbare7|lbar7|lbara7|lbareh|bare7|البارح|لبارح|امس|الامس';
/* « kanbi3o », « كنبيعو », « en moyenne » : d'habitude */
const HABIT = / (?:ka[a-z0-9]\w+|ta[nyt]\w+|dima|daym\w*|3ada\w*|moyenne|average|mo3addal\w*|normal\w*|ك[نتي]\S+|تن\S+|عاده\S*|غالبا|دايما|معدل\S*|متوسط\S*|فالمتوسط|كل)(?= )/;
const WEEKIN = 'f ?l ?s?s?(?:imana|emana)(?! *(?:li|lli|elli|jj?ay\\w*|ljay\\w*|lmaj\\w*|lmj\\w*|lma\\w*|lfay\\w*|fat\\w*|daz\\w*|dyal|d|loula|lwla|\\d)(?![a-z]))|ف ?السيمانه(?! *(?:اللي|لي|الجاي\\S*|الجايه|الماضي\\S*|الفايت\\S*|ديال|د|الاول\\S*|\\d))';

export function spans({ take, re, day, idx, MON, moAll, today, future, text }) {
  const D = '(\\d{1,2})(?![\\d/.:])', one = (w, d) => (w ? 1 : +d), eve = add(today, -1);
  /* de tel jour (d'un mois) à aujourd'hui, à hier, à tel autre jour */
  take(re(`${FROM} ${THE}(?:(${ONE1})|${D})${NTH}${OF}(?: (${moAll}))?(?: (\\d{4}))? ${TO} ?${THE}(?:(${NOW})|(${EVE})|(?:(${ONE1})|${D})${NTH}${OF} (${moAll})(?: (\\d{4}))?)`), (_, w1, d1, m1, y1, now, hier, w2, d2, m2, y2) => {
    if (future && !now && !hier) return null; const last = now ? today : hier ? eve : null, k2 = m2 ? idx(MON, m2) : m1 ? idx(MON, m1) : +today.slice(5, 7) - 1, k1 = m1 ? idx(MON, m1) : k2; if (k1 < 0 || k2 < 0) return null;
    const from = day(one(w1, d1), k1, y1 || y2), to = last || day(one(w2, d2), k2, y2 || y1); return from && to && from < to ? `${from}..${to}` : null;
  });
  /* depuis le premier de tel mois */
  if (!future) take(re(`${FROM} ${THE}(?:${ONE1})${OF} (?:شهر |chher )?(${moAll})(?: (\\d{4}))?(?! ${TO} ?(?:${THE}\\d|${NOW}))`), (g, mo, yy) => { const v = day(1, idx(MON, mo), yy); return v && v < today && !/^(?:de|d|du) /.test(g) ? `${v}..${today}` : null; });
  if (!future && !HABIT.test(` ${text} `)) take(re(WEEKIN), () => ({ key: 'this_week', soft: true }));
}
/* « kanbi3o f lsimana » : une semaine normale */
export const WEEKLY = `${WEEKIN}|f s?simana`;
