// Gabarit « Partenaire » : fond blanc, logo partenaire centré, « Merci à … » en Book, logo Team Sciboz en pied.
import { base, h, image, texte, logoComplet } from './_commun.js';

export default {
  id: 'partenaire',
  nom: 'Partenaire',
  champs: [
    { cle: 'partenaire', libelle: 'Nom du partenaire', type: 'text', requis: true },
    { cle: 'logo', libelle: 'Logo du partenaire', type: 'photo', requis: true, aide: 'PNG ou SVG, idéalement sur fond transparent' },
  ],
  exemples: {
    'Partenaire fictif (sans logo)': { partenaire: 'Société Exemple', logo: '' },
  },
  rendre(d, ctx) {
    const { node, corps, pied } = base(ctx, { fond: 'blanc', maison: 'haut' });
    const nom = texte(d, 'partenaire', 'nom du partenaire');
    corps.classList.add('ts-corps-centre');
    corps.append(
      image(node, ctx, d.logo, 'ts-logo-partenaire', 'logo du partenaire'),
      h('p', 'ts-merci', 'Merci à ', h('b', 'ts-merci-nom', nom)),
    );
    pied.append(logoComplet(ctx));
    return node;
  },
};
