import { Router } from 'express';
import { TripController } from '../controllers/tripController.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { validate } from '../middlewares/validate.js';
import {
  createTripSchema,
  tripQuerySchema,
  tripIdParamSchema,
  updateTripStatusSchema,
} from '../validations/tripValidation.js';

const router = Router();

// Public Read Routes
router.get('/', validate(tripQuerySchema), TripController.getTrips);
router.get('/:id', validate(tripIdParamSchema), TripController.getTripById);

// Protected Write Routes (requires JWT)
router.post('/', authenticate, validate(createTripSchema), TripController.createTrip);
router.patch('/:id/status', authenticate, validate(tripIdParamSchema), validate(updateTripStatusSchema), TripController.updateTripStatus);
router.delete('/:id', authenticate, validate(tripIdParamSchema), TripController.deleteTrip);

export default router;
