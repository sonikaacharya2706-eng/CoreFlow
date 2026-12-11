import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import Button from '../../components/common/Button';
import { useAuthStore } from '../../store/authStore';
import { isValidGoogleClientId, loadGoogleIdentity } from '../../utils/googleIdentity';

const Login = () => {
  const navigate = useNavigate();
  const { login, loginWithGoogle } = useAuthStore();
  const googleBtnRef = useRef(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [clientId, setClientId] = useState(() => {
    const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    return isValidGoogleClientId(envClientId) ? envClientId.trim() : '';
  });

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

  useEffect(() => {
    if (!isValidGoogleClientId(clientId)) return;

    let active = true;
    const initGisButton = (googleIdentity) => {
      if (!googleIdentity || !googleBtnRef.current || !active) return;

      googleIdentity.initialize({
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
            navigate('/home', { replace: true });
          } catch (error) {
            toast.error(error.message || 'Google Sign-In failed');
          } finally {
            setLoading(false);
          }
        },
      });

      googleBtnRef.current.innerHTML = '';
      googleIdentity.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 360,
        text: 'signin_with',
        shape: 'rectangular',
      });
      setGisReady(true);
    };

    loadGoogleIdentity()
      .then(initGisButton)
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [clientId, loginWithGoogle, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error('Please enter your email and password');
      return;
    }

    setLoading(true);
    const result = await login(email.trim().toLowerCase(), password);
    setLoading(false);

    if (result.success) {
      toast.success(`Welcome, ${result.user.name}!`);
      navigate('/home', { replace: true });
    } else {
      toast.error(result.message || 'Invalid email or password');
    }
  };

  const handleGooglePrompt = () => {
    if (!isValidGoogleClientId(clientId)) {
      toast.error('Google Sign-In is not configured for this environment.');
      return;
    }
    if (window.google?.accounts?.id) {
      window.google.accounts.id.prompt();
    } else {
      toast.error('Google Sign-In is still loading. Please try again.');
    }
  };

  return (
    <div>
      <div className="mb-6 text-center">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Sign in to PeerPulse
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Institutional Workflow Portal
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Email
          </label>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@institution.edu"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs text-brand-600 dark:text-brand-400 hover:underline font-medium"
            >
              Forgot password?
            </Link>
          </div>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        <Button type="submit" loading={loading} className="w-full py-2.5">
          Sign in
        </Button>
      </form>

      <div className="mt-5 space-y-3">
        <div className="relative flex py-1 items-center">
          <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
          <span className="flex-shrink mx-3 text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
            Or
          </span>
          <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
        </div>

        <div
          ref={googleBtnRef}
          className={`flex justify-center ${gisReady ? 'min-h-[44px]' : 'hidden'}`}
        />

        {!gisReady && (
          <button
            type="button"
            disabled={loading}
            onClick={handleGooglePrompt}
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
            Sign in with Google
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
