import Notification from '../models/Notification.js';
import User from '../models/User.js';

// A failed notification must never break the real action, so errors are only logged.
export const notifyUser = async (userId, text, page) => {
  try {
    await Notification.create({ userId, text, page });
  } catch (err) {
    console.error('Could not save notification:', err.message);
  }
};

export const notifyAdmins = async (text, page) => {
  try {
    const admins = await User.find({ role: 'admin' }).select('_id');
    await Notification.insertMany(admins.map((a) => ({ userId: a._id, text, page })));
  } catch (err) {
    console.error('Could not save notification:', err.message);
  }
};
