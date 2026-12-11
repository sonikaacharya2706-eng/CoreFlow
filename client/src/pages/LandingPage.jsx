import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, CheckCircle2, FileText } from 'lucide-react';
import Button from '../components/common/Button';
import { useAuthStore } from '../store/authStore';

const LandingPage = () => {
  const { isAuthenticated } = useAuthStore();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between">
      {/* Top Navigation */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-brand-600 to-teal-400 flex items-center justify-center text-white shadow-md font-bold">
              PP
            </div>
            <span className="font-bold text-lg text-slate-900 dark:text-slate-100 tracking-tight">
              PeerPulse
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link to={isAuthenticated ? '/dashboard' : '/login'}>
              <Button size="sm" className="gap-1.5">
                {isAuthenticated ? 'Go to Home' : 'Sign in'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1 flex items-center">
        <section className="py-16 sm:py-24 text-center max-w-3xl mx-auto px-4 sm:px-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-300 mb-6">
            <ShieldCheck className="h-3.5 w-3.5" />
            Institutional Workflow System
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
            One Platform for{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-brand-600 via-teal-500 to-brand-700">
              Institutional Requests &amp; Campus Operations
            </span>
          </h1>

          <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
            Submit requests, verify them against institutional policy, route approvals through deterministic chains, execute campus services, and record every decision in an auditable trail.
          </p>

          <div className="mt-8 flex justify-center">
            <Link to={isAuthenticated ? '/dashboard' : '/login'}>
              <Button size="lg" className="gap-2 px-8 py-3.5 shadow-lg shadow-brand-500/20">
                {isAuthenticated ? 'Go to Home' : 'Sign in'} <ArrowRight className="h-5 w-5" />
              </Button>
            </Link>
          </div>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <FileText className="h-5 w-5 text-brand-600 mb-2" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Policy-Checked Routing</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Requests are classified and matched against policy clauses with deterministic approval rules.
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <CheckCircle2 className="h-5 w-5 text-teal-600 mb-2" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Human-in-the-Loop</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                AI agents assist with triage and reminders while authorized staff make all approval decisions.
              </p>
            </div>
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <ShieldCheck className="h-5 w-5 text-emerald-600 mb-2" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Role-Scoped Access</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Every user sees only the workflows, campus operations, and records required for their role.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-6 text-center text-xs text-slate-500">
        <p>PeerPulse &bull; Multi-Agent Institutional Workflow System</p>
      </footer>
    </div>
  );
};

export default LandingPage;
