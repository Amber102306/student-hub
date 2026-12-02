import { Router } from 'express';
import { getArchive, restoreItem } from '../controllers/archiveController.js';
import { protect, adminOnly } from '../middleware/auth.js';

const router = Router();
router.use(protect, adminOnly);

router.get('/', getArchive);
router.put('/:type/:id/restore', restoreItem);

export default router;
