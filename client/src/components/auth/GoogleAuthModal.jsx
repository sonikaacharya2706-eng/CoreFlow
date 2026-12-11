import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ShieldCheck } from 'lucide-react';
import Modal from '../common/Modal';
import api from '../../api/axios';
import { useAuthStore } from '../../store/authStore';

const isValidGoogleClientId = (id) =>
  typeof id === 'string' && id.trim().endsWith('.apps.googleusercontent.com');

const GoogleAuthModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { loginWithGoogle } = useAuthStore();
  const buttonRef = useRef(null);

  const [clientId, setClientId] = useState(() => {
    const envId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    return isValidGoogleClientId(envId) ? envId.trim() : '';
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isValidGoogleClientId(clientId)) return;
    api
      .get('/auth/google-config')
      .then((res) => {
        if (isValidGoogleClientId(res?.data?.clientId)) {
          setClientId(res.data.clientId.trim());
        }
      })
      .catch(() => {});
  }, [clientId]);

  useEffect(() => {
    if (!isOpen || !isValidGoogleClientId(clientId)) return;

    const initializeGoogleId = () => {
      if (!window.google?.accounts?.id || !buttonRef.current) return;

      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (!response?.credential) {
            toast.error('Google Sign-In did not return a valid ID token.');
            return;
          }
          setLoading(true);
          try {
            const res = await loginWithGoogle(response.credential);
            if (res.success) {
              toast.success(`Welcome, ${res.user.name}`);
              onClose();
              navigate('/dashboard');
            } else {
              toast.error(res.message || 'Google verification failed');
            }
          } catch (err) {
            toast.error(err.message || 'Google verification failed');
          } finally {
            setLoading(false);
          }
        },
      });

      buttonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        width: 360,
        text: 'signin_with',
        shape: 'rectangular',
      });
    };

    if (window.google?.accounts?.id) {
      initializeGoogleId();
      return;
    }

    let script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', initializeGoogleId);
    return () => script.removeEventListener('load', initializeGoogleId);
  }, [isOpen, clientId, loginWithGoogle, navigate, onClose]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Sign in with Google" maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700">
          <ShieldCheck className="h-6 w-6 text-brand-600 dark:text-brand-400 shrink-0" />
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Sign in using your verified Google account. Identity tokens are verified on the server.
          </p>
        </div>

        {isValidGoogleClientId(clientId) ? (
          <div className="flex flex-col items-center justify-center py-2">
            <div ref={buttonRef} className="min-h-[44px]" />
            {loading && (
              <p className="text-xs text-slate-500 mt-2">Verifying Google ID token...</p>
            )}
          </div>
        ) : (
          <p className="text-xs text-center text-slate-500 dark:text-slate-400 py-3">
            Google Sign-In is not configured for this environment. Please sign in with your institutional email and password.
          </p>
        )}
      </div>
    </Modal>
  );
};

export default GoogleAuthModal;
