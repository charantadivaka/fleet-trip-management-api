import Joi from 'joi';

export const createDriverSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100).required().messages({
      'string.empty': 'Driver name cannot be empty',
      'string.min': 'Driver name must be at least 2 characters long',
      'any.required': 'Driver name is required',
    }),
    email: Joi.string().trim().email().required().messages({
      'string.email': 'Valid email address is required',
      'any.required': 'Driver email is required',
    }),
    phone: Joi.string().trim().min(5).max(30).required().messages({
      'string.min': 'Phone number must be at least 5 characters long',
      'any.required': 'Phone number is required',
    }),
    licenseNumber: Joi.string().trim().min(3).max(50).required().messages({
      'string.min': 'License number must be at least 3 characters long',
      'any.required': 'License number is required',
    }),
    status: Joi.string().valid('ACTIVE', 'INACTIVE').default('ACTIVE'),
  }),
};

export const updateDriverSchema = {
  body: Joi.object({
    name: Joi.string().trim().min(2).max(100),
    email: Joi.string().trim().email(),
    phone: Joi.string().trim().min(5).max(30),
    licenseNumber: Joi.string().trim().min(3).max(50),
    status: Joi.string().valid('ACTIVE', 'INACTIVE'),
  }).min(1).messages({
    'object.min': 'At least one field must be provided for update',
  }),
};

export const driverQuerySchema = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(10),
    status: Joi.string().valid('ACTIVE', 'INACTIVE'),
    search: Joi.string().trim().max(100),
  }),
};

export const driverIdParamSchema = {
  params: Joi.object({
    id: Joi.string().trim().required().messages({
      'any.required': 'Driver ID is required in URL path',
    }),
  }),
};
