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

/**
 * Deterministic visual Dummy/Mock QR SVG matrix for offline/demo online payments.
 * Stores no external gateway secrets, card numbers, or customer UPI credentials.
 */
const DummyQrCodeSvg = ({ seedText = 'CANTEEN-DEMO', size = 148 }) => {
  const dim = 21;
  const cells = [];

  const isFinder = (r, c) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= dim - 7;
    const inBottomLeft = r >= dim - 7 && c < 7;
    if (!inTopLeft && !inTopRight && !inBottomLeft) return null;
    const lr = r < 7 ? r : r - (dim - 7);
    const lc = c < 7 ? c : c - (dim - 7);
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };

  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      const finderBit = isFinder(r, c);
      let filled = false;
      if (finderBit !== null) {
        filled = finderBit;
      } else {
        const bitSeed = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
        filled = (bitSeed & 1) === 1;
      }
      if (filled) {
        cells.push(<rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0f172a" />);
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`-1 -1 ${dim + 2} ${dim + 2}`}
      className="rounded-lg border border-slate-200 bg-white shadow-sm shrink-0"
      role="img"
      aria-label={`Mock payment QR code for ${seedText}`}
    >
      <rect x={-1} y={-1} width={dim + 2} height={dim + 2} fill="#ffffff" />
      {cells}
    </svg>
  );
};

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
  const [selectedItemId, setSelectedItemId] = useState('');
  const [selectQty, setSelectQty] = useState(1);

  const [cart, setCart] = useState({});
  const [pickupTime, setPickupTime] = useState(PICKUP_SLOTS[0]);
  const [method, setMethod] = useState('cash');
  const [mockQrPaid, setMockQrPaid] = useState(false);
  const [notes, setNotes] = useState('');
  const [placedOrder, setPlacedOrder] = useState(null);
  const [placedOrderQr, setPlacedOrderQr] = useState(null);
  const [approvedEvents, setApprovedEvents] = useState([]);
  const [linkedEventReqId, setLinkedEventReqId] = useState('');

  const fetchMenu = async () => {
    try {
      const [menuRes, evRes, mineRes] = await Promise.all([
        api.get('/canteen/menu'),
        api.get('/canteen/catering/events').catch(() => ({ data: { events: [] } })),
        api.get('/canteen/orders/mine').catch(() => ({ data: [] })),
      ]);
      const list = menuRes.data || [];
      setItems(list);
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

  // Keep selected dropdown item valid across category/search filters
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

  const mockCheckoutRef = useMemo(() => {
    const itemCount = cartEntries.reduce((s, e) => s + e.quantity, 0);
    return `DEMO-UPI-${cartTotal}-${itemCount || 0}`;
  }, [cartTotal, cartEntries]);

  // Reset simulated online approval if cart total changes
  useEffect(() => {
    setMockQrPaid(false);
  }, [cartTotal, method]);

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

    setSubmitting(true);
    try {
      const payload = {
        items: cartEntries.map(({ item, quantity }) => ({
          menuItem: item._id,
          quantity,
        })),
        pickupTime,
        method,
        payNow: method === 'online' ? mockQrPaid : false,
        transactionId: method === 'online' && mockQrPaid ? mockCheckoutRef : '',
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
      setPlacedOrderQr(null);

      // If Online was chosen without clicking Simulate first, fetch the backend QR intent automatically
      if (method === 'online' && !mockQrPaid && newOrder?._id) {
        try {
          const qrRes = await api.post(`/canteen/orders/${newOrder._id}/qr-intent`, {
            provider: 'razorpay',
          });
          setPlacedOrderQr(qrRes.data?.qrIntent || null);
        } catch {
          // Non-blocking: user can also generate/pay in My Orders tab
        }
      }

      setCart({});
      setNotes('');
      setLinkedEventReqId('');
      setMockQrPaid(false);
      setActiveOrdersCount((c) => c + 1);
      toast.success(`Order placed! Pickup Token: ${newOrder?.token || ''}`);
      fetchMenu();
    } catch (err) {
      toast.error(err.message || 'Could not place canteen order');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPendingPlacedQr = async () => {
    if (!placedOrder?._id) return;
    setSubmitting(true);
    try {
      let sig = placedOrderQr?.sandboxSignature || '';
      if (!sig) {
        const qrRes = await api.post(`/canteen/orders/${placedOrder._id}/qr-intent`, {
          provider: 'razorpay',
        });
        sig = qrRes.data?.qrIntent?.sandboxSignature || '';
      }
      const confirmRes = await api.post(`/canteen/orders/${placedOrder._id}/qr-confirm`, {
        signature: sig,
      });
      setPlacedOrder(confirmRes.data?.order || { ...placedOrder, paymentStatus: 'Paid' });
      setPlacedOrderQr(null);
      toast.success(`Mock QR Payment confirmed for ${placedOrder.token}!`);
      fetchMenu();
    } catch (err) {
      toast.error(err.message || 'Could not confirm mock QR payment');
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
            Select items from the menu dropdown, review your cart &amp; dummy QR checkout, and track active tokens.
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
              My Orders &amp; Tracker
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
            <Card className="border-emerald-200 bg-emerald-50/70 space-y-3">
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

              {placedOrder.paymentMethod === 'online' && placedOrder.paymentStatus === 'Pending' && (
                <div className="p-3 rounded-lg bg-white border border-emerald-200 flex flex-col sm:flex-row items-center gap-4">
                  {placedOrderQr?.qrDataUrl ? (
                    <img
                      src={placedOrderQr.qrDataUrl}
                      alt={`QR for ${placedOrder.token}`}
                      className="w-28 h-28 rounded border border-slate-200"
                    />
                  ) : (
                    <DummyQrCodeSvg seedText={`${placedOrder.token}|${placedOrder.total}`} size={112} />
                  )}
                  <div className="flex-1 text-xs space-y-1.5">
                    <p className="font-bold text-slate-900">
                      Pending Mock Online QR — ₹{placedOrder.total}
                    </p>
                    <p className="font-mono text-slate-500">
                      Ref: {placedOrderQr?.providerOrderId || `DEMO-UPI-${placedOrder.token}`}
                    </p>
                    <Button
                      size="sm"
                      variant="primary"
                      icon={QrCode}
                      loading={submitting}
                      onClick={handleConfirmPendingPlacedQr}
                    >
                      Confirm Mock QR Payment (Demo)
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Menu Only in Control Dropdown Bar (No Menu Cards Grid on Canvas) */}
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

          {/* Clean Canvas: Left = Selected Item Action Panel, Right = Cart & Dummy QR Checkout */}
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

            {/* Cart, Pickup Slot & Mock QR Payment Checkout */}
            <Card>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-4">
                <ShoppingBag className="w-5 h-5 text-brand-600" />
                Your Cart ({cartEntries.reduce((s, e) => s + e.quantity, 0)})
              </h2>

              {cartEntries.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  Pick a dish from the dropdown on the left bar and click Add to Cart.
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
                        Online (Mock QR)
                      </button>
                    </div>

                    {method === 'cash' && (
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        Limit: Max {meta.maxUnpaidCashOrders} active unpaid cash orders per user.
                      </p>
                    )}

                    {method === 'online' && (
                      <div className="mt-3 p-3.5 rounded-xl border border-brand-200 bg-brand-50/40 space-y-3">
                        <div className="flex flex-col sm:flex-row items-center gap-4">
                          <DummyQrCodeSvg seedText={mockCheckoutRef} size={132} />
                          <div className="flex-1 space-y-1.5 text-xs">
                            <p className="font-bold text-slate-900 flex items-center gap-1.5">
                              <QrCode className="w-4 h-4 text-brand-600" />
                              Mock Demo QR Code — ₹{cartTotal}
                            </p>
                            <p className="font-mono text-[11px] text-slate-600">
                              Ref: {mockCheckoutRef}
                            </p>
                            <p className="text-slate-500">
                              Simulated QR payment for demo use. No real UPI or card credentials are entered or stored.
                            </p>

                            {mockQrPaid ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Mock QR Payment Simulated (Paid)
                              </span>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                icon={CheckCircle2}
                                onClick={() => {
                                  setMockQrPaid(true);
                                  toast.success('Mock QR payment verified! Click Place Paid Order to generate token.');
                                }}
                              >
                                Simulate Payment Success (Demo)
                              </Button>
                            )}
                          </div>
                        </div>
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

                  <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                    {method === 'online' && mockQrPaid
                      ? `Place Paid Order • ₹${cartTotal}`
                      : `Place Order • ₹${cartTotal}`}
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
