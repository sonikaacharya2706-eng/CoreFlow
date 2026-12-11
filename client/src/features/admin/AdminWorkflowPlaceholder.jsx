import React from 'react';
import { Sliders, FileText } from 'lucide-react';
import Card from '../../components/common/Card';

const SECTIONS = {
  rules: {
    title: 'Approval Rules',
    subtitle: 'Deterministic routing chains by request type and amount thresholds (never AI-decided).',
    icon: Sliders,
  },
  policies: {
    title: 'Institutional Policies',
    subtitle: 'Upload and version policy documents cited by the Policy agent during request review.',
    icon: FileText,
  },
};

const AdminWorkflowPlaceholder = ({ section = 'rules' }) => {
  const meta = SECTIONS[section] || SECTIONS.rules;
  const Icon = meta.icon;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Icon className="h-6 w-6 text-brand-600" /> {meta.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{meta.subtitle}</p>
      </div>

      <Card>
        <div className="py-10 text-center space-y-2">
          <Icon className="h-10 w-10 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {meta.title} Configuration
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Editable WorkflowRule and Policy management will be wired here in the upcoming pipeline and policy steps.
          </p>
        </div>
      </Card>
    </div>
  );
};

export default AdminWorkflowPlaceholder;
