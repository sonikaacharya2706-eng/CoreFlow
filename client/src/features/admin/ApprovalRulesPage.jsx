import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Sliders, ArrowRight, Save, ShieldCheck } from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';

const ApprovalRulesPage = () => {
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingRule, setEditingRule] = useState(null);
  const [slaHours, setSlaHours] = useState('48');
  const [isActive, setIsActive] = useState(true);
  const [chainJson, setChainJson] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchRules = async () => {
    setLoading(true);
    try {
      const res = await api.get('/workflow-rules');
      setRules(res.data || []);
    } catch {
      setRules([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRules();
  }, []);

  const startEdit = (rule) => {
    setEditingRule(rule);
    setSlaHours(String(rule.slaHours || 48));
    setIsActive(rule.isActive !== false);
    setChainJson(JSON.stringify(rule.chain || [], null, 2));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    let parsedChain;
    try {
      parsedChain = JSON.parse(chainJson);
      if (!Array.isArray(parsedChain) || parsedChain.length === 0) {
        toast.error('Chain must be a non-empty JSON array of steps.');
        return;
      }
    } catch {
      toast.error('Invalid JSON in chain definition.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.put(`/workflow-rules/${editingRule._id}`, {
        slaHours: Number(slaHours) || 48,
        isActive,
        chain: parsedChain,
      });
      toast.success(res.message || 'Workflow rule updated');
      setEditingRule(null);
      await fetchRules();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Sliders className="h-6 w-6 text-brand-600" /> Approval Rules Configuration
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Deterministic institutional workflow chains. AI agents never choose approvers; System Admin configures rule parameters without holding approval authority.
        </p>
      </div>

      {loading ? (
        <Card>
          <div className="py-12 flex justify-center">
            <LoadingSpinner />
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {rules.map((rule) => (
            <Card key={rule._id || rule.name}>
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {rule.name}
                    </h2>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-mono text-slate-700 dark:text-slate-300">
                      {rule.type}
                    </span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        rule.isActive !== false
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {rule.isActive !== false ? 'Active' : 'Disabled'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">{rule.description}</p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(rule.chain || []).map((step, idx) => (
                      <React.Fragment key={`${step.order}-${step.role}`}>
                        <span className="text-xs px-2.5 py-1 rounded-lg bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 font-medium border border-brand-200 dark:border-brand-800">
                          {step.order}. {step.label} ({step.role})
                        </span>
                        {idx < (rule.chain?.length || 0) - 1 && (
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                {rule._id && (
                  <Button variant="outline" size="sm" onClick={() => startEdit(rule)}>
                    Edit Chain
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {editingRule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-5 shadow-xl space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-brand-600" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Edit Rule: {editingRule.name}
              </h3>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Default SLA (hours)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={slaHours}
                    onChange={(e) => setSlaHours(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    Rule Active
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Deterministic Chain Steps (JSON; `admin` role prohibited)
                </label>
                <textarea
                  rows={8}
                  value={chainJson}
                  onChange={(e) => setChainJson(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditingRule(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  <Save className="h-3.5 w-3.5 mr-1" />
                  {saving ? 'Saving...' : 'Save Rule'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ApprovalRulesPage;
