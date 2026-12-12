import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import {
  ClipboardList,
  CreditCard,
  XCircle,
  Star,
  UtensilsCrossed,
  Clock,
  CheckCircle2,
  RotateCcw,
  QrCode,
  Sparkles,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useSocket } from '../../hooks/useSocket';

const FLOW_STEPS = ['Placed', 'Accepted', 'Preparing', 'Ready', 'Collected'];

const PAYMENT_BADGE = {
  Pending: 'bg-amber-100 text-amber-800',
  Paid: 'bg-emerald-100 text-emerald-800',
  Refunded: 'bg-purple-100 text-purple-800',
};

const MyCanteenOrdersPage = ({ embedded = false, onBrowseMenu, onOrdersLoaded }) => {
  const socket = useSocket();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [feedbackDrafts, setFeedbackDrafts] = useState({});
  const [qrProvider, setQrProvider] = useState('razorpay');
  const [activeQrByOrder, setActiveQrByOrder] = useState({});

  const fetchOrders = async () => {
    try {
      const res = await api.get('/canteen/orders/mine');
      const list = res.data || [];
      setOrders(list);
      if (typeof onOrdersLoaded === 'function') onOrdersLoaded(list);
    } catch (err) {
      toast.error(err.message || 'Failed to load your canteen orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const handleUpdate = () => {
      fetchOrders();
    };
    socket.on('canteen:order-updated', handleUpdate);
    return () => socket.off('canteen:order-updated', handleUpdate);
  }, [socket]);

  const handleGenerateQr = async (orderId) => {
    setBusyId(orderId);
    try {
      const res = await api.post(`/canteen/orders/${orderId}/qr-intent`, { provider: qrProvider });
      const intent = res.data?.qrIntent || res.data?.payment;
      setActiveQrByOrder((prev) => ({ ...prev, [orderId]: intent }));
      toast.success(`Sandbox QR generated via ${intent.provider}`);
      fetchOrders();
    } catch (err) {
      toast.error(err.message || 'Could not generate QR intent');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmSandboxQr = async (orderId) => {
    const intent = activeQrByOrder[orderId];
    setBusyId(orderId);
    try {
      await api.post(`/canteen/orders/${orderId}/qr-confirm`, {
        signature: intent?.sandboxSignature || '',
      });
      toast.success('Sandbox QR payment confirmed! Kitchen can now prepare your order.');
      setActiveQrByOrder((prev) => {
        const copy = { ...prev };
        delete copy[orderId];
        return copy;
      });
      fetchOrders();
    } catch (err) {
      toast.error(err.message || 'QR payment confirmation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelOrder = async (order) => {
    const reason = window.prompt('Reason for cancelling this order (optional):', 'Changed plans');
    if (reason === null) return;

    setBusyId(order._id);
    try {
      const res = await api.post(`/canteen/orders/${order._id}/cancel`, { reason });
      toast.success(
        res.data?.refunded
          ? 'Order cancelled and payment refunded.'
          : 'Order cancelled and stock restored.'
      );
      fetchOrders();
    } catch (err) {
      toast.error(err.message || 'Could not cancel order');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitRating = async (orderId) => {
    const draft = feedbackDrafts[orderId] || { rating: 5, comment: '' };
    setBusyId(orderId);
    try {
      await api.post(`/canteen/orders/${orderId}/feedback`, {
        rating: Number(draft.rating) || 5,
        comment: draft.comment || '',
      });
      toast.success('Thank you for your feedback!');
      fetchOrders();
    } catch (err) {
      toast.error(err.message || 'Could not save feedback');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingSpinner fullScreen={!embedded} />;

  return (
    <div className="space-y-6">
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-brand-600" />
              My Canteen Orders
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Live pickup tokens, Sandbox QR payments (Razorpay / Cashfree), bulk event catering, cancellations, and feedback.
            </p>
          </div>
          <Link to="/canteen/order">
            <Button variant="primary" icon={UtensilsCrossed}>
              Browse Menu
            </Button>
          </Link>
        </div>
      )}

      {orders.length === 0 ? (
        <Card>
          <div className="text-center py-12">
            <UtensilsCrossed className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="font-medium text-slate-700">No canteen orders placed yet.</p>
            <p className="text-sm text-slate-500 mt-1 mb-4">
              Order fresh food ahead of breaks and skip the counter rush.
            </p>
            {embedded && onBrowseMenu ? (
              <Button variant="primary" onClick={onBrowseMenu}>
                Browse Menu & Order
              </Button>
            ) : (
              <Link to="/canteen/order">
                <Button variant="primary">Order Now</Button>
              </Link>
            )}
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const currentStepIdx = FLOW_STEPS.indexOf(order.status);
            const draft = feedbackDrafts[order._id] || { rating: 5, comment: '' };
            const canCancel = ['Placed', 'Accepted'].includes(order.status);
            const qrData =
              activeQrByOrder[order._id] ||
              (order.payment?.qrDataUrl && order.paymentStatus === 'Pending'
                ? order.payment
                : null);

            return (
              <Card key={order._id} className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="px-3 py-1 rounded-lg bg-slate-900 text-white font-mono text-sm font-bold">
                      {order.token}
                    </span>
                    {order.orderType === 'event_catering' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                        <Sparkles className="w-3 h-3" /> Event Catering: {order.eventTitle}
                      </span>
                    )}
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Pickup: {order.pickupTime}</span>
                      <span>•</span>
                      <span>
                        {order.createdAt ? format(new Date(order.createdAt), 'MMM d, h:mm a') : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                        PAYMENT_BADGE[order.paymentStatus] || 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {order.paymentStatus} ({order.paymentMethod})
                    </span>
                    <span className="text-base font-bold text-slate-900">₹{order.total}</span>
                  </div>
                </div>

                {order.status === 'Cancelled' ? (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-sm text-rose-800">
                    <div className="flex items-center gap-2">
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>
                        <strong>Order Cancelled</strong>
                        {order.cancelReason ? ` — ${order.cancelReason}` : ''}
                      </span>
                    </div>
                    {order.paymentStatus === 'Refunded' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 bg-purple-100 px-2 py-0.5 rounded">
                        <RotateCcw className="w-3 h-3" /> Refunded
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-5 gap-1.5">
                    {FLOW_STEPS.map((step, idx) => {
                      const done = idx <= currentStepIdx;
                      return (
                        <div key={step} className="text-center">
                          <div
                            className={`h-1.5 rounded-full mb-1.5 ${
                              done ? 'bg-emerald-500' : 'bg-slate-200'
                            }`}
                          />
                          <span
                            className={`text-[11px] font-medium ${
                              idx === currentStepIdx
                                ? 'text-brand-700 font-bold'
                                : done
                                ? 'text-emerald-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {step}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="bg-slate-50 rounded-lg p-3 space-y-1.5">
                  {(order.items || []).map((line, i) => (
                    <div key={`${order._id}-item-${i}`} className="flex justify-between text-sm">
                      <span className="text-slate-700">
                        {line.name} × <span className="font-medium">{line.quantity}</span>
                      </span>
                      <span className="font-medium text-slate-900">₹{line.subtotal}</span>
                    </div>
                  ))}
                  {order.notes && (
                    <p className="text-xs text-slate-500 pt-1 border-t border-slate-200">
                      Note: {order.notes}
                    </p>
                  )}
                </div>

                {/* Sandbox QR Display */}
                {order.status !== 'Cancelled' && order.paymentStatus === 'Pending' && qrData?.qrDataUrl && (
                  <div className="p-4 rounded-xl border border-brand-200 bg-brand-50/40 flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={qrData.qrDataUrl}
                      alt={`QR for ${order.token}`}
                      className="w-36 h-36 rounded-lg border border-slate-200 bg-white p-1.5"
                    />
                    <div className="flex-1 space-y-2 text-sm">
                      <p className="font-bold text-slate-900">
                        Sandbox Payment QR ({String(qrData.provider || 'razorpay').toUpperCase()}) — ₹{order.total}
                      </p>
                      <p className="text-xs text-slate-600 font-mono break-all">
                        Ref: {qrData.providerOrderId}
                      </p>
                      <p className="text-xs text-slate-500">
                        Sandbox test flow: no card numbers or personal UPI credentials are stored.
                      </p>
                      <Button
                        size="sm"
                        variant="primary"
                        icon={CheckCircle2}
                        loading={busyId === order._id}
                        onClick={() => handleConfirmSandboxQr(order._id)}
                      >
                        Simulate Sandbox QR Paid (₹{order.total})
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {order.status !== 'Cancelled' && order.paymentStatus === 'Pending' && (
                      <>
                        <select
                          value={qrProvider}
                          onChange={(e) => setQrProvider(e.target.value)}
                          className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          aria-label="Sandbox QR Provider"
                        >
                          <option value="razorpay">Razorpay Sandbox</option>
                          <option value="cashfree">Cashfree Sandbox</option>
                        </select>
                        <Button
                          size="sm"
                          variant="primary"
                          icon={QrCode}
                          loading={busyId === order._id}
                          onClick={() => handleGenerateQr(order._id)}
                        >
                          {qrData?.qrDataUrl ? 'Regenerate QR' : 'Pay via Sandbox QR'}
                        </Button>
                      </>
                    )}

                    {canCancel && (
                      <Button
                        size="sm"
                        variant="danger"
                        icon={XCircle}
                        loading={busyId === order._id}
                        onClick={() => handleCancelOrder(order)}
                      >
                        Cancel Order
                      </Button>
                    )}
                  </div>

                  {order.status === 'Collected' && order.feedback?.rating && (
                    <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        Rated {order.feedback.rating}/5
                        {order.feedback.comment ? ` — "${order.feedback.comment}"` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {order.status === 'Collected' && !order.feedback?.rating && (
                  <div className="p-3 rounded-lg border border-brand-100 bg-brand-50/40 space-y-2">
                    <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      <Star className="w-4 h-4 text-amber-500" />
                      How was your order? Leave a quick rating
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={draft.rating}
                        onChange={(e) =>
                          setFeedbackDrafts((prev) => ({
                            ...prev,
                            [order._id]: { ...draft, rating: Number(e.target.value) },
                          }))
                        }
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm bg-white"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} Star{n > 1 ? 's' : ''}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={draft.comment}
                        onChange={(e) =>
                          setFeedbackDrafts((prev) => ({
                            ...prev,
                            [order._id]: { ...draft, comment: e.target.value },
                          }))
                        }
                        placeholder="Optional feedback on taste or pickup speed..."
                        className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg text-sm bg-white"
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        loading={busyId === order._id}
                        onClick={() => handleSubmitRating(order._id)}
                      >
                        Submit Rating
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyCanteenOrdersPage;
