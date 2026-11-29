import Joi from 'joi';

const currentYear = new Date().getFullYear();

export const createVehicleSchema = {
  body: Joi.object({
    plateNumber: Joi.string().trim().uppercase().min(2).max(50).required().messages({
      'string.empty': 'Plate number cannot be empty',
      'string.min': 'Plate number must be at least 2 characters long',
      'any.required': 'Plate number is required',
    }),
    model: Joi.string().trim().min(1).max(100).required().messages({
      'any.required': 'Vehicle model is required',
    }),
    make: Joi.string().trim().min(1).max(100).required().messages({
      'any.required': 'Vehicle make is required',
    }),
    year: Joi.number().integer().min(1900).max(currentYear + 1).required().messages({
      'number.min': 'Vehicle year must be 1900 or later',
      'number.max': `Vehicle year cannot exceed ${currentYear + 1}`,
      'any.required': 'Vehicle year is required',
    }),
    status: Joi.string().valid('AVAILABLE', 'ASSIGNED', 'MAINTENANCE').default('AVAILABLE'),
    currentDriverId: Joi.string().trim().allow(null, '').optional(),
  }),
};

export const updateVehicleSchema = {
  body: Joi.object({
    plateNumber: Joi.string().trim().uppercase().min(2).max(50),
    model: Joi.string().trim().min(1).max(100),
    make: Joi.string().trim().min(1).max(100),
    year: Joi.number().integer().min(1900).max(currentYear + 1),
    status: Joi.string().valid('AVAILABLE', 'ASSIGNED', 'MAINTENANCE'),
  }).min(1).messages({
    'object.min': 'At least one field must be provided for update',
  }),
};

export const vehicleQuerySchema = {
  query: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(10),
    status: Joi.string().valid('AVAILABLE', 'ASSIGNED', 'MAINTENANCE'),
    search: Joi.string().trim().max(100),
  }),
};

export const vehicleIdParamSchema = {
  params: Joi.object({
    id: Joi.string().trim().required().messages({
      'any.required': 'Vehicle ID is required in URL path',
    }),
  }),
};

export const assignVehicleSchema = {
  body: Joi.object({
    driverId: Joi.string().trim().required().messages({
      'string.empty': 'Driver ID cannot be empty',
      'any.required': 'Driver ID is required to assign vehicle',
    }),
  }),
};
