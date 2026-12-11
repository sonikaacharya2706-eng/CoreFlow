import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import { useAuthStore } from '../../store/authStore';

const isValidGoogleClientId = (id) =>
  typeof id === 'string' && id.trim().endsWith('.apps.googleusercontent.com');

const Login = () => {
  const navigate = useNavigate();
  const { loginWithGoogle } = useAuthStore();
  const googleBtnRef = useRef(null);

  const [loading, setLoading] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [clientId, setClientId] = useState(() => {
    const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    return isValidGoogleClientId(envClientId) ? envClientId.trim() : '';
  });

  // Remove any legacy cached client ID overrides and fetch server config if needed
  useEffect(() => {
    localStorage.removeItem('google_client_id');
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

  // Initialize Google Identity Services ID-token button
  useEffect(() => {
    if (!isValidGoogleClientId(clientId)) return;

    const initGisButton = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;

      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          if (!response?.credential) {
            toast.error('Google Sign-In did not return a valid ID token.');
            return;
          }
          setLoading(true);
          try {
            const result = await loginWithGoogle(response.credential);
            if (!result.success) {
              toast.error(result.message || 'Google Sign-In failed');
              return;
            }
            toast.success(`Welcome, ${result.user.name}!`);
            navigate('/dashboard');
          } catch (error) {
            toast.error(error.message || 'Google Sign-In failed');
          } finally {
            setLoading(false);
          }
        },
      });

      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 360,
        text: 'signin_with',
        shape: 'rectangular',
      });
      setGisReady(true);
    };

    if (window.google?.accounts?.id) {
      initGisButton();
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
    script.addEventListener('load', initGisButton);
    return () => script.removeEventListener('load', initGisButton);
  }, [clientId, loginWithGoogle, navigate]);

  const handleFallbackClick = () => {
    if (!isValidGoogleClientId(clientId)) {
      toast.error(
        'Google OAuth Client ID is not configured. Set GOOGLE_CLIENT_ID / VITE_GOOGLE_CLIENT_ID in environment variables.'
      );
      return;
    }
    if (window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
    } else {
      toast.error('Google Identity Services is still loading. Please wait a moment and try again.');
    }
  };

  return (
    <div>
      <div className="mb-6 text-center">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Sign in to PeerPulse
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Institutional Workflow &amp; Campus Operations Portal
        </p>
      </div>

      <div className="space-y-3">
        <div
          ref={googleBtnRef}
          className={`flex justify-center ${gisReady ? 'min-h-[44px]' : 'hidden'}`}
        />

        {!gisReady && (
          <button
            type="button"
            disabled={loading}
            onClick={handleFallbackClick}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 text-sm font-semibold transition shadow-sm disabled:opacity-60"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            {loading ? 'Signing in...' : 'Sign in with Google'}
          </button>
        )}

        {loading && gisReady && (
          <p className="text-center text-xs text-slate-500">Verifying Google ID token...</p>
        )}
      </div>

      <div className="mt-5 text-center text-xs text-slate-500">
        New student?{' '}
        <Link to="/register" className="text-brand-600 dark:text-brand-400 font-semibold hover:underline">
          Register
        </Link>
      </div>
    </div>
  );
};

export default Login;
