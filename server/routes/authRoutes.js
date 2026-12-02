import { Router } from 'express';
import { login, forgotPassword, me, changePassword } from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.post('/login', login);
router.post('/forgot-password', forgotPassword);
router.get('/me', protect, me);
router.put('/password', protect, changePassword);

export default router;

