import { NotFoundError } from '../utils/errors.js';

/**
 * Global Error Handling Middleware
 * Converts application errors into structured, predictable JSON responses.
 */
export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_SERVER_ERROR';
  let message = err.message || 'An unexpected internal server error occurred';
  let details = err.details || [];

  // Handle MySQL-specific error codes
  if (err.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    code = 'DUPLICATE_ENTRY';
    message = 'A record with the given unique identifier already exists';
    const match = err.message && err.message.match(/Duplicate entry '(.*)' for key '(.*)'/);
    if (match) {
      const fieldName = match[2].includes('.') ? match[2].split('.').pop() : match[2];
      message = `Duplicate entry '${match[1]}' for field '${fieldName}'`;
    }
  } else if (err.code === 'ER_NO_REFERENCED_ROW_2') {
    statusCode = 404;
    code = 'FOREIGN_KEY_NOT_FOUND';
    message = 'Referenced entity does not exist in the database';
  } else if (err.code === 'ER_ROW_IS_REFERENCED_2') {
    statusCode = 409;
    code = 'REFERENCE_CONFLICT';
    message = 'Cannot delete or modify record because it is referenced by other active entities';
  }

  // Log non-operational errors for debugging
  if (!err.isOperational && statusCode === 500) {
    console.error(`[UNHANDLED ERROR] ${req.method} ${req.originalUrl}:`, err);
  }

  const response = {
    success: false,
    error: {
      code,
      message,
      ...(details.length > 0 && { details }),
    },
  };

  res.status(statusCode).json(response);
};

/**
 * 404 Not Found Middleware for undefined routes
 */
export const notFoundHandler = (req, res, next) => {
  next(new NotFoundError(`Resource not found: Cannot ${req.method} ${req.originalUrl}`));
};
