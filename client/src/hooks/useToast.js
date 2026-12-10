import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import Toast from '../components/Toast'; //

const ToastContext = createContext(null);

export const ToastProvider = ({ children }) => {
    const [toasts, setToasts] = useState([]);
    const idCounter = useRef(0);

    const addToast = useCallback((type, message, duration = 3000) => {
        const id = idCounter.current++;
        setToasts(currentToasts => [...currentToasts, { id, message, type, duration }]);
        return id;
    }, []);

    const removeToast = useCallback((id) => {
        setToasts(currentToasts => currentToasts.filter(toast => toast.id !== id));
    }, []);

    const success = useCallback((message, duration) => addToast('success', message, duration), [addToast]);
    const error = useCallback((message, duration) => addToast('error', message, duration), [addToast]);
    const warning = useCallback((message, duration) => addToast('warning', message, duration), [addToast]);
    const info = useCallback((message, duration) => addToast('info', message, duration), [addToast]);

    const value = { toasts, removeToast, success, error, warning, info };

    return (
        <ToastContext.Provider value={value}>
            {children}
            {/* Conteneur pour afficher les toasts au-dessus de l'application */}
            <div className="toast-container-wrapper u-pos-fixed u-top-20px u-right-20px u-z-9999 u-d-flex u-fd-column u-gap-10px">
                {toasts.map((toast) => (
                    <Toast
                        key={toast.id}
                        message={toast.message}
                        type={toast.type}
                        duration={toast.duration}
                        onClose={() => removeToast(toast.id)}
                    />
                ))}
            </div>
        </ToastContext.Provider>
    );
};

// client/src/hooks/useToast.js (Extrait final)
export const useToast = () => {
    const context = useContext(ToastContext);
    if (!context) throw new Error('useToast must be used within a ToastProvider');

    // Ajout de la fonction attendue par le ScheduleCreator
    const showToast = (message, type = 'info') => {
        if (type === 'success') context.success(message);
        else if (type === 'error') context.error(message);
        else if (type === 'warning') context.warning(message);
        else context.info(message);
    };

    return { ...context, showToast };
};