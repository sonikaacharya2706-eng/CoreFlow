import express from 'express';
import { body } from 'express-validator';
import {
  register,
  login,
  googleAuth,
  getGoogleConfig,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  demoSwitchRole,
} from '../controllers/authController.js';
import { ROLES } from '../../client/src/app/permissions.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

router.get('/google-config', getGoogleConfig);

router.post(
  '/google',
  [
    body().custom((value) => {
      const candidate = value?.credential || value?.idToken || value?.token;
      if (typeof candidate !== 'string' || candidate.trim().length === 0) {
        throw new Error('A valid Google ID token (credential) is required');
      }
      return true;
    }),
    body('accessToken')
      .not()
      .exists()
      .withMessage('accessToken is not supported; send a Google ID token credential'),
    body('email')
      .not()
      .exists()
      .withMessage('Typed email sign-in is not supported; send a Google ID token credential'),
    body('expectedEmail')
      .not()
      .exists()
      .withMessage('expectedEmail is not supported; send a Google ID token credential'),
    validate,
  ],
  googleAuth
);

router.post(
  '/register',
  [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters long'),
    validate,
  ],
  register
);

router.post(
  '/login',
  [
    body('email').isEmail().withMessage('Please provide a valid email'),
    body('password').notEmpty().withMessage('Password is required'),
    validate,
  ],
  login
);

router.get('/me', protect, getMe);
router.put('/profile', protect, updateProfile);
router.post(
  '/demo-switch-role',
  [
    protect,
    body('role').isIn(ROLES).withMessage('Valid target role is required'),
    validate,
  ],
  demoSwitchRole
);
router.put(
  '/change-password',
  [
    protect,
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters long'),
    validate,
  ],
  changePassword
);

router.post(
  '/forgot-password',
  [body('email').isEmail().withMessage('Please provide a valid email'), validate],
  forgotPassword
);

router.post(
  '/reset-password/:token',
  [body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters long'), validate],
  resetPassword
);

export default router;
