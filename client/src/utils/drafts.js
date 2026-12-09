// Brouillons locaux : ce qui n'a pas pu être enregistré sur le serveur (erreur 500,
// réseau coupé, session expirée…) est gardé dans le navigateur, pour ne rien perdre
// et pouvoir réessayer plus tard, même après avoir fermé l'onglet.
// Une clé par utilisateur : deux comptes sur le même PC ne se mélangent pas.

const PREFIX = 'prolixe:brouillon';

const keyFor = (userId, kind, id) => `${PREFIX}:${userId ?? 'anonyme'}:${kind}:${id}`;

export const readDraft = (userId, kind, id) => {
    try {
        const raw = localStorage.getItem(keyFor(userId, kind, id));
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

// Renvoie false si le navigateur refuse (stockage plein ou désactivé).
export const writeDraft = (userId, kind, id, data) => {
    try {
        localStorage.setItem(keyFor(userId, kind, id), JSON.stringify({ ...data, savedAt: new Date().toISOString() }));
        return true;
    } catch {
        return false;
    }
};

export const clearDraft = (userId, kind, id) => {
    try {
        localStorage.removeItem(keyFor(userId, kind, id));
    } catch {
        /* rien à faire */
    }
};

export const formatDraftDate = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
};

// Message lisible d'une erreur axios : celui du serveur s'il y en a un.
export const apiErrorMessage = (err, fallback = 'Erreur lors de la sauvegarde') => {
    const body = err?.response?.data;
    if (body?.message) return body.message;
    if (body?.error) return `Erreur serveur : ${body.error}`;
    if (err?.response?.status) return `${fallback} (erreur ${err.response.status})`;
    if (err?.request) return `${fallback} : serveur injoignable (connexion internet ?)`;
    return err?.message || fallback;
};
