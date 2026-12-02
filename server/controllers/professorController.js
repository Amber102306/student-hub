import Professor from '../models/Professor.js';
import Class from '../models/Class.js';
import asyncHandler from '../utils/asyncHandler.js';
import HttpError from '../utils/httpError.js';
import { makeEmail } from '../utils/identity.js';
import { alive } from '../utils/archive.js';

const nameParts = (b = {}) => ({ firstName: b.firstName, middleName: b.middleName || undefined, lastName: b.lastName });

// The email is made from the name: rtvillanueva@national-u.edu.ph
const addProfessor = async (body) => {
  const parts = nameParts(body);
  const email = await makeEmail('professor', parts, (e) => Professor.exists({ email: e }));
  return Professor.create({ ...parts, email });
};

// GET /api/professors
export const getProfessors = asyncHandler(async (req, res) => {
  res.json(await Professor.find(alive).sort('name'));
});

// POST /api/professors
export const createProfessor = asyncHandler(async (req, res) => {
  res.status(201).json(await addProfessor(req.body));
});

// POST /api/professors/bulk  body: { professors: [...] }
export const bulkCreateProfessors = asyncHandler(async (req, res) => {
  const { professors } = req.body;
  if (!Array.isArray(professors) || !professors.length) throw new HttpError(400, 'Send a list of professors.');
  const skipped = [];
  let created = 0;
  for (const [i, p] of professors.entries()) {
    try {
      await addProfessor(p);
      created += 1;
    } catch (err) {
      skipped.push({ row: i + 1, reason: err.message });
    }
  }
  res.status(201).json({ created, skipped });
});

// PUT /api/professors/:id
export const updateProfessor = asyncHandler(async (req, res) => {
  const professor = await Professor.findOne({ _id: req.params.id, ...alive });
  if (!professor) throw new HttpError(404, 'Professor not found.');
  Object.assign(professor, nameParts(req.body)); // the email stays the same
  await professor.save();
  res.json(professor);
});

// DELETE /api/professors/:id  (blocked while the professor still has classes. Goes to the Archive.)
export const deleteProfessor = asyncHandler(async (req, res) => {
  const n = await Class.countDocuments({ professorId: req.params.id, ...alive });
  if (n) throw new HttpError(400, `This professor still teaches ${n} class(es). Reassign or delete those classes first.`);
  const professor = await Professor.findOne({ _id: req.params.id, ...alive });
  if (!professor) throw new HttpError(404, 'Professor not found.');
  professor.deletedAt = new Date();
  await professor.save();
  res.json({ message: 'Professor moved to the Archive.' });
});
