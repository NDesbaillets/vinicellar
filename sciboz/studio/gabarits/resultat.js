// Gabarits « Résultat » : fond bleu, aucun mot d'issue (ni « Victoire » ni « Défaite »), deux scores.
// Notre score est mis en évidence (pastille blanche, chiffres bleus), celui de l'adversaire est en blanc sur le bleu. Aucun chiffre en rouge.
// Trois modèles, score sur une seule ligne : « resultat » (duel), « resultat-ligne », « resultat-rond ».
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
  // Cercles de la maison toujours présents sur le Duel, quel que soit le motif choisi (la rotation des motifs les retirait).
  const { node, corps, pied } = base({ ...ctx, motif: 'maison' }, { fond: 'bleu', maison: 'haut' });
  corps.append(h('p', 'ts-surtitre', texte(d, 'competition', 'compétition')));
  const bas = [typo(d.lieu), fmtDate(d.date)].filter(Boolean).join(' · ');
  if (bas) pied.append(h('p', 'ts-ligne', bas));
  return { node, corps, s: scores(d), adv: texte(d, 'adversaire', 'adversaire') };
}

// Les trois modèles placent « 7 – 4 » sur une seule ligne : notre score à gauche, l'adversaire à droite, noms dessous.
function ligne(d, ctx, cls, taille) {
  const { node, corps, s, adv } = cadre(d, ctx);
  const t = Math.min(taille, Math.floor(330 / (Math.max(s.nous.length, s.eux.length) * 0.74)));
  const cell = (c, score, nom, k) => h('div', 'ts-r1-cell ' + k, h('div', 'ts-r1-n ' + c, chiffres(score, t, '')), h('p', 'ts-r1-nom', nom));
  corps.append(h('div', 'ts-r1 ' + cls, cell('', s.nous, 'Team Sciboz', 'ts-r1-nous'), h('span', 'ts-r1-tiret', '–'), cell('', s.eux, adv, 'ts-r1-eux')));
  return node;
}
// Modèle 1 : duel. Deux tuiles : la nôtre pleine et blanche, celle de l'adversaire cernée de blanc.
const duel = { id: 'resultat', nom: 'Résultat · Duel (par défaut)', champs: CHAMPS, exemples: EXEMPLES, rendre: (d, ctx) => ligne(d, ctx, 'ts-r1-duel', 300) };
// Ancien modèle : mot « Victoire » ou « Défaite » et score géant. Réservé aux demandes explicites (id « resultat-classique »).
const classique = {
  id: 'resultat-classique', nom: 'Résultat · Victoire / Défaite (ancien)', champs: CHAMPS, exemples: EXEMPLES,
  rendre(d, ctx) {
    const { node, corps, pied } = base(ctx, { fond: 'bleu', maison: 'haut' });
    const score = texte(d, 'score', 'score');
    const taille = Math.min(340, Math.floor(936 / (score.length * 0.74)));
    const p = h('p', 'ts-score');
    const chiffre = h('span', 'ts-chiffre-cle', score); // blanc plein sur bleu : aucun chiffre en rouge
    chiffre.style.fontSize = taille + 'px';
    if (!(d.score && d.score.trim())) chiffre.classList.add('ts-chiffre-manque');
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

export default duel;
export { classique };
