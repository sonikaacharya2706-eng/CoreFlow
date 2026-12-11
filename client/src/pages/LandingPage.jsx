import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import Button from '../components/common/Button';
import { useAuthStore } from '../store/authStore';

const LandingPage = () => {
  const { isAuthenticated } = useAuthStore();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-brand-600 to-teal-400 flex items-center justify-center text-white shadow-md font-bold">
              PP
            </div>
            <span className="font-bold text-lg text-slate-900 dark:text-slate-100 tracking-tight">
              PeerPulse
            </span>
          </div>

          <Link to={isAuthenticated ? '/home' : '/login'}>
            <Button size="sm" className="gap-1.5">
              {isAuthenticated ? 'Go to Home' : 'Sign in'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <section className="py-16 sm:py-24 text-center max-w-2xl mx-auto px-4 sm:px-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-300 mb-6">
            <ShieldCheck className="h-3.5 w-3.5" />
            Institutional Workflow System
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
            Unified Institutional{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand-600 via-teal-500 to-brand-700">
              Requests, Approvals &amp; Campus Services
            </span>
          </h1>

          <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            Submit requests, check them against institutional policy, route approvals through fixed role-based chains with human sign-off, and track every action in an auditable log.
          </p>

          <div className="mt-8 flex justify-center">
            <Link to={isAuthenticated ? '/home' : '/login'}>
              <Button size="lg" className="gap-2 px-8 py-3.5 shadow-lg shadow-brand-500/20">
                {isAuthenticated ? 'Go to Home' : 'Sign in'}
                <ArrowRight className="h-5 w-5" />
              </Button>
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-6 text-center text-xs text-slate-500">
        <p>PeerPulse &bull; Multi-Agent Institutional Workflow System</p>
      </footer>
    </div>
  );
};

export default LandingPage;
