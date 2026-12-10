import { Router } from 'express';
import { VehicleController } from '../controllers/vehicleController.js';
import { authenticate, requireRole } from '../middlewares/authMiddleware.js';
import { validate } from '../middlewares/validate.js';
import {
  createVehicleSchema,
  updateVehicleSchema,
  vehicleQuerySchema,
  vehicleIdParamSchema,
  assignVehicleSchema,
} from '../validations/vehicleValidation.js';

const router = Router();

// All vehicle endpoints require a valid JWT
router.use(authenticate);

// Read Routes
router.get('/', validate(vehicleQuerySchema), VehicleController.getVehicles);
router.get('/:id', validate(vehicleIdParamSchema), VehicleController.getVehicleById);

// Role-Restricted Write Routes
router.post('/', requireRole('ADMIN', 'DISPATCHER'), validate(createVehicleSchema), VehicleController.createVehicle);
router.put('/:id', requireRole('ADMIN', 'DISPATCHER'), validate(vehicleIdParamSchema), validate(updateVehicleSchema), VehicleController.updateVehicle);
router.delete('/:id', requireRole('ADMIN'), validate(vehicleIdParamSchema), VehicleController.deleteVehicle);

// Vehicle Assignment Routes
router.post('/:id/assign', requireRole('ADMIN', 'DISPATCHER'), validate(vehicleIdParamSchema), validate(assignVehicleSchema), VehicleController.assignVehicle);
router.post('/:id/unassign', requireRole('ADMIN', 'DISPATCHER'), validate(vehicleIdParamSchema), VehicleController.unassignVehicle);

export default router;
