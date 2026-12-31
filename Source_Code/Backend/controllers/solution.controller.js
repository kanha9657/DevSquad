import Solution from '../models/solution.model.js';
import SolutionReaction from '../models/solutionReaction.model.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { sendSuccess, getPagination, paginationMeta } from '../utils/apiResponse.js';
import { withTransaction, sessionOpt } from '../utils/withTransaction.js';

export const createSolution = asyncHandler(async (req, res) => {
  const s = await Solution.create({
    name: req.user.username, email: req.user.email, category: req.body.category, solution: req.body.solution,
  });
  sendSuccess(res, 201, 'Solution published', { solution: s });
});

export const listSolutions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = req.query.category ? { category: req.query.category } : {};
  const [items, total] = await Promise.all([
    Solution.find(filter).sort('-createdAt').skip(skip).limit(limit).lean(),
    Solution.countDocuments(filter),
  ]);
  const reactions = await SolutionReaction.find({ userId: req.user._id, solutionId: { $in: items.map((s) => s._id) } }).lean();
  const mine = new Map(reactions.map((r) => [String(r.solutionId), r.reaction]));
  const solutions = items.map((s) => ({ ...s, myReaction: mine.get(String(s._id)) || null }));
  sendSuccess(res, 200, 'Solutions fetched', { solutions, pagination: paginationMeta(page, limit, total) });
});

/** Like/dislike with toggle & switch semantics; one reaction per user per solution (unique index). */
const react = (reaction) => asyncHandler(async (req, res) => {
  const result = await withTransaction(async (session) => {
    const opt = sessionOpt(session);
    if (!(await Solution.exists({ _id: req.params.id }))) throw new ApiError(404, 'Solution not found');
    const key = (r) => (r === 'like' ? 'likes' : 'dislikes');
    const inc = {};
    let current = reaction;

    const existing = await SolutionReaction.findOne({ userId: req.user._id, solutionId: req.params.id }, null, opt);
    if (!existing) {
      await new SolutionReaction({ userId: req.user._id, solutionId: req.params.id, reaction }).save(opt);
      inc[key(reaction)] = 1;
    } else if (existing.reaction === reaction) {
      await existing.deleteOne(opt); // same click again = undo
      inc[key(reaction)] = -1;
      current = null;
    } else {
      inc[key(existing.reaction)] = -1;
      inc[key(reaction)] = 1;
      existing.reaction = reaction;
      await existing.save(opt);
    }
    const solution = await Solution.findByIdAndUpdate(req.params.id, { $inc: inc }, { new: true, ...opt });
    return { solution, myReaction: current };
  });
  sendSuccess(res, 200, 'Reaction updated', result);
});

export const like = react('like');
export const dislike = react('dislike');
