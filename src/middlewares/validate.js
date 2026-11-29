import { ValidationError } from '../utils/errors.js';

/**
 * Higher-order Joi validation middleware.
 * Validates any combination of body, query, and params.
 * 
 * @param {Object} schemas - { body?: Joi.Schema, query?: Joi.Schema, params?: Joi.Schema }
 */
export const validate = (schemas = {}) => {
  return (req, res, next) => {
    const targets = ['body', 'query', 'params'];

    for (const target of targets) {
      if (schemas[target]) {
        const { error, value } = schemas[target].validate(req[target], {
          abortEarly: false,
          stripUnknown: true,
          convert: true,
        });

        if (error) {
          const details = error.details.map((detail) => ({
            field: detail.path.join('.'),
            message: detail.message.replace(/['"]/g, ''),
          }));
          return next(new ValidationError('Request validation failed', details));
        }

        // Replace request property with validated, coerced data
        req[target] = value;
      }
    }

    next();
  };
};
