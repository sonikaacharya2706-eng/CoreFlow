import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useSocket } from '../../hooks/useSocket';

const NEXT_STATUS = {
  Placed: { status: 'Accepted', label: 'Accept Order' },
  Accepted: { status: 'Preparing', label: 'Start Preparing' },
  Preparing: { status: 'Ready', label: 'Mark Ready' },
  Ready: { status: 'Collected', label: 'Mark Collected' },
};

const MENU_CATEGORIES = ['breakfast', 'lunch', 'snacks', 'beverages', 'meals', 'desserts'];

const CanteenStaffConsolePage = () => {
  const socket = useSocket();
  const [tab, setTab] = useState('orders');
  const [statusFilter, setStatusFilter] = useState('active');
  const [orders, setOrders] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [largeThreshold, setLargeThreshold] = useState(500);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const [newItem, setNewItem] = useState({
    name: '',
    price: '',
    category: 'snacks',
    stock: '20',
    prepMinutes: '10',
    description: '',
  });
  const [creating, setCreating] = useState(false);

  const loadData = async () => {
    try {
      const [ordersRes, menuRes] = await Promise.all([
        api.get(`/canteen/orders${statusFilter !== 'active' && statusFilter !== 'all' ? `?status=${statusFilter}` : ''}`),
        api.get('/canteen/menu?includeAll=true'),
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
    } catch (err) {
      toast.error(err.message || 'Failed to load canteen console');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  useEffect(() => {
    if (!socket) return undefined;
    const refresh = () => loadData();
    socket.on('canteen:order-updated', refresh);
    return () => socket.off('canteen:order-updated', refresh);
  }, [socket, statusFilter]);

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

  if (loading) return <LoadingSpinner fullScreen />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ChefHat className="w-6 h-6 text-brand-600" />
            Canteen Operations Console
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Process counter & kitchen queue (oldest first), confirm cash payments, issue refunds, and manage live stock.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`px-3 py-1.5 rounded-md text-sm font-medium ${
              tab === 'orders' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
            }`}
          >
            Orders Queue ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('menu')}
            className={`px-3 py-1.5 rounded-md text-sm font-medium ${
              tab === 'menu' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
            }`}
          >
            Menu & Stock ({menuItems.length})
          </button>
        </div>
      </div>

      {tab === 'orders' ? (
        <div className="space-y-4">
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

          {orders.length === 0 ? (
            <Card>
              <p className="text-center py-8 text-slate-500">No orders in this queue view.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const nextAction = NEXT_STATUS[order.status];
                const largeUnpaid = order.total >= largeThreshold && order.paymentStatus !== 'Paid';

                return (
                  <Card key={order._id} className="space-y-3">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-2.5 py-1 rounded bg-slate-900 text-white font-mono text-xs font-bold">
                          {order.token}
                        </span>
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
                          Large order (₹{order.total} ≥ ₹{largeThreshold}): Mark paid before moving to Preparing.
                        </span>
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
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={Banknote}
                            loading={busyId === order._id}
                            onClick={() => handleMarkPaid(order._id, 'cash')}
                          >
                            Mark Paid (Cash)
                          </Button>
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
      ) : (
        <div className="space-y-6">
          {/* Add New Menu Item */}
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

          {/* Existing Items & Stock */}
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
