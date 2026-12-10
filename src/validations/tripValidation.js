import Joi from 'joi';

export const createTripSchema = {
  body: Joi.object({
    vehicleId: Joi.string().trim().required().messages({
      'string.empty': 'Vehicle ID cannot be empty',
      'any.required': 'Vehicle ID is required to create a trip',
    }),
    driverId: Joi.string().trim().required().messages({
      'string.empty': 'Driver ID cannot be empty',
      'any.required': 'Driver ID is required to create a trip',
    }),
    startTime: Joi.date().iso().required().messages({
      'date.format': 'Start time must be a valid ISO 8601 date string',
      'any.required': 'Start time is required',
    }),
    endTime: Joi.date().iso().greater(Joi.ref('startTime')).allow(null).optional().messages({
      'date.greater': 'End time must be after the start time',
      'date.format': 'End time must be a valid ISO 8601 date string',
    }),
    distance: Joi.number().min(0).precision(2).default(0.00).messages({
      'number.min': 'Distance cannot be negative',
    }),
    fare: Joi.number().min(0).precision(2).default(0.00).messages({
      'number.min': 'Fare cannot be negative',
    }),
    status: Joi.string().valid('ACTIVE', 'COMPLETED', 'CANCELLED').default('ACTIVE'),
  }),
};

const isoDateQueryField = (fieldName) =>
  Joi.string()
    .trim()
    .custom((value, helpers) => {
      const { error } = Joi.string().isoDate().validate(value, { convert: false });
      if (error) {
        return helpers.error('string.isoDate');
      }
      return value;
    })
    .optional()
    .messages({
      'string.isoDate': `${fieldName} must be a valid ISO 8601 date string`,
    });

export const tripQuerySchema = {
  query: Joi.object({
    driverId: Joi.string().trim().optional(),
    vehicleId: Joi.string().trim().optional(),
    startDate: isoDateQueryField('startDate'),
    endDate: isoDateQueryField('endDate'),
    minFare: Joi.number().min(0).precision(2).optional().messages({
      'number.min': 'minFare cannot be negative',
    }),
    status: Joi.string().valid('ACTIVE', 'COMPLETED', 'CANCELLED').optional(),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(10),
  }),
};

export const summaryQuerySchema = {
  query: Joi.object({
    startDate: isoDateQueryField('startDate'),
    endDate: isoDateQueryField('endDate'),
  }),
};

export const tripIdParamSchema = {
  params: Joi.object({
    id: Joi.string().trim().required().messages({
      'any.required': 'Trip ID is required in URL path',
    }),
  }),
};

export const updateTripStatusSchema = {
  body: Joi.object({
    status: Joi.string().valid('COMPLETED', 'CANCELLED').required().messages({
      'any.only': 'Status must be either COMPLETED or CANCELLED',
      'any.required': 'Status is required',
    }),
    endTime: Joi.date().iso().optional(),
    distance: Joi.number().min(0).precision(2).optional(),
    fare: Joi.number().min(0).precision(2).optional(),
  }),
};
