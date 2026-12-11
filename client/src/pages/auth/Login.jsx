import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import Button from '../../components/common/Button';
import { useAuthStore } from '../../store/authStore';

const isValidGoogleClientId = (id) =>
  typeof id === 'string' && id.trim().endsWith('.apps.googleusercontent.com');

const Login = () => {
  const navigate = useNavigate();
  const { login, loginWithGoogle } = useAuthStore();
  const googleBtnRef = useRef(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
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

  // Render verified Google Identity Services ID-token button when Client ID is configured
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
      navigate('/dashboard');
    } else {
      toast.error(result.message || 'Invalid email or password');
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

      {isValidGoogleClientId(clientId) && (
        <div className="mt-5 space-y-3">
          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
            <span className="flex-shrink mx-3 text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
              Or continue with
            </span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-700" />
          </div>

          <div ref={googleBtnRef} className="flex justify-center min-h-[44px]" />
        </div>
      )}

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
