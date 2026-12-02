import { Router } from 'express';
import {
  getStudents, createStudentByAdmin, bulkCreateStudents, updateStudent, updateMe, deleteStudent, resetStudentPassword, dismissResetRequest,
} from '../controllers/studentController.js';
import { protect, adminOnly, studentOnly } from '../middleware/auth.js';

const router = Router();
router.use(protect);

router.put('/me', studentOnly, updateMe); // keep before '/:id'
router.get('/', adminOnly, getStudents);
router.post('/', adminOnly, createStudentByAdmin);
router.post('/bulk', adminOnly, bulkCreateStudents);
router.put('/:id/reset-password', adminOnly, resetStudentPassword);
router.delete('/:id/reset-request', adminOnly, dismissResetRequest);
router.put('/:id', adminOnly, updateStudent);
router.delete('/:id', adminOnly, deleteStudent);

export default router;
