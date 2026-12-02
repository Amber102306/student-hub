import Notification from '../models/Notification.js';
import asyncHandler from '../utils/asyncHandler.js';

// GET /api/notifications  (your own, newest first)
export const getNotifications = asyncHandler(async (req, res) => {
  res.json(await Notification.find({ userId: req.user._id }).sort('-createdAt').limit(20));
});

// PUT /api/notifications/read  (marks all of your own as read)
export const markAllRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, read: false }, { read: true });
  res.json({ message: 'ok' });
});
