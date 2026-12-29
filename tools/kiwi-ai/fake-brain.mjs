/* Kiwi AI · une fausse IA pour le vrai tableau de bord (stage.mjs, ai: ce fichier) : aucun neurone dépensé.
 * Elle lit la phrase comme la vraie le ferait, puis donne un conseil général. Le mot « total » n'est pas clair pour elle. */
import { speak } from './fake-ai.mjs';

const TIPS = {
  fr: 'Restez calme et écoutez la personne jusqu’au bout.\n- Remerciez-la pour son message.\n- Excusez-vous pour ce qui est vrai, sans vous justifier.\n- Proposez de revenir et demandez à vous parler en privé.',
  en: 'Stay calm and answer within a day.\n- Thank them for the message.\n- Say sorry for what is true, without excuses.\n- Invite them back and offer to talk in private.',
  ar: 'حافظ على هدوئك وأجب في اليوم نفسه.\n- اشكر الزبون على رسالته.\n- اعتذر عما هو صحيح دون تبرير.\n- ادعه إلى العودة واقترح الحديث على انفراد.',
  dj: 'بقا هادي وجاوب فنفس النهار.\n- شكر الكليان على الميساج ديالو.\n- سمح ليا على داكشي اللي صحيح.\n- عرض عليه يرجع وهضر معاه بوحدكم.',
  az: 'Bqa hadi w jaweb f nefs nhar.\n- Chker lkliyan 3la lmessage dyalo.\n- 9ol smeh lia 3la dakchi li s7i7.\n- 3red 3lih yrje3 w hder m3ah b wa7edkom.',
};
const lang = (t) => (/ANSWER IN: French/.test(t) ? 'fr' : /ANSWER IN: English/.test(t) ? 'en' : /ANSWER IN: simple Modern/.test(t) ? 'ar' : /ANSWER IN: Moroccan Darija in Arabic/.test(t) ? 'dj' : 'az');
export const seen = [];
export async function run(model, payload) {
  seen.push(payload); const last = payload.messages[payload.messages.length - 1].content;
  if (/\nMESSAGE: /.test(last) && /^Today is/.test(last)) return speak({ text: /total/i.test(last.split('\nMESSAGE: ')[1]) ? '{"tool":"unclear"}' : '{"tool":"general"}' });
  return speak({ text: payload.tools ? 'Réponse de la boutique.' : TIPS[lang(last)] });
}
export default { run };
