import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'student'], required: true },
    // true while the user still has the default password. They must change it first.
    mustChangePassword: { type: Boolean, default: false },
    // Set when a student taps "Forgot password?". The admin can only reset a password while this is set.
    resetRequestedAt: { type: Date },
    // Set when the admin resets the password. Login tokens made before this time stop working.
    passwordResetAt: { type: Date },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
