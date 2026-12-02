// Nothing is really deleted. "Deleting" sets deletedAt, and the Archive page can restore it.
// Use this in every query that lists live data: Model.find({ ...alive })
export const alive = { deletedAt: null };

// Academic records are never hidden: a course or class with posted grades cannot be deleted.
// Returns how many live students have posted grades in the course (optionally only in some classes).
import Grade from '../models/Grade.js';
import Student from '../models/Student.js';
import Registration from '../models/Registration.js';

// How many live students are enrolled in a class (these are the used slots).
export const takenSlots = async (classId) => {
  const ids = (await Student.find(alive).select('_id')).map((s) => s._id);
  return Registration.countDocuments({ classId, status: 'enrolled', studentId: { $in: ids } });
};

const posted = { $or: [{ midterm: { $ne: null } }, { finals: { $ne: null } }] };

export const gradedStudents = async (courseId, classId) => {
  let ids = (await Student.find(alive).select('_id')).map((s) => s._id);
  if (classId) {
    const regs = await Registration.find({ classId, status: 'enrolled', studentId: { $in: ids } }).select('studentId');
    ids = regs.map((r) => r.studentId);
  }
  return Grade.countDocuments({ courseId, studentId: { $in: ids }, ...posted });
};
