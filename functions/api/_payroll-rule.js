// La règle de la paie, côté serveur : ce que l'équipe coûte sur des journées.
// C'est le fichier du tableau de bord (assets/team/pay-rule.js), pas une copie :
// les Rapports et Dépenses comptent la paie comme la page Paie, au centime.
// Salaires : jamais rendus, seulement leur total (voir _overheads.js).
import PayRule from '../../assets/team/pay-rule.js';

export const { payrollFigures } = PayRule;
