import React from 'react';
import { AlertTriangle, Save } from 'lucide-react';
import './DraftBanner.scss';

// Bandeau « brouillon » (ambre) ou « erreur » (rouge), avec ses boutons d'action.
const DraftBanner = ({ tone = 'draft', title, children, actions = [] }) => (
    <div className={`draft-banner draft-banner--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
        <div className="draft-banner__icon">
            {tone === 'error' ? <AlertTriangle size={18} /> : <Save size={18} />}
        </div>
        <div className="draft-banner__text">
            {title && <strong>{title}</strong>}
            {children && <span>{children}</span>}
        </div>
        {actions.length > 0 && (
            <div className="draft-banner__actions">
                {actions.map(a => (
                    <button
                        key={a.label}
                        type="button"
                        className={a.primary ? 'is-primary' : ''}
                        onClick={a.onClick}
                        disabled={a.disabled}
                    >
                        {a.label}
                    </button>
                ))}
            </div>
        )}
    </div>
);

export default DraftBanner;
