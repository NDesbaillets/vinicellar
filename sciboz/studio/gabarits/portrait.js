// Gabarit « Portrait joueur » : photo plein cadre, bandeau bleu en bas (poste, Prénom NOM, statut).
import { W, H, h, texte, typo, image, nomJoueur, aCompleter, monogramme, maisonSvg, roueTronquee } from './_commun.js';

export default {
  id: 'portrait',
  nom: 'Portrait joueur',
  champs: [
    { cle: 'photo', libelle: 'Photo', type: 'photo', requis: true, aide: 'Portrait mi-corps, fond neutre, cadrage vertical' },
    { cle: 'poste', libelle: 'Poste', type: 'text', requis: true, aide: 'Ex. : Skip' },
    { cle: 'prenom', libelle: 'Prénom', type: 'text', requis: true },
    { cle: 'nom', libelle: 'Nom', type: 'text', requis: true },
    { cle: 'statut', libelle: 'Statut', type: 'text', requis: false, aide: 'Ex. : Saison 2026-2027' },
  ],
  exemples: {
    'Joueur fictif (sans photo)': { photo: '', poste: 'Poste exemple', prenom: 'Prénom', nom: 'Démo', statut: 'Saison 2026-2027' },
  },
  rendre(d, ctx) {
    const motif = ctx.motif || 'aucun';
    const node = h('div', 'ts-post ts-fond-photo');
    node._p = [];
    Object.defineProperty(node, 'pret', { get: () => Promise.all(node._p) });
    const photo = image(node, ctx, d.photo, 'ts-photo', 'photo du joueur : portrait mi-corps, fond neutre, cadrage vertical');
    const bandeau = h('div', 'ts-bandeau');
    if (motif.includes('maison')) bandeau.append(maisonSvg(W, 400, 1040, 40, 'bleu'));
    const texteBloc = h('div', 'ts-bandeau-texte',
      h('p', 'ts-surtitre', texte(d, 'poste', 'poste')),
      h('p', 'ts-joueur', (d.prenom || d.nom) ? nomJoueur(d.prenom || aCompleter('prénom'), d.nom || aCompleter('nom')) : aCompleter('prénom et nom')),
      d.statut ? h('p', 'ts-ligne', typo(d.statut)) : null);
    node.append(photo, bandeau, texteBloc);
    // Pas de logo sur la photo : le monogramme vit dans le bandeau.
    node.append(monogramme(ctx, 'bleu', { left: '908px', top: '990px' }));
    if (motif.includes('roue')) node.append(roueTronquee(ctx, 'bleu', 'bas'));
    return node;
  },
};
