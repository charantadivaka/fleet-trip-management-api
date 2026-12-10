import { Router } from 'express';
import { TripController } from '../controllers/tripController.js';
import { authenticate, requireRole } from '../middlewares/authMiddleware.js';
import { validate } from '../middlewares/validate.js';
import {
  createTripSchema,
  tripQuerySchema,
  summaryQuerySchema,
  tripIdParamSchema,
  updateTripStatusSchema,
} from '../validations/tripValidation.js';

const router = Router();

// All trip endpoints require a valid JWT
router.use(authenticate);

// Read Routes (Note: /summary MUST be registered before /:id)
router.get('/', validate(tripQuerySchema), TripController.getTrips);
router.get('/summary', validate(summaryQuerySchema), TripController.getTripSummary);
router.get('/:id', validate(tripIdParamSchema), TripController.getTripById);

// Role-Restricted Write Routes
router.post('/', requireRole('ADMIN', 'DISPATCHER'), validate(createTripSchema), TripController.createTrip);
router.patch('/:id/status', requireRole('ADMIN', 'DISPATCHER'), validate(tripIdParamSchema), validate(updateTripStatusSchema), TripController.updateTripStatus);
router.delete('/:id', requireRole('ADMIN'), validate(tripIdParamSchema), TripController.deleteTrip);

export default router;
