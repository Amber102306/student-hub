import mongoose from 'mongoose';

// One notification for one user. It is created at the moment the action happens
// (a registration is sent, approved or rejected, or a grade is posted).
const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    text: { type: String, required: true },
    page: { type: String }, // the page it opens in the app
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model('Notification', notificationSchema);
