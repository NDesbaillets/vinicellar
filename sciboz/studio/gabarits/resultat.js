// Gabarits « Résultat » : fond bleu, aucun mot d'issue (ni « Victoire » ni « Défaite »), deux scores.
// Notre score est mis en évidence (pastille blanche, chiffres bleus), celui de l'adversaire est en blanc sur le bleu. Aucun chiffre en rouge.
// Trois modèles : « resultat » (duel), « resultat-bande » (bandeau), « resultat-rond » (pastille ronde).
import { base, h, texte, typo, fmtDate, aCompleter } from './_commun.js';

const CHAMPS = [
  { cle: 'competition', libelle: 'Compétition', type: 'text', requis: true, aide: 'Surtitre, ex. : Championnat de France, 2e journée' },
  { cle: 'issue', libelle: 'Issue (non affichée)', type: 'choix', requis: true, options: [['victoire', 'Victoire'], ['defaite', 'Défaite']], defaut: 'victoire' },
  { cle: 'score', libelle: 'Score', type: 'text', requis: true, aide: 'Notre score en premier, ex. : 7-4' },
  { cle: 'adversaire', libelle: 'Adversaire', type: 'text', requis: true },
  { cle: 'lieu', libelle: 'Lieu', type: 'text', requis: false },
  { cle: 'date', libelle: 'Date', type: 'date', requis: false },
];
const EXEMPLES = {
  'Exemple (fictif)': { competition: 'Tournoi Exemple · Démo', issue: 'victoire', score: '7-4', adversaire: 'Équipe Exemple', lieu: 'Ville-Exemple', date: '2026-10-17' },
  'Données incomplètes': { competition: 'Tournoi Exemple · Démo', issue: 'defaite', score: '', adversaire: '', lieu: 'Ville-Exemple', date: '' },
};
// « 7-4 » -> { nous: '7', eux: '4' } ; sinon marqueur à compléter (l'export reste bloqué).
function scores(d) {
  const m = String((d && d.score) || '').trim().match(/^(\d{1,2})\s*[-–:]\s*(\d{1,2})$/);
  return m ? { nous: m[1], eux: m[2] } : { nous: aCompleter('score'), eux: aCompleter('score') };
}
const chiffres = (txt, taille, cls) => {
  const e = h('span', 'ts-chiffre-cle ' + cls, txt);
  const manque = txt.startsWith('[');
  e.style.fontSize = (manque ? 36 : taille) + 'px';
  return e;
};
function cadre(d, ctx) {
  const { node, corps, pied } = base(ctx, { fond: 'bleu', maison: 'haut' });
  corps.append(h('p', 'ts-surtitre', texte(d, 'competition', 'compétition')));
  const bas = [typo(d.lieu), fmtDate(d.date)].filter(Boolean).join(' · ');
  if (bas) pied.append(h('p', 'ts-ligne', bas));
  return { node, corps, s: scores(d), adv: texte(d, 'adversaire', 'adversaire') };
}

// Modèle 1 : duel. Deux colonnes, notre pastille blanche à gauche, l'adversaire en blanc sur le bleu à droite.
const duel = {
  id: 'resultat', nom: 'Résultat · Duel', champs: CHAMPS, exemples: EXEMPLES,
  rendre(d, ctx) {
    const { node, corps, s, adv } = cadre(d, ctx);
    const col = (cls, score, nom) => h('div', 'ts-rd-col ' + cls, h('div', 'ts-rd-chiffre', chiffres(score, 280, '')), h('p', 'ts-rd-nom', nom));
    corps.append(h('div', 'ts-rd', col('ts-rd-nous', s.nous, 'Team Sciboz'), col('ts-rd-eux', s.eux, adv)));
    return node;
  },
};

// Modèle 2 : bandeau. Notre score dans une bande blanche pleine largeur, celui de l'adversaire dessous.
const bande = {
  id: 'resultat-bande', nom: 'Résultat · Bandeau', champs: CHAMPS, exemples: EXEMPLES,
  rendre(d, ctx) {
    const { node, corps, s, adv } = cadre(d, ctx);
    corps.append(
      h('div', 'ts-rb-nous', chiffres(s.nous, 330, ''), h('p', 'ts-rb-nom', 'Team Sciboz')),
      h('div', 'ts-rb-eux', chiffres(s.eux, 190, 'ts-clair'), h('p', 'ts-rb-nom', adv)),
    );
    return node;
  },
};

// Modèle 3 : pastille ronde blanche pour notre score, adversaire en blanc à côté.
const rond = {
  id: 'resultat-rond', nom: 'Résultat · Pastille', champs: CHAMPS, exemples: EXEMPLES,
  rendre(d, ctx) {
    const { node, corps, s, adv } = cadre(d, ctx);
    corps.append(h('div', 'ts-rr',
      h('div', 'ts-rr-nous', h('div', 'ts-rr-rond', chiffres(s.nous, 250, '')), h('p', 'ts-rr-nom', 'Team Sciboz')),
      h('div', 'ts-rr-eux', chiffres(s.eux, 190, 'ts-clair'), h('p', 'ts-rr-nom', adv)),
    ));
    return node;
  },
};

export default duel;
export { bande, rond };
