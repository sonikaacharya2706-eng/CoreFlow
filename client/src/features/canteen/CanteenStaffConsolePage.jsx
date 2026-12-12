import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { format } from 'date-fns';
import {
  ChefHat,
  Utensils,
  CheckCircle2,
  Banknote,
  RotateCcw,
  XCircle,
  Plus,
  AlertTriangle,
  Star,
  QrCode,
  Sparkles,
  BarChart3,
  KeyRound,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useSocket } from '../../hooks/useSocket';
import { useAuthStore } from '../../store/authStore';
import { hasPermission } from '../../app/permissions';

const NEXT_STATUS = {
  Placed: { status: 'Accepted', label: 'Accept Order' },
  Accepted: { status: 'Preparing', label: 'Start Preparing' },
  Preparing: { status: 'Ready', label: 'Mark Ready' },
  Ready: { status: 'Collected', label: 'Mark Collected' },
};

const MENU_CATEGORIES = ['breakfast', 'lunch', 'snacks', 'beverages', 'meals', 'desserts'];

const CanteenStaffConsolePage = () => {
  const user = useAuthStore((s) => s.user);
  const socket = useSocket();
  const [tab, setTab] = useState('orders');
  const [statusFilter, setStatusFilter] = useState('active');
  const [orderTypeFilter, setOrderTypeFilter] = useState('all');
  const [orders, setOrders] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [approvedEvents, setApprovedEvents] = useState([]);
  const [largeThreshold, setLargeThreshold] = useState(500);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [staffQrMap, setStaffQrMap] = useState({});

  const [newItem, setNewItem] = useState({
    name: '',
    price: '',
    category: 'snacks',
    stock: '20',
    prepMinutes: '10',
    description: '',
  });
  const [creating, setCreating] = useState(false);

  const [bulkForm, setBulkForm] = useState({
    linkedRequestId: '',
    menuItemId: '',
    quantity: '5',
    pickupTime: '',
    method: 'online',
    notes: '',
  });

  const loadData = async () => {
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'active' && statusFilter !== 'all') qs.set('status', statusFilter);
      if (orderTypeFilter !== 'all') qs.set('orderType', orderTypeFilter);
      const qStr = qs.toString() ? `?${qs.toString()}` : '';

      const [ordersRes, menuRes, cateringRes] = await Promise.all([
        api.get(`/canteen/orders${qStr}`),
        api.get('/canteen/menu?includeAll=true'),
        api.get('/canteen/catering/events').catch(() => ({ data: { events: [] } })),
      ]);

      const allOrders = ordersRes.data || [];
      setOrders(
        statusFilter === 'active'
          ? allOrders.filter((o) => !['Collected', 'Cancelled'].includes(o.status))
          : allOrders
      );
      setMenuItems(menuRes.data || []);
      if (menuRes.meta?.largeOrderPrepayThreshold) {
        setLargeThreshold(menuRes.meta.largeOrderPrepayThreshold);
      }
      const eventsList = cateringRes.data?.events || [];
      setApprovedEvents(eventsList);
      if (eventsList.length > 0 && !bulkForm.linkedRequestId) {
        setBulkForm((p) => ({ ...p, linkedRequestId: eventsList[0]._id }));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load canteen console');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, orderTypeFilter]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => loadData();
    socket.on('canteen:order-updated', refresh);
    return () => socket.off('canteen:order-updated', refresh);
  }, [socket, statusFilter, orderTypeFilter]);

  const handleAdvanceStatus = async (orderId, nextStatus) => {
    setBusyId(orderId);
    try {
      await api.patch(`/canteen/orders/${orderId}/status`, { status: nextStatus });
      toast.success(`Order moved to ${nextStatus}`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to update status');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPaid = async (orderId, payMethod = 'cash') => {
    setBusyId(orderId);
    try {
      await api.post(`/canteen/orders/${orderId}/pay`, { method: payMethod });
      toast.success(`Order marked paid (${payMethod})`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Could not confirm payment');
    } finally {
      setBusyId(null);
    }
  };

  const handleShowCounterQr = async (orderId) => {
    setBusyId(orderId);
    try {
      const res = await api.post(`/canteen/orders/${orderId}/qr-intent`, { provider: 'razorpay' });
      setStaffQrMap((prev) => ({
        ...prev,
        [orderId]: res.data?.qrIntent || res.data?.payment,
      }));
      toast.success('Order QR generated for counter scan');
    } catch (err) {
      toast.error(err.message || 'Could not generate QR');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualTxnConfirm = async (orderId) => {
    const txnRef = window.prompt(
      'Enter verified payment / UPI / bank receipt Transaction ID (never enter card numbers or UPI VPA):',
      'UTR20260001'
    );
    if (!txnRef || !txnRef.trim()) return;

    setBusyId(orderId);
    try {
      await api.post(`/canteen/orders/${orderId}/qr-confirm`, {
        manualFallback: true,
        transactionId: txnRef.trim(),
        method: 'online',
      });
      toast.success(`Confirmed via manual Transaction ID (${txnRef.trim()})`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Manual confirmation failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelOrder = async (orderId) => {
    const reason = window.prompt('Cancellation reason:', 'Out of ingredients / Staff cancel');
    if (reason === null) return;
    setBusyId(orderId);
    try {
      await api.post(`/canteen/orders/${orderId}/cancel`, { reason });
      toast.success('Order cancelled');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Could not cancel order');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefundOrder = async (orderId) => {
    const reason = window.prompt('Refund reason:', 'Canteen refund processed');
    if (reason === null) return;
    setBusyId(orderId);
    try {
      await api.post(`/canteen/orders/${orderId}/refund`, { reason });
      toast.success('Payment refunded');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Refund failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateMenuItem = async (e) => {
    e.preventDefault();
    if (!newItem.name.trim() || Number(newItem.price) <= 0) {
      toast.error('Provide valid item name and price');
      return;
    }
    setCreating(true);
    try {
      await api.post('/canteen/menu', {
        name: newItem.name.trim(),
        price: Number(newItem.price),
        category: newItem.category,
        stock: Number(newItem.stock) || 0,
        prepMinutes: Number(newItem.prepMinutes) || 10,
        description: newItem.description.trim(),
        availability: Number(newItem.stock) > 0,
      });
      toast.success(`Added '${newItem.name}' to menu`);
      setNewItem({
        name: '',
        price: '',
        category: 'snacks',
        stock: '20',
        prepMinutes: '10',
        description: '',
      });
      loadData();
    } catch (err) {
      toast.error(err.message || 'Could not add menu item');
    } finally {
      setCreating(false);
    }
  };

  const handleQuickStockUpdate = async (item, newStock, nextAvail) => {
    setBusyId(item._id);
    try {
      await api.put(`/canteen/menu/${item._id}`, {
        stock: Math.max(0, newStock),
        availability: nextAvail !== undefined ? nextAvail : newStock > 0,
      });
      toast.success(`Updated stock for ${item.name}`);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Could not update stock');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateBulkEventOrder = async (e) => {
    e.preventDefault();
    const chosenMenuId = bulkForm.menuItemId || menuItems.find((m) => m.availability && m.stock > 0)?._id;
    if (!bulkForm.linkedRequestId || !chosenMenuId) {
      toast.error('Select an approved event request and an available menu item');
      return;
    }
    setCreating(true);
    try {
      const res = await api.post('/canteen/catering/orders', {
        linkedRequestId: bulkForm.linkedRequestId,
        items: [{ menuItem: chosenMenuId, quantity: Math.max(1, Number(bulkForm.quantity) || 1) }],
        pickupTime: bulkForm.pickupTime || 'Event Schedule',
        method: bulkForm.method,
        notes: bulkForm.notes.trim(),
      });
      toast.success(`Bulk catering order ${res.data?.order?.token || ''} routed to queue!`);
      setTab('orders');
      setOrderTypeFilter('event_catering');
      loadData();
    } catch (err) {
      toast.error(err.message || 'Could not create bulk event catering order');
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <LoadingSpinner fullScreen />;

  const availableMenu = menuItems.filter((m) => m.availability && m.stock > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ChefHat className="w-6 h-6 text-brand-600" />
            Canteen Operations Console
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Process counter/kitchen queue, QR & manual Txn confirmations, bulk event catering, and live inventory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPermission(user, 'canteen.reports') && (
            <Link to="/canteen/reports">
              <Button variant="secondary" icon={BarChart3}>
                Daily Sales Split
              </Button>
            </Link>
          )}
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                tab === 'orders' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              Orders ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('catering')}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                tab === 'catering' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              Event Catering ({approvedEvents.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('menu')}
              className={`px-3 py-1.5 rounded-md text-sm font-medium ${
                tab === 'menu' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              Menu ({menuItems.length})
            </button>
          </div>
        </div>
      </div>

      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {['active', 'Placed', 'Accepted', 'Preparing', 'Ready', 'Collected', 'Cancelled', 'all'].map(
                (f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setStatusFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                      statusFilter === f
                        ? 'bg-brand-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {f}
                  </button>
                )
              )}
            </div>

            <div className="flex gap-1.5">
              {[
                { key: 'all', label: 'All Types' },
                { key: 'regular', label: 'Regular' },
                { key: 'event_catering', label: 'Event Catering' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setOrderTypeFilter(t.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium ${
                    orderTypeFilter === t.key
                      ? 'bg-amber-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {orders.length === 0 ? (
            <Card>
              <p className="text-center py-8 text-slate-500">No orders in this queue view.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const nextAction = NEXT_STATUS[order.status];
                const largeUnpaid = order.total >= largeThreshold && order.paymentStatus !== 'Paid';
                const counterQr = staffQrMap[order._id];

                return (
                  <Card key={order._id} className="space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-2.5 py-1 rounded bg-slate-900 text-white font-mono text-xs font-bold">
                          {order.token}
                        </span>
                        {order.orderType === 'event_catering' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-semibold">
                            <Sparkles className="w-3 h-3" /> Event: {order.eventTitle || order.linkedRequest?.title}
                          </span>
                        )}
                        <span className="font-semibold text-slate-900">
                          {order.user?.name || 'Customer'}
                        </span>
                        <span className="text-xs text-slate-500 capitalize">
                          ({order.user?.designation || order.user?.role || 'user'})
                        </span>
                        <span className="text-xs text-slate-500">
                          • Pickup: <strong>{order.pickupTime}</strong>
                        </span>
                        <span className="text-xs text-slate-400">
                          {order.createdAt ? format(new Date(order.createdAt), 'h:mm a') : ''}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-50 text-brand-700">
                          {order.status}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            order.paymentStatus === 'Paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : order.paymentStatus === 'Refunded'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {order.paymentStatus} ({order.paymentMethod})
                        </span>
                        <span className="font-bold text-slate-900">₹{order.total}</span>
                      </div>
                    </div>

                    <div className="text-sm text-slate-700">
                      {(order.items || []).map((i) => `${i.name} × ${i.quantity}`).join(' • ')}
                      {order.notes && <p className="text-xs text-slate-500 mt-1">Note: {order.notes}</p>}
                    </div>

                    {largeUnpaid && order.status !== 'Cancelled' && (
                      <div className="p-2 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>
                          Large order (₹{order.total} ≥ ₹{largeThreshold}): Mark paid via QR or counter receipt Txn ID before Moving to Preparing.
                        </span>
                      </div>
                    )}

                    {counterQr?.qrDataUrl && order.paymentStatus === 'Pending' && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-3">
                        <img src={counterQr.qrDataUrl} alt="Counter QR" className="w-24 h-24 rounded bg-white p-1" />
                        <div className="text-xs space-y-1">
                          <p className="font-semibold text-slate-800">
                            Counter QR Ready ({counterQr.provider}) — ₹{order.total}
                          </p>
                          <p className="font-mono text-slate-500">Intent: {counterQr.providerOrderId}</p>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {nextAction && (
                          <Button
                            size="sm"
                            variant="primary"
                            icon={CheckCircle2}
                            loading={busyId === order._id}
                            onClick={() => handleAdvanceStatus(order._id, nextAction.status)}
                          >
                            {nextAction.label}
                          </Button>
                        )}

                        {order.paymentStatus === 'Pending' && order.status !== 'Cancelled' && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={Banknote}
                              loading={busyId === order._id}
                              onClick={() => handleMarkPaid(order._id, 'cash')}
                            >
                              Mark Paid (Cash)
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={KeyRound}
                              loading={busyId === order._id}
                              onClick={() => handleManualTxnConfirm(order._id)}
                            >
                              Manual Txn ID Confirm
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={QrCode}
                              loading={busyId === order._id}
                              onClick={() => handleShowCounterQr(order._id)}
                            >
                              Counter QR
                            </Button>
                          </>
                        )}

                        {order.paymentStatus === 'Paid' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={RotateCcw}
                            loading={busyId === order._id}
                            onClick={() => handleRefundOrder(order._id)}
                          >
                            Refund
                          </Button>
                        )}

                        {!['Collected', 'Cancelled'].includes(order.status) && (
                          <Button
                            size="sm"
                            variant="danger"
                            icon={XCircle}
                            loading={busyId === order._id}
                            onClick={() => handleCancelOrder(order._id)}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>

                      {order.feedback?.rating && (
                        <span className="text-xs text-amber-700 bg-amber-50 px-2.5 py-1 rounded flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                          {order.feedback.rating}/5 {order.feedback.comment ? `— "${order.feedback.comment}"` : ''}
                        </span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'catering' && (
        <div className="space-y-6">
          <Card>
            <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              Raise Bulk Event Catering Order (Linked to Approved Event Request)
            </h2>
            {approvedEvents.length === 0 ? (
              <p className="text-sm text-slate-500">
                No approved student event requests found yet. Approved event requests with catering automatically appear here.
              </p>
            ) : (
              <form onSubmit={handleCreateBulkEventOrder} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <select
                  value={bulkForm.linkedRequestId}
                  onChange={(e) => setBulkForm((p) => ({ ...p, linkedRequestId: e.target.value }))}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  required
                >
                  {approvedEvents.map((ev) => (
                    <option key={ev._id} value={ev._id}>
                      {ev.requestId}: {ev.title}
                    </option>
                  ))}
                </select>
                <select
                  value={bulkForm.menuItemId || availableMenu[0]?._id || ''}
                  onChange={(e) => setBulkForm((p) => ({ ...p, menuItemId: e.target.value }))}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  required
                >
                  {availableMenu.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.name} (₹{m.price} • Stock {m.stock})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  placeholder="Bulk Quantity"
                  value={bulkForm.quantity}
                  onChange={(e) => setBulkForm((p) => ({ ...p, quantity: e.target.value }))}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
                  required
                />
                <input
                  type="text"
                  placeholder="Event Delivery Slot (e.g. 12:30 PM Main Auditorium)"
                  value={bulkForm.pickupTime}
                  onChange={(e) => setBulkForm((p) => ({ ...p, pickupTime: e.target.value }))}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
                />
                <select
                  value={bulkForm.method}
                  onChange={(e) => setBulkForm((p) => ({ ...p, method: e.target.value }))}
                  className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                >
                  <option value="online">Online / Department Settlement</option>
                  <option value="cash">Cash at Counter</option>
                </select>
                <Button type="submit" variant="primary" loading={creating}>
                  Create Linked Event Catering Order
                </Button>
              </form>
            )}
          </Card>
        </div>
      )}

      {tab === 'menu' && (
        <div className="space-y-6">
          <Card>
            <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Plus className="w-4 h-4 text-brand-600" />
              Add Menu Item
            </h2>
            <form onSubmit={handleCreateMenuItem} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <input
                type="text"
                placeholder="Item Name"
                value={newItem.name}
                onChange={(e) => setNewItem((p) => ({ ...p, name: e.target.value }))}
                className="lg:col-span-2 px-3 py-2 border border-slate-200 rounded-lg text-sm"
                required
              />
              <input
                type="number"
                min="1"
                placeholder="Price (₹)"
                value={newItem.price}
                onChange={(e) => setNewItem((p) => ({ ...p, price: e.target.value }))}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
                required
              />
              <select
                value={newItem.category}
                onChange={(e) => setNewItem((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white capitalize"
              >
                {MENU_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="0"
                placeholder="Initial Stock"
                value={newItem.stock}
                onChange={(e) => setNewItem((p) => ({ ...p, stock: e.target.value }))}
                className="px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
              <Button type="submit" variant="primary" loading={creating}>
                Add Item
              </Button>
              <input
                type="text"
                placeholder="Short description (optional)"
                value={newItem.description}
                onChange={(e) => setNewItem((p) => ({ ...p, description: e.target.value }))}
                className="sm:col-span-2 lg:col-span-6 px-3 py-2 border border-slate-200 rounded-lg text-sm"
              />
            </form>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {menuItems.map((item) => (
              <Card key={item._id} className="flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Utensils className="w-4 h-4 text-slate-400" />
                      <h3 className="font-semibold text-slate-900">{item.name}</h3>
                    </div>
                    <p className="text-xs text-slate-500 capitalize mt-0.5">
                      {item.category} • ₹{item.price}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-semibold ${
                      item.availability && item.stock > 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {item.stock <= 0 ? 'Sold Out (Hidden)' : item.availability ? `Stock: ${item.stock}` : 'Disabled'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyId === item._id}
                    onClick={() => handleQuickStockUpdate(item, item.stock + 10, true)}
                  >
                    +10 Stock
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyId === item._id}
                    onClick={() => handleQuickStockUpdate(item, 0, false)}
                  >
                    Mark Sold Out
                  </Button>
                  {item.stock > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === item._id}
                      onClick={() => handleQuickStockUpdate(item, item.stock, !item.availability)}
                    >
                      {item.availability ? 'Hide Temporarily' : 'Make Available'}
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default CanteenStaffConsolePage;
