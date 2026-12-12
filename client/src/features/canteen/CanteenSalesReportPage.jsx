import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  BarChart3,
  Banknote,
  CreditCard,
  RotateCcw,
  Calendar,
  UtensilsCrossed,
  Sparkles,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useAuthStore } from '../../store/authStore';
import { hasPermission } from '../../app/permissions';

const CanteenSalesReportPage = () => {
  const user = useAuthStore((s) => s.user);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadReport = async (selectedDate) => {
    setLoading(true);
    try {
      const res = await api.get(`/canteen/reports/daily-sales?date=${selectedDate}`);
      setReport(res.data);
    } catch (err) {
      toast.error(err.message || 'Failed to load daily sales breakdown');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport(date);
  }, [date]);

  if (loading && !report) return <LoadingSpinner fullScreen />;

  const cash = report?.cash || {};
  const online = report?.online || {};
  const totals = report?.totals || {};
  const eventCatering = report?.eventCatering || {};
  const providers = Object.entries(report?.providerBreakdown || {});

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-brand-600" />
            Canteen Daily Sales Split (Cash vs. Online)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Daily payment reconciliation for Canteen Manager and Administrative Officer.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
            <Calendar className="w-4 h-4 text-slate-400" />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="text-sm text-slate-800 focus:outline-none"
            />
          </div>
          {hasPermission(user, 'canteen.manage') && (
            <Link to="/canteen/manage">
              <Button variant="secondary" icon={UtensilsCrossed}>
                Canteen Console
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <p className="text-xs font-medium text-slate-500">Net Paid Revenue</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">₹{totals.netRevenue || 0}</p>
          <p className="text-xs text-slate-500 mt-1">{totals.totalPaidOrders || 0} paid orders</p>
        </Card>

        <Card className="border-l-4 border-l-emerald-500">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Cash Sales</p>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-700 mt-1">₹{cash.netSales || 0}</p>
          <p className="text-xs text-slate-500 mt-1">
            {cash.paidCount || 0} orders ({totals.cashSharePercent || 0}%)
          </p>
        </Card>

        <Card className="border-l-4 border-l-brand-600">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Online / QR Sales</p>
            <CreditCard className="w-4 h-4 text-brand-600" />
          </div>
          <p className="text-2xl font-bold text-brand-700 mt-1">₹{online.netSales || 0}</p>
          <p className="text-xs text-slate-500 mt-1">
            {online.paidCount || 0} orders ({totals.onlineSharePercent || 0}%)
          </p>
        </Card>

        <Card className="border-l-4 border-l-purple-500">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Refunded Total</p>
            <RotateCcw className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-purple-700 mt-1">₹{totals.totalRefunded || 0}</p>
          <p className="text-xs text-slate-500 mt-1">
            Gross before refunds: ₹{totals.grossSales || 0}
          </p>
        </Card>
      </div>

      {/* Share Visualization */}
      <Card>
        <h2 className="text-sm font-bold text-slate-900 mb-3">Payment Method Share</h2>
        <div className="h-4 w-full rounded-full overflow-hidden bg-slate-100 flex">
          <div
            className="bg-emerald-500 h-full transition-all"
            style={{ width: `${totals.cashSharePercent || 0}%` }}
            title={`Cash: ${totals.cashSharePercent || 0}%`}
          />
          <div
            className="bg-brand-600 h-full transition-all"
            style={{ width: `${totals.onlineSharePercent || 0}%` }}
            title={`Online: ${totals.onlineSharePercent || 0}%`}
          />
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600 mt-2">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
            Cash: ₹{cash.netSales || 0} ({totals.cashSharePercent || 0}%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-brand-600 inline-block" />
            Online / QR: ₹{online.netSales || 0} ({totals.onlineSharePercent || 0}%)
          </span>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Detailed Breakdown Table */}
        <Card>
          <h2 className="text-base font-bold text-slate-900 mb-3">Method Breakdown</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2">Method</th>
                  <th className="py-2">Paid (#)</th>
                  <th className="py-2">Paid (₹)</th>
                  <th className="py-2">Pending (₹)</th>
                  <th className="py-2">Refunded (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2.5 font-semibold text-emerald-700 capitalize">Cash</td>
                  <td className="py-2.5">{cash.paidCount || 0}</td>
                  <td className="py-2.5 font-semibold">₹{cash.paidAmount || 0}</td>
                  <td className="py-2.5 text-amber-700">₹{cash.pendingAmount || 0}</td>
                  <td className="py-2.5 text-purple-700">₹{cash.refundedAmount || 0}</td>
                </tr>
                <tr>
                  <td className="py-2.5 font-semibold text-brand-700 capitalize">Online</td>
                  <td className="py-2.5">{online.paidCount || 0}</td>
                  <td className="py-2.5 font-semibold">₹{online.paidAmount || 0}</td>
                  <td className="py-2.5 text-amber-700">₹{online.pendingAmount || 0}</td>
                  <td className="py-2.5 text-purple-700">₹{online.refundedAmount || 0}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Card>

        {/* Provider & Bulk Event Catering Summary */}
        <Card className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">Adapter & Event Catering Summary</h2>
          {providers.length === 0 ? (
            <p className="text-sm text-slate-500">No settled transactions recorded for {date}.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {providers.map(([prov, stats]) => (
                <div key={prov} className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                  <p className="text-xs font-medium text-slate-500 uppercase">{prov}</p>
                  <p className="text-lg font-bold text-slate-900">₹{stats.amount}</p>
                  <p className="text-xs text-slate-500">{stats.count} settled order(s)</p>
                </div>
              ))}
            </div>
          )}

          <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span className="text-sm font-medium text-amber-950">Bulk Event Catering Orders</span>
            </div>
            <span className="text-sm font-bold text-amber-900">
              {eventCatering.orderCount || 0} paid • ₹{eventCatering.netRevenue || 0}
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default CanteenSalesReportPage;
