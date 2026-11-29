import { Router } from 'express';
import { DriverController } from '../controllers/driverController.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { validate } from '../middlewares/validate.js';
import {
  createDriverSchema,
  updateDriverSchema,
  driverQuerySchema,
  driverIdParamSchema,
} from '../validations/driverValidation.js';

const router = Router();

// Public Read Routes
router.get('/', validate(driverQuerySchema), DriverController.getDrivers);
router.get('/:id', validate(driverIdParamSchema), DriverController.getDriverById);

// Protected Write Routes (requires JWT)
router.post('/', authenticate, validate(createDriverSchema), DriverController.createDriver);
router.put('/:id', authenticate, validate(driverIdParamSchema), validate(updateDriverSchema), DriverController.updateDriver);
router.delete('/:id', authenticate, validate(driverIdParamSchema), DriverController.deleteDriver);

export default router;
