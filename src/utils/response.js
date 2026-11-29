/**
 * Standard API Response Utilities
 * Formats all successful responses with uniform structure.
 */

export const successResponse = (res, { statusCode = 200, message = 'Success', data = null, meta = null }) => {
  const payload = {
    success: true,
    message,
    data,
  };
  if (meta) {
    payload.meta = meta;
  }
  return res.status(statusCode).json(payload);
};

export const paginatedResponse = (res, { data = [], page = 1, limit = 10, total = 0, message = 'Success' }) => {
  const numLimit = Number(limit);
  const numPage = Number(page);
  const numTotal = Number(total);
  const totalPages = Math.ceil(numTotal / numLimit) || 1;

  return res.status(200).json({
    success: true,
    message,
    data,
    pagination: {
      page: numPage,
      limit: numLimit,
      total: numTotal,
      totalPages,
    },
  });
};
