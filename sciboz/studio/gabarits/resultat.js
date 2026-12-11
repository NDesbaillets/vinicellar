// Gabarit « Résultat » : fond bleu, issue, score géant en blanc (jamais en rouge), adversaire et lieu.
import { base, h, texte, typo, fmtDate } from './_commun.js';

export default {
  id: 'resultat',
  nom: 'Résultat',
  champs: [
    { cle: 'competition', libelle: 'Compétition', type: 'text', requis: true, aide: 'Surtitre, ex. : Championnat de France, 2e journée' },
    { cle: 'issue', libelle: 'Issue', type: 'choix', requis: true, options: [['victoire', 'Victoire'], ['defaite', 'Défaite']], defaut: 'victoire' },
    { cle: 'score', libelle: 'Score', type: 'text', requis: true, aide: 'Notre score en premier, ex. : 7-4' },
    { cle: 'adversaire', libelle: 'Adversaire', type: 'text', requis: true },
    { cle: 'lieu', libelle: 'Lieu', type: 'text', requis: false },
    { cle: 'date', libelle: 'Date', type: 'date', requis: false },
  ],
  exemples: {
    'Victoire (fictif)': { competition: 'Tournoi Exemple · Démo', issue: 'victoire', score: '7-4', adversaire: 'Équipe Exemple', lieu: 'Ville-Exemple', date: '2026-10-17' },
    'Données incomplètes': { competition: 'Tournoi Exemple · Démo', issue: 'defaite', score: '', adversaire: '', lieu: 'Ville-Exemple', date: '' },
  },
  rendre(d, ctx) {
    const { node, corps, pied } = base(ctx, { fond: 'bleu', maison: 'haut' });
    const score = texte(d, 'score', 'score');
    const taille = Math.min(340, Math.floor(936 / (score.length * 0.74)));
    const p = h('p', 'ts-score');
    const chiffre = h('span', 'ts-chiffre-cle', score); // blanc plein sur bleu (consigne du 11.12.2026 : aucun chiffre en rouge)
    chiffre.style.fontSize = taille + 'px';
    if (!(d.score && d.score.trim())) chiffre.classList.add('ts-chiffre-manque'); // marqueur [À COMPLÉTER], plus petit
    p.append(chiffre);
    corps.append(
      h('p', 'ts-surtitre', texte(d, 'competition', 'compétition')),
      h('p', 'ts-issue', d.issue === 'defaite' ? 'Défaite' : 'Victoire'),
      p,
      h('hr', 'ts-filet'),
      h('p', 'ts-etiquette', 'Contre'),
      h('p', 'ts-valeur', texte(d, 'adversaire', 'adversaire')),
    );
    const bas = [typo(d.lieu), fmtDate(d.date)].filter(Boolean).join(' · ');
    if (bas) pied.append(h('p', 'ts-ligne', bas));
    return node;
  },
};
