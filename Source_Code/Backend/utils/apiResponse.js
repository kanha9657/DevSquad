export const sendSuccess = (res, statusCode, message, data = undefined) =>
  res.status(statusCode).json({ success: true, message, ...(data !== undefined && { data }) });

export const getPagination = (query, defaultLimit = 20, maxLimit = 50) => {
  const page = Math.max(parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defaultLimit, 1), maxLimit);
  return { page, limit, skip: (page - 1) * limit };
};

export const paginationMeta = (page, limit, total) => ({
  page, limit, total, totalPages: Math.ceil(total / limit) || 1,
});

export const pick = (obj, keys) =>
  keys.reduce((acc, k) => (obj[k] !== undefined ? { ...acc, [k]: obj[k] } : acc), {});
