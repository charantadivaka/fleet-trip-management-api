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

// Public Read Routes (Note: /summary MUST be registered before /:id)
router.get('/', validate(tripQuerySchema), TripController.getTrips);
router.get('/summary', validate(summaryQuerySchema), TripController.getTripSummary);
router.get('/:id', validate(tripIdParamSchema), TripController.getTripById);

// Protected Write Routes (requires JWT & role authorization)
router.post('/', authenticate, requireRole('ADMIN', 'DISPATCHER'), validate(createTripSchema), TripController.createTrip);
router.patch('/:id/status', authenticate, requireRole('ADMIN', 'DISPATCHER'), validate(tripIdParamSchema), validate(updateTripStatusSchema), TripController.updateTripStatus);
router.delete('/:id', authenticate, requireRole('ADMIN'), validate(tripIdParamSchema), TripController.deleteTrip);

export default router;
