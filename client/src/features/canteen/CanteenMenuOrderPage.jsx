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
  QrCode,
  RefreshCw,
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
  const [ordersRefreshKey, setOrdersRefreshKey] = useState(0);
  const [meta, setMeta] = useState({ maxUnpaidCashOrders: 2, largeOrderPrepayThreshold: 500 });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [selectQty, setSelectQty] = useState(1);

  const [cart, setCart] = useState({});
  const [pickupTime, setPickupTime] = useState(PICKUP_SLOTS[0]);
  const [method, setMethod] = useState('cash');
  const [notes, setNotes] = useState('');
  const [placedOrder, setPlacedOrder] = useState(null);
  const [approvedEvents, setApprovedEvents] = useState([]);
  const [linkedEventReqId, setLinkedEventReqId] = useState('');

  // Genuine Sandbox QR Checkout State (active in Your Cart ONLY; cleared cleanly on Place Order)
  const [qrProvider, setQrProvider] = useState('razorpay');
  const [checkoutQr, setCheckoutQr] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [sandboxConfirmed, setSandboxConfirmed] = useState(null);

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

  useEffect(() => {
    if (filteredItems.length === 0) {
      setSelectedItemId('');
      return;
    }
    if (!filteredItems.some((i) => i._id === selectedItemId)) {
      setSelectedItemId(filteredItems[0]._id);
      setSelectQty(1);
    }
  }, [filteredItems, selectedItemId]);

  const selectedItem = useMemo(
    () => filteredItems.find((i) => i._id === selectedItemId) || null,
    [filteredItems, selectedItemId]
  );

  const groupedMenuItems = useMemo(() => {
    const groups = {};
    for (const item of filteredItems) {
      const cat = item.category || 'other';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    }
    return groups;
  }, [filteredItems]);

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

  // Automatically generate a genuine Can Cafe Sandbox QR whenever Online (Sandbox QR) is selected with items in cart
  const generateCheckoutQr = async () => {
    if (method !== 'online' || cartEntries.length === 0) {
      setCheckoutQr(null);
      setSandboxConfirmed(null);
      return;
    }
    setQrLoading(true);
    setSandboxConfirmed(null);
    try {
      const res = await api.post('/canteen/checkout/qr-intent', {
        items: cartEntries.map(({ item, quantity }) => ({
          menuItem: item._id,
          quantity,
        })),
        provider: qrProvider,
      });
      setCheckoutQr(res.data || null);
    } catch (err) {
      toast.error(err.message || 'Could not generate Can Cafe Sandbox QR');
      setCheckoutQr(null);
    } finally {
      setQrLoading(false);
    }
  };

  useEffect(() => {
    if (method === 'online' && cartEntries.length > 0) {
      generateCheckoutQr();
    } else {
      setCheckoutQr(null);
      setSandboxConfirmed(null);
    }
  }, [method, cartTotal, qrProvider, cartEntries.length]);

  const handleConfirmSandboxCheckoutQr = async () => {
    if (!checkoutQr) return;
    setQrLoading(true);
    try {
      const res = await api.post('/canteen/checkout/qr-confirm', {
        provider: checkoutQr.provider,
        providerOrderId: checkoutQr.providerOrderId,
        amount: checkoutQr.amount,
        signature: checkoutQr.sandboxSignature || '',
      });
      setSandboxConfirmed(res.data);
      toast.success(`Can Cafe Sandbox QR paid (${res.data.transactionId}) — click Place Order to get your token.`);
    } catch (err) {
      toast.error(err.message || 'Sandbox QR verification failed');
    } finally {
      setQrLoading(false);
    }
  };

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

  const handleAddSelectedToCart = () => {
    if (!selectedItem) return;
    const qty = Math.max(1, Math.min(selectedItem.stock, Number(selectQty) || 1));
    updateCartQty(selectedItem, qty);
    toast.success(`Added ${qty} × ${selectedItem.name} to cart`);
    setSelectQty(1);
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (cartEntries.length === 0) {
      toast.error('Please select an item from the menu dropdown and add it to your cart');
      return;
    }

    if (method === 'online' && !sandboxConfirmed) {
      toast.error('Please click "Confirm Sandbox QR Payment" above first to authorize your Can Cafe QR payment.');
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
        payNow: method === 'online' && Boolean(sandboxConfirmed),
        transactionId: sandboxConfirmed?.transactionId || '',
        provider: sandboxConfirmed?.provider || 'sandbox',
        providerOrderId: sandboxConfirmed?.providerOrderId || '',
        providerPaymentId: sandboxConfirmed?.providerPaymentId || '',
        sandboxSignature: sandboxConfirmed?.sandboxSignature || '',
        confirmationSource: sandboxConfirmed?.confirmationSource || '',
        notes: notes.trim(),
      };

      const res = linkedEventReqId
        ? await api.post('/canteen/catering/orders', {
            ...payload,
            linkedRequestId: linkedEventReqId,
          })
        : await api.post('/canteen/orders', payload);

      const newOrder = res.data?.order || res.data;
      setPlacedOrder(newOrder);

      // Cleanly reset cart and clear active checkout QR state immediately upon placement
      setCheckoutQr(null);
      setSandboxConfirmed(null);
      setCart({});
      setNotes('');
      setLinkedEventReqId('');
      setActiveOrdersCount((c) => c + 1);
      setOrdersRefreshKey((k) => k + 1);
      toast.success(`Order placed! Pickup Token: ${newOrder?.token || ''}`);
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
            Order Food — Can Cafe (Campus Canteen)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Select items from the menu dropdown, scan/confirm Can Cafe Sandbox QR at checkout, and track active tokens below.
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
              Order Menu &amp; Cart
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                activeTab === 'orders' ? 'bg-white shadow text-slate-900' : 'text-slate-600'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              My Orders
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
          refreshKey={ordersRefreshKey}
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
                      Slot: {placedOrder.pickupTime} • Total: ₹{placedOrder.total} •{' '}
                      {placedOrder.paymentMethod === 'online' && placedOrder.paymentStatus === 'Paid'
                        ? 'Paid via Sandbox QR'
                        : `${placedOrder.paymentStatus} (${placedOrder.paymentMethod})`}
                    </p>
                  </div>
                </div>
                <Button variant="primary" size="sm" onClick={() => setActiveTab('orders')}>
                  View in My Orders
                </Button>
              </div>
            </Card>
          )}

          {/* Menu Dropdown Bar (Zero menu cards cluttering canvas) */}
          <Card>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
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
                    placeholder="Filter dishes by name..."
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="canteen-category-select" className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
                  Category Filter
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
                <label htmlFor="canteen-menu-dropdown" className="block text-[11px] font-semibold text-slate-500 uppercase mb-1">
                  Select Dish From Menu
                </label>
                <select
                  id="canteen-menu-dropdown"
                  aria-label="Menu Dropdown"
                  value={selectedItemId}
                  onChange={(e) => {
                    setSelectedItemId(e.target.value);
                    setSelectQty(1);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                >
                  {filteredItems.length === 0 ? (
                    <option value="">No matching dishes available</option>
                  ) : (
                    Object.entries(groupedMenuItems).map(([cat, catItems]) => (
                      <optgroup key={cat} label={cat.charAt(0).toUpperCase() + cat.slice(1)}>
                        {catItems.map((item) => (
                          <option key={item._id} value={item._id}>
                            {item.name} — ₹{item.price} (~{item.prepMinutes || 10}m • {item.stock} left)
                          </option>
                        ))}
                      </optgroup>
                    ))
                  )}
                </select>
              </div>
            </div>
          </Card>

          {/* Clean Canvas: Left = Selected Dish Controls, Right = Your Cart & Can Cafe Sandbox QR Checkout */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <Card>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3">
                <UtensilsCrossed className="w-4 h-4 text-brand-600" />
                Selected Menu Item
              </h2>

              {!selectedItem ? (
                <div className="text-center py-8 text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  No available items match your current filter. Try selecting All Categories above.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-block px-2 py-0.5 text-[11px] font-semibold capitalize rounded bg-slate-100 text-slate-600 mb-1.5">
                        {selectedItem.category}
                      </span>
                      <h3 className="text-xl font-bold text-slate-900">{selectedItem.name}</h3>
                    </div>
                    <span className="text-2xl font-extrabold text-brand-700">₹{selectedItem.price}</span>
                  </div>

                  {selectedItem.description && (
                    <p className="text-sm text-slate-600">{selectedItem.description}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 bg-slate-50 px-3 py-2 rounded-lg">
                    <span className="font-semibold text-emerald-700">{selectedItem.stock} in stock</span>
                    <span>•</span>
                    <span>Prep time: ~{selectedItem.prepMinutes || 10} mins</span>
                    {cart[selectedItem._id] > 0 && (
                      <>
                        <span>•</span>
                        <span className="font-semibold text-brand-700">
                          {cart[selectedItem._id]} in cart
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <div className="flex items-center gap-2 bg-slate-100 rounded-lg px-2 py-1.5 border border-slate-200">
                      <button
                        type="button"
                        onClick={() => setSelectQty((q) => Math.max(1, q - 1))}
                        className="p-1 text-slate-700 hover:bg-white rounded"
                        aria-label="Decrease selected quantity"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="text-sm font-bold text-slate-900 min-w-[24px] text-center">
                        {selectQty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectQty((q) => Math.min(selectedItem.stock, q + 1))}
                        className="p-1 text-slate-700 hover:bg-white rounded"
                        aria-label="Increase selected quantity"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <Button
                      type="button"
                      variant="primary"
                      icon={Plus}
                      onClick={handleAddSelectedToCart}
                    >
                      Add to Cart (₹{selectedItem.price * selectQty})
                    </Button>
                  </div>
                </div>
              )}
            </Card>

            {/* Your Cart & Can Cafe Sandbox QR Checkout */}
            <Card>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-4">
                <ShoppingBag className="w-5 h-5 text-brand-600" />
                Your Cart ({cartEntries.reduce((s, e) => s + e.quantity, 0)})
              </h2>

              {cartEntries.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  Pick a dish from the dropdown above and click Add to Cart.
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
                        Online (Sandbox QR)
                      </button>
                    </div>

                    {method === 'cash' && (
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        Limit: Max {meta.maxUnpaidCashOrders} active unpaid cash orders per user.
                      </p>
                    )}

                    {/* Genuine Can Cafe Sandbox QR generated inside Your Cart checkout ONLY */}
                    {method === 'online' && (
                      <div className="mt-3 p-4 rounded-xl border border-brand-200 bg-brand-50/40 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-700">
                              Merchant: {checkoutQr?.merchantName || 'Can Cafe'}
                            </span>
                            <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                              <QrCode className="w-4 h-4 text-brand-600" />
                              Online (Sandbox QR) — ₹{cartTotal}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              value={qrProvider}
                              onChange={(e) => setQrProvider(e.target.value)}
                              className="px-2 py-1 border border-slate-200 rounded text-xs bg-white"
                              aria-label="Sandbox Payment Adapter"
                            >
                              <option value="razorpay">Razorpay Sandbox</option>
                              <option value="cashfree">Cashfree Sandbox</option>
                            </select>
                            <button
                              type="button"
                              onClick={generateCheckoutQr}
                              title="Regenerate Sandbox QR"
                              className="p-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${qrLoading ? 'animate-spin' : ''}`} />
                            </button>
                          </div>
                        </div>

                        {qrLoading && !checkoutQr ? (
                          <div className="py-6 text-center text-xs text-slate-500">
                            Generating genuine Can Cafe Sandbox QR code...
                          </div>
                        ) : checkoutQr?.qrDataUrl ? (
                          <div className="flex flex-col sm:flex-row items-center gap-4">
                            <img
                              src={checkoutQr.qrDataUrl}
                              alt={`Can Cafe Sandbox QR Code for ₹${checkoutQr.amount}`}
                              className="w-36 h-36 rounded-lg border border-slate-200 bg-white p-1.5 shadow-sm shrink-0"
                            />
                            <div className="flex-1 space-y-2 text-xs">
                              <p className="font-semibold text-slate-900">
                                Payee: Can Cafe ({String(checkoutQr.provider).toUpperCase()} Sandbox)
                              </p>
                              <p className="font-mono text-[11px] text-slate-600 break-all">
                                Ref: {checkoutQr.providerOrderId}
                              </p>
                              <p className="text-slate-500">
                                Genuine scannable sandbox UPI QR URI for ₹{checkoutQr.amount}. No raw card or UPI credentials are saved in DB.
                              </p>

                              {sandboxConfirmed ? (
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Paid via Sandbox QR ({sandboxConfirmed.transactionId})
                                </div>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="primary"
                                  icon={CheckCircle2}
                                  loading={qrLoading}
                                  onClick={handleConfirmSandboxCheckoutQr}
                                >
                                  Confirm Sandbox QR Payment
                                </Button>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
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

                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    loading={submitting}
                    disabled={method === 'online' && !sandboxConfirmed}
                  >
                    {method === 'online'
                      ? sandboxConfirmed
                        ? `Place Paid Order • ₹${cartTotal}`
                        : 'Confirm Sandbox QR Above to Place Order'
                      : `Place Order • ₹${cartTotal}`}
                  </Button>
                </form>
              )}
            </Card>
          </div>

          {/* Clean My Orders Section Below Checkout (Zero QR Codes Rendered Here) */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-brand-600" />
                My Orders
              </h2>
              <span className="text-xs text-slate-500">
                Live pickup token, order progress &amp; payment badge
              </span>
            </div>
            <MyCanteenOrdersPage
              embedded
              refreshKey={ordersRefreshKey}
              onOrdersLoaded={(list) =>
                setActiveOrdersCount(
                  (list || []).filter((o) =>
                    ['Placed', 'Accepted', 'Preparing', 'Ready'].includes(o.status)
                  ).length
                )
              }
            />
          </div>
        </>
      )}
    </div>
  );
};

export default CanteenMenuOrderPage;
