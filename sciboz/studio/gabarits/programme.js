// Gabarit « Programme / annonce » : planning (tableau), lancement de saison (liste numérotée), premier entraînement (blocs).
// Fond glace par défaut, bleu pour « entraînement » ; l'utilisateur peut forcer le fond.
import { base, h, typo, texte, aCompleter, lignes, tailleTitre, marqueurRoue, image } from './_commun.js';

const cellules = (l) => l.split('|').map((x) => typo(x));

export default {
  id: 'programme',
  nom: 'Programme / annonce',
  champs: [
    { cle: 'variante', libelle: 'Variante', type: 'choix', requis: true, defaut: 'planning', options: [['planning', 'Planning (tableau)'], ['lancement', 'Lancement de saison (liste numérotée)'], ['entrainement', 'Entraînement / événement (blocs)']] },
    { cle: 'fond', libelle: 'Fond', type: 'choix', requis: false, defaut: 'auto', options: [['auto', 'Selon la variante'], ['glace', 'Glace'], ['bleu', 'Bleu']] },
    { cle: 'surtitre', libelle: 'Surtitre', type: 'text', requis: true, aide: 'Ex. : Saison 2026-2027 · Première partie' },
    { cle: 'titre', libelle: 'Titre', type: 'text', requis: true, aide: 'Passé en capitales' },
    { cle: 'lignes', libelle: 'Tableau : une ligne par épreuve', type: 'liste', requis: false, aide: 'Planning. Format : dates | épreuve | lieu' },
    { cle: 'objectifs', libelle: 'Objectifs : un par ligne', type: 'liste', requis: false, aide: 'Lancement. Numérotés 01, 02…' },
    { cle: 'blocs', libelle: 'Blocs : LIBELLÉ | valeur', type: 'liste', requis: false, aide: 'Un par ligne. Ex. : Lieu | Patinoire Exemple' },
    { cle: 'soutien', libelle: 'Avec le soutien de (partenaires)', type: 'partenaires', requis: false, aide: 'Un par ligne : Nom | chemin du logo (assets/partenaires/borini.png, ou chemin du bucket « sciboz »)' },
    { cle: 'hashtag', libelle: 'Hashtag', type: 'text', requis: false, aide: 'Défaut : #ROADTO2030' },
    { cle: 'compte', libelle: 'Compte', type: 'text', requis: false, aide: 'Défaut : @TEAMSCIBOZ (lancement)' },
  ],
  exemples: {
    'Planning (glace, maison)': { variante: 'planning', fond: 'auto', surtitre: 'Saison 2026-2027 · Première partie', titre: 'Planning de la saison',
      lignes: '12.09.2026 | Tournoi Exemple A | Ville-Exemple\n26–27.09.2026 | Coupe Démo | Patinoire Exemple\n10.10.2026 | Rencontre Exemple | Ville-Démo\n07–08.11.2026 | Championnat Exemple, J1 | Ville-Exemple\n05.12.2026 | Tournoi Démo B | Lieu-Exemple' },
    'Lancement de saison': { variante: 'lancement', fond: 'auto', surtitre: 'Lancement de la', titre: 'Saison 2026-2027',
      objectifs: 'Objectif exemple un\nObjectif exemple deux\nObjectif exemple trois', blocs: 'Première échéance | 12.09.2026 · Ville-Exemple' },
    'Lancement avec soutien (sans logos)': { variante: 'lancement', fond: 'auto', surtitre: 'Lancement de la', titre: 'Saison 2026-2027',
      objectifs: 'Objectif exemple un\nObjectif exemple deux', soutien: 'Partenaire Exemple A\nPartenaire Exemple B' },
    'Premier entraînement (bleu)': { variante: 'entrainement', fond: 'auto', surtitre: 'Rendez-vous le 05.09.2026', titre: 'Premier entraînement',
      blocs: 'Lieu | Patinoire Exemple\nSparring partner | Équipe Exemple' },
  },
  rendre(d, ctx) {
    const variante = ['planning', 'lancement', 'entrainement'].includes(d.variante) ? d.variante : 'planning';
    const fond = d.fond === 'bleu' || d.fond === 'glace' ? d.fond : (variante === 'entrainement' ? 'bleu' : 'glace');
    const { node, corps, pied, avecRoue } = base(ctx, { fond, maison: variante === 'entrainement' ? 'bas' : 'haut' });
    const hashtag = typo(d.hashtag) || '#ROADTO2030';

    if (variante === 'planning') node.append(h('p', 'ts-hashtag ts-hashtag-haut', hashtag));
    const titre = texte(d, 'titre', 'titre');
    const t = h('h2', 'ts-titre', titre);
    t.style.fontSize = tailleTitre(titre) + 'px';
    corps.append(h('p', 'ts-surtitre', texte(d, 'surtitre', 'surtitre')), t);

    if (variante === 'planning') {
      const ls = lignes(d.lignes);
      const tab = h('div', 'ts-tableau', h('div', 'ts-lig ts-lig-tete', h('span', '', 'Dates'), h('span', '', 'Épreuve'), h('span', 'ts-droite', 'Lieu')));
      if (!ls.length) tab.append(h('div', 'ts-lig', aCompleter('lignes du planning')));
      for (const l of ls) { const [a = '', b = '', c = ''] = cellules(l); tab.append(h('div', 'ts-lig', h('b', 'ts-date', a), h('span', '', b), h('span', 'ts-droite', c))); }
      corps.append(tab);
    }
    if (variante === 'lancement') {
      const os = lignes(d.objectifs);
      const liste = h('ol', 'ts-objectifs');
      if (!os.length) liste.append(h('li', '', aCompleter('objectifs')));
      os.forEach((o, i) => liste.append(h('li', '', h('span', 'ts-num', String(i + 1).padStart(2, '0')), h('b', '', typo(o)))));
      corps.append(liste);
    }
    const blocs = lignes(d.blocs).map((l) => cellules(l));
    if (variante === 'entrainement') corps.append(h('hr', 'ts-filet'));
    if (variante === 'entrainement' && !blocs.length) corps.append(h('p', 'ts-valeur', aCompleter('blocs lieu / partenaire')));
    for (const [lib = '', val = ''] of blocs) corps.append(h('div', 'ts-bloc', h('p', 'ts-etiquette', lib), h('p', 'ts-valeur', val)));

    const sout = lignes(d.soutien).map((l) => l.split('|').map((x) => x.trim()));
    if (sout.length) {
      const rang = h('div', 'ts-logos');
      for (const [nom, chemin] of sout) rang.append(image(node, ctx, chemin, 'ts-logo-soutien', 'logo ' + typo(nom)));
      pied.append(h('div', 'ts-soutien', h('p', 'ts-etiquette', 'Avec le soutien de'), rang));
    }
    if (variante === 'lancement') pied.append(h('p', 'ts-hashtag ts-pied-ligne', hashtag, h('span', 'ts-compte', typo(d.compte) || '@TEAMSCIBOZ')));
    if (variante === 'entrainement') pied.append(h('p', 'ts-hashtag ts-pied-ligne', avecRoue ? null : marqueurRoue(ctx, fond), hashtag));
    return node;
  },
};
