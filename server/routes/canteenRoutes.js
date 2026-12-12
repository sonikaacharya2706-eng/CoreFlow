import express from 'express';
import { body } from 'express-validator';
import {
  getMenu,
  createMenuItem,
  updateMenuItem,
  placeOrder,
  getMyOrders,
  getCanteenOrdersQueue,
  updateOrderStatus,
  markOrderPaid,
  cancelOrder,
  refundOrderPayment,
  submitOrderFeedback,
  createCheckoutQrIntent,
  confirmCheckoutQrPayment,
  createOrderQrIntent,
  confirmOrderQrPayment,
  getApprovedCateringEvents,
  placeBulkEventCateringOrder,
  getDailySalesReport,
} from '../controllers/canteenController.js';
import { MENU_CATEGORIES } from '../models/MenuItem.js';
import { ORDER_STATUSES } from '../models/CanteenOrder.js';
import { protect } from '../middleware/auth.js';
import { authorizePermission } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.use(protect);

router
  .route('/menu')
  .get(authorizePermission('canteen.browse'), getMenu)
  .post(
    authorizePermission('canteen.manage'),
    [
      body('name').trim().notEmpty().withMessage('Item name is required'),
      body('price').isFloat({ min: 0 }).withMessage('Valid price >= 0 is required'),
      body('category').isIn(MENU_CATEGORIES).withMessage('Valid category is required'),
      body('stock').isInt({ min: 0 }).withMessage('Stock >= 0 is required'),
      validate,
    ],
    createMenuItem
  );

router.put('/menu/:id', authorizePermission('canteen.manage'), updateMenuItem);

router.get('/orders/mine', authorizePermission('canteen.order'), getMyOrders);

router
  .route('/orders')
  .get(authorizePermission('canteen.manage'), getCanteenOrdersQueue)
  .post(
    authorizePermission('canteen.order'),
    [
      body('items').isArray({ min: 1 }).withMessage('Order must include at least one item'),
      body('pickupTime').trim().notEmpty().withMessage('Pickup time slot is required'),
      validate,
    ],
    placeOrder
  );

router.patch(
  '/orders/:id/status',
  authorizePermission('canteen.manage'),
  [
    body('status').isIn(ORDER_STATUSES).withMessage('Valid order status is required'),
    validate,
  ],
  updateOrderStatus
);

router.post('/checkout/qr-intent', authorizePermission('canteen.order'), createCheckoutQrIntent);
router.post('/checkout/qr-confirm', authorizePermission('canteen.order'), confirmCheckoutQrPayment);

router.post('/orders/:id/pay', authorizePermission('canteen.order', 'canteen.manage'), markOrderPaid);
router.post('/orders/:id/qr-intent', authorizePermission('canteen.order', 'canteen.manage'), createOrderQrIntent);
router.post('/orders/:id/qr-confirm', authorizePermission('canteen.order', 'canteen.manage'), confirmOrderQrPayment);
router.post('/orders/:id/cancel', authorizePermission('canteen.order', 'canteen.manage'), cancelOrder);
router.post('/orders/:id/refund', authorizePermission('canteen.manage'), refundOrderPayment);
router.post(
  '/orders/:id/feedback',
  authorizePermission('canteen.order'),
  [body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'), validate],
  submitOrderFeedback
);

// Bulk Event Catering & Daily Sales Breakdown
router.get('/catering/events', authorizePermission('canteen.order', 'canteen.manage'), getApprovedCateringEvents);
router.post(
  '/catering/orders',
  authorizePermission('canteen.order', 'canteen.manage'),
  [
    body('linkedRequestId').trim().notEmpty().withMessage('Approved event request ID is required'),
    body('items').isArray({ min: 1 }).withMessage('Catering items cannot be empty'),
    validate,
  ],
  placeBulkEventCateringOrder
);
router.get('/reports/daily-sales', authorizePermission('canteen.reports'), getDailySalesReport);

export default router;
