import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Clock,
  CreditCard,
  Banknote,
  Search,
  UtensilsCrossed,
  CheckCircle2,
  AlertCircle,
  ClipboardList,
  Sparkles,
} from 'lucide-react';
import api from '../../api/axios';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useAuthStore } from '../../store/authStore';
import { hasPermission } from '../../app/permissions';
import MyCanteenOrdersPage from './MyCanteenOrdersPage';

const CATEGORIES = ['all', 'breakfast', 'lunch', 'snacks', 'beverages', 'meals', 'desserts'];
const PICKUP_SLOTS = [
  'ASAP (10-15 mins)',
  '10:30 AM - 10:45 AM',
  '12:30 PM - 12:45 PM',
  '01:00 PM - 01:15 PM',
  '03:30 PM - 03:45 PM',
  '04:30 PM - 04:45 PM',
];

const CanteenMenuOrderPage = ({ initialTab = 'menu' }) => {
  const user = useAuthStore((s) => s.user);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [items, setItems] = useState([]);
  const [activeOrdersCount, setActiveOrdersCount] = useState(0);
  const [meta, setMeta] = useState({ maxUnpaidCashOrders: 2, largeOrderPrepayThreshold: 500 });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState({});
  const [pickupTime, setPickupTime] = useState(PICKUP_SLOTS[0]);
  const [method, setMethod] = useState('cash');
  const [payNow, setPayNow] = useState(true);
  const [notes, setNotes] = useState('');
  const [placedOrder, setPlacedOrder] = useState(null);
  const [approvedEvents, setApprovedEvents] = useState([]);
  const [linkedEventReqId, setLinkedEventReqId] = useState('');

  const fetchMenu = async () => {
    try {
      const [menuRes, evRes, mineRes] = await Promise.all([
        api.get('/canteen/menu'),
        api.get('/canteen/catering/events').catch(() => ({ data: { events: [] } })),
        api.get('/canteen/orders/mine').catch(() => ({ data: [] })),
      ]);
      setItems(menuRes.data || []);
      if (menuRes.meta) setMeta(menuRes.meta);
      setApprovedEvents(evRes.data?.events || []);
      const activeCnt = (mineRes.data || []).filter((o) =>
        ['Placed', 'Accepted', 'Preparing', 'Ready'].includes(o.status)
      ).length;
      setActiveOrdersCount(activeCnt);
    } catch (err) {
      toast.error(err.message || 'Failed to load canteen menu');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    fetchMenu();
  }, []);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      const matchesCat = category === 'all' || item.category === category;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.name?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [items, category, search]);

  const cartEntries = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([menuId, qty]) => {
        const item = items.find((i) => i._id === menuId);
        return item ? { item, quantity: qty, subtotal: item.price * qty } : null;
      })
      .filter(Boolean);
  }, [cart, items]);

  const cartTotal = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.subtotal, 0),
    [cartEntries]
  );

  const updateCartQty = (item, delta) => {
    setCart((prev) => {
      const current = prev[item._id] || 0;
      const next = Math.max(0, Math.min(item.stock, current + delta));
      if (current + delta > item.stock) {
        toast.error(`Only ${item.stock} ${item.name} left in stock`);
      }
      if (next === 0) {
        const copy = { ...prev };
        delete copy[item._id];
        return copy;
      }
      return { ...prev, [item._id]: next };
    });
  };

  const groupedQuickItems = useMemo(() => {
    const groups = {};
    for (const item of filteredItems) {
      const cat = item.category || 'other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    }
    return groups;
  }, [filteredItems]);

  const handleQuickDropdownAdd = (menuId) => {
    if (!menuId) return;
    const item = items.find((i) => i._id === menuId);
    if (!item) return;
    updateCartQty(item, 1);
    toast.success(`Added ${item.name} to cart`);
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cartEntries.length === 0) {
      toast.error('Please add at least one item to your cart');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        items: cartEntries.map(({ item, quantity }) => ({
          menuItem: item._id,
          quantity,
        })),
        pickupTime,
        method,
        payNow: method === 'online' ? payNow : false,
        notes: notes.trim(),
      };

      const res = linkedEventReqId
        ? await api.post('/canteen/catering/orders', {
            ...payload,
            linkedRequestId: linkedEventReqId,
          })
        : await api.post('/canteen/orders', payload);
      setPlacedOrder(res.data?.order || res.data);
      setCart({});
      setNotes('');
      setLinkedEventReqId('');
      setActiveOrdersCount((c) => c + 1);
      toast.success(`Order placed! Pickup Token: ${res.data?.order?.token || ''}`);
      fetchMenu();
    } catch (err) {
      toast.error(err.message || 'Could not place canteen order');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingSpinner fullScreen />;

  const requiresPrepay = cartTotal >= meta.largeOrderPrepayThreshold;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <UtensilsCrossed className="w-6 h-6 text-brand-600" />
            Order Food — Campus Canteen
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Menu, cart, pickup slot selection, live token tracker, QR checkout, and personal order history in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('menu')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                activeTab === 'menu' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              Menu & Cart
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                activeTab === 'orders' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              My Orders & Tracker
              {activeOrdersCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-brand-600 text-white text-[10px]">
                  {activeOrdersCount}
                </span>
              )}
            </button>
          </div>
          {hasPermission(user, 'canteen.manage') && (
            <Link to="/canteen/manage">
              <Button variant="primary" size="sm">Canteen Console</Button>
            </Link>
          )}
        </div>
      </div>

      {activeTab === 'orders' ? (
        <MyCanteenOrdersPage
          embedded
          onBrowseMenu={() => setActiveTab('menu')}
          onOrdersLoaded={(list) =>
            setActiveOrdersCount(
              (list || []).filter((o) =>
                ['Placed', 'Accepted', 'Preparing', 'Ready'].includes(o.status)
              ).length
            )
          }
        />
      ) : (
        <>
          {placedOrder && (
            <Card className="border-emerald-200 bg-emerald-50/70">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-base font-bold text-emerald-950">
                      Order Confirmed — Pickup Token: <span className="font-mono text-lg">{placedOrder.token}</span>
                    </h2>
                    <p className="text-sm text-emerald-800 mt-0.5">
                      Slot: {placedOrder.pickupTime} • Total: ₹{placedOrder.total} • Payment: {placedOrder.paymentStatus} ({placedOrder.paymentMethod})
                    </p>
                  </div>
                </div>
                <Button variant="primary" size="sm" onClick={() => setActiveTab('orders')}>
                  Track Token in My Orders
                </Button>
              </div>
            </Card>
          )}

      {/* Search, Category Dropdown & Quick Menu Item Dropdown */}
      <Card>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative">
            <label htmlFor="canteen-search" className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Search Menu
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="canteen-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search dosa, thali, coffee..."
                className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="canteen-category-select" className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Category
            </label>
            <select
              id="canteen-category-select"
              aria-label="Category Filter"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white capitalize focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === 'all' ? 'All Categories' : cat.charAt(0).toUpperCase() + cat.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="canteen-quick-menu" className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
              Quick Menu Add
            </label>
            <select
              id="canteen-quick-menu"
              aria-label="Quick Menu Item"
              value=""
              onChange={(e) => handleQuickDropdownAdd(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">Select a menu item to add...</option>
              {Object.entries(groupedQuickItems).map(([cat, catItems]) => (
                <optgroup key={cat} label={cat.charAt(0).toUpperCase() + cat.slice(1)}>
                  {catItems.map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.name} — ₹{item.price} (~{item.prepMinutes || 10}m • {item.stock} left)
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Menu Grid */}
        <div className="lg:col-span-2">
          {filteredItems.length === 0 ? (
            <Card>
              <div className="text-center py-10">
                <UtensilsCrossed className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-slate-600 font-medium">No available items match your filter.</p>
                <p className="text-xs text-slate-400 mt-1">
                  Items with zero remaining stock are hidden automatically.
                </p>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredItems.map((item) => {
                const qty = cart[item._id] || 0;
                return (
                  <Card key={item._id} className="flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="inline-block px-2 py-0.5 text-[11px] font-medium capitalize rounded bg-slate-100 text-slate-600 mb-1.5">
                            {item.category}
                          </span>
                          <h3 className="font-semibold text-slate-900">{item.name}</h3>
                        </div>
                        <span className="text-lg font-bold text-slate-900">₹{item.price}</span>
                      </div>

                      {item.description && (
                        <p className="text-xs text-slate-500 mt-1.5">{item.description}</p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="text-xs text-slate-500">
                        <span className="font-medium text-emerald-700">{item.stock} in stock</span>
                        <span className="mx-1.5">•</span>
                        <span>~{item.prepMinutes || 10}m</span>
                      </div>

                      {qty === 0 ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={Plus}
                          onClick={() => updateCartQty(item, 1)}
                        >
                          Add
                        </Button>
                      ) : (
                        <div className="flex items-center gap-2 bg-brand-50 rounded-lg px-2 py-1 border border-brand-200">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item, -1)}
                            className="p-0.5 text-brand-700 hover:bg-brand-100 rounded"
                            aria-label={`Remove one ${item.name}`}
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-sm font-bold text-brand-900 min-w-[20px] text-center">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item, 1)}
                            className="p-0.5 text-brand-700 hover:bg-brand-100 rounded"
                            aria-label={`Add one more ${item.name}`}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        {/* Cart & Checkout Sidebar */}
        <Card className="sticky top-4">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-4">
            <ShoppingBag className="w-5 h-5 text-brand-600" />
            Your Cart ({cartEntries.reduce((s, e) => s + e.quantity, 0)})
          </h2>

          {cartEntries.length === 0 ? (
            <div className="text-center py-8 text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
              Select dishes from the menu to start your pre-order.
            </div>
          ) : (
            <form onSubmit={handlePlaceOrder} className="space-y-4">
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {cartEntries.map(({ item, quantity, subtotal }) => (
                  <div
                    key={item._id}
                    className="flex items-center justify-between gap-2 text-sm pb-2 border-b border-slate-100"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900 truncate">{item.name}</p>
                      <p className="text-xs text-slate-500">
                        ₹{item.price} × {quantity} = ₹{subtotal}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item, -1)}
                        className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item, 1)}
                        className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item, -quantity)}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between text-base font-bold text-slate-900 pt-1">
                <span>Total Payable</span>
                <span>₹{cartTotal}</span>
              </div>

              {requiresPrepay && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Large order (₹{meta.largeOrderPrepayThreshold}+): Payment must be completed before kitchen starts preparing.
                  </span>
                </div>
              )}

              {approvedEvents.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-amber-800 mb-1 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Link to Approved Event Catering (Optional)
                  </label>
                  <select
                    value={linkedEventReqId}
                    onChange={(e) => setLinkedEventReqId(e.target.value)}
                    className="w-full px-3 py-2 border border-amber-200 rounded-lg text-sm bg-amber-50/40 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    <option value="">Regular Canteen Order (Personal)</option>
                    {approvedEvents.map((ev) => (
                      <option key={ev._id} value={ev._id}>
                        {ev.requestId}: {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Pickup Time Slot
                </label>
                <select
                  value={pickupTime}
                  onChange={(e) => setPickupTime(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {PICKUP_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMethod('cash')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      method === 'cash'
                        ? 'bg-brand-50 border-brand-600 text-brand-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    Cash (Counter)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('online')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                      method === 'online'
                        ? 'bg-brand-50 border-brand-600 text-brand-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    Online
                  </button>
                </div>

                {method === 'cash' && (
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Limit: Max {meta.maxUnpaidCashOrders} active unpaid cash orders per user.
                  </p>
                )}

                {method === 'online' && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={payNow}
                      onChange={(e) => setPayNow(e.target.checked)}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    />
                    Complete online payment immediately
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cooking Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={250}
                  placeholder="Less spicy, extra chutney..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                Place Order • ₹{cartTotal}
              </Button>
            </form>
          )}
        </Card>
      </div>
        </>
      )}
    </div>
  );
};

export default CanteenMenuOrderPage;
