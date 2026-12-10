import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError, ForbiddenError } from '../utils/errors.js';

/**
 * JWT Authentication Middleware
 * Enforces authorization for write operations (POST, PUT, PATCH, DELETE).
 * Expects header: "Authorization: Bearer <token>"
 */
export const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(
      new UnauthorizedError('Authentication token is required for this operation. Format: Bearer <token>')
    );
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, env.jwt.secret);
    req.user = decoded; // { id, email, role, iat, exp }
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return next(new UnauthorizedError('Authentication token has expired. Please log in again.'));
    }
    return next(new UnauthorizedError('Invalid or corrupted authentication token.'));
  }
};

/**
 * Role-Based Access Control Middleware
 * Restricts route access to users matching one of the allowed roles.
 */
export const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      const roleLabel =
        allowedRoles.length === 1
          ? `'${allowedRoles[0]}'`
          : `one of [${allowedRoles.join(', ')}]`;
      return next(new ForbiddenError(`Access denied: Requires ${roleLabel} privileges.`));
    }
    next();
  };
};
