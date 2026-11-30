// client/src/components/ConfirmModal.js
import React from 'react';
import { createPortal } from 'react-dom';
import './ConfirmModal.scss';

const ConfirmModal = ({
                          isOpen,
                          onClose,
                          onConfirm,
                          title = "Confirmer l'action",
                          message,
                          confirmText = "Confirmer",
                          cancelText = "Annuler",
                          type = "danger"
                      }) => {
    if (!isOpen) return null;

    const handleBackdropClick = (e) => {
        if (e.target === e.currentTarget) {
            onClose();
        }
    };

    // Rendue dans <body> : s'ouvre toujours au milieu de l'écran, quel que soit
    // l'endroit de la page où le composant est placé.
    return createPortal(
        <div className="modal-overlay" onClick={handleBackdropClick}>
            <div className="confirm-modal">
                <div className="confirm-modal-header">
                    <h3 className="confirm-modal-title">{title}</h3>
                </div>

                <div className="confirm-modal-body">
                    <div className={`confirm-icon confirm-icon-${type}`} aria-hidden="true">
                        {type === 'danger' ? '!' : 'i'}
                    </div>
                    <p className="confirm-message">{message}</p>
                </div>

                <div className="confirm-modal-actions">
                    <button
                        className="btn btn-secondary"
                        onClick={onClose}
                    >
                        {cancelText}
                    </button>
                    <button
                        className={`btn btn-${type}`}
                        onClick={onConfirm}
                    >
                        {confirmText}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default ConfirmModal;
