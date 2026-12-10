import { Router } from 'express';
import { DriverController } from '../controllers/driverController.js';
import { authenticate, requireRole } from '../middlewares/authMiddleware.js';
import { validate } from '../middlewares/validate.js';
import {
  createDriverSchema,
  updateDriverSchema,
  driverQuerySchema,
  driverIdParamSchema,
} from '../validations/driverValidation.js';

const router = Router();

// All driver endpoints require a valid JWT
router.use(authenticate);

// Read Routes
router.get('/', validate(driverQuerySchema), DriverController.getDrivers);
router.get('/:id', validate(driverIdParamSchema), DriverController.getDriverById);

// Role-Restricted Write Routes
router.post('/', requireRole('ADMIN', 'DISPATCHER'), validate(createDriverSchema), DriverController.createDriver);
router.put('/:id', requireRole('ADMIN', 'DISPATCHER'), validate(driverIdParamSchema), validate(updateDriverSchema), DriverController.updateDriver);
router.delete('/:id', requireRole('ADMIN'), validate(driverIdParamSchema), DriverController.deleteDriver);

export default router;
