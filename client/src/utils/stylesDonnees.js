// Valeurs de style venues des données (couleur d'une école ou d'une matière, colonnes
// d'une grille, position pendant un glisser-déposer…).
//
// Les composants ne passent plus de style={{…}} : ils posent des attributs data-*
// (data-school-color={école.couleur}…), et ce module les convertit en propriétés CSS
// dès que l'élément entre dans la page ou que React change l'attribut. Les règles
// visuelles restent dans les feuilles SCSS, qui lisent ces variables.
const REGLES = {
    'data-subject-color': ['--subject-color'],
    'data-school-color': ['--school-color'],
    'data-selected-color': ['--selected-color'],
    'data-slot-color': ['--slot-color'],
    'data-g': ['--g'],
    'data-print-zoom': ['--print-zoom'],
    'data-fit-scale': ['--fit-scale'],
    'data-fond': ['background-color'],
    'data-arriere-plan': ['background'],
    'data-bord-gauche': ['border-left-color'],
    'data-grille': ['grid-template-columns'],
    'data-largeur-px': ['width', v => `${v}px`],
    'data-hauteur-px': ['height', v => `${v}px`],
    'data-transform': ['transform'],
    'data-transition': ['transition'],
    'data-opacite': ['opacity'],
    'data-z': ['z-index'],
    // Couleur de matière d'une carte d'horaire : la couleur et ses teintes transparentes.
    'data-course-color': [(el, c) => {
        el.style.setProperty('--course-color', c);
        el.style.setProperty('--course-bg', `${c}15`);
        el.style.setProperty('--course-bg-hover', `${c}25`);
        el.style.setProperty('--course-glow', `${c}40`);
    }, el => ['--course-color', '--course-bg', '--course-bg-hover', '--course-glow'].forEach(p => el.style.removeProperty(p))],
    // Badge de classe d'un créneau : texte de la couleur de la matière, fond très léger.
    'data-badge-couleur': [(el, c) => {
        el.style.backgroundColor = `${c}15`;
        el.style.color = c;
    }, el => { el.style.removeProperty('background-color'); el.style.removeProperty('color'); }],
};
const ATTRIBUTS = Object.keys(REGLES);
const SELECTEUR = ATTRIBUTS.map(a => `[${a}]`).join(',');

function appliquer(el, attr) {
    const [prop, conv] = REGLES[attr];
    const v = el.getAttribute(attr);
    if (typeof prop === 'function') {
        if (v === null) conv(el); else prop(el, v);
        return;
    }
    if (v === null) el.style.removeProperty(prop);
    else el.style.setProperty(prop, conv ? conv(v) : v);
}

function peindre(racine) {
    if (racine.nodeType !== 1) return;
    const els = [...racine.querySelectorAll(SELECTEUR)];
    if (racine.matches(SELECTEUR)) els.push(racine);
    for (const el of els) for (const a of ATTRIBUTS) if (el.hasAttribute(a)) appliquer(el, a);
}

export function installerStylesDonnees() {
    new MutationObserver(mutations => {
        for (const m of mutations) {
            if (m.type === 'attributes') appliquer(m.target, m.attributeName);
            else m.addedNodes.forEach(peindre);
        }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ATTRIBUTS });
    peindre(document.documentElement);
}
