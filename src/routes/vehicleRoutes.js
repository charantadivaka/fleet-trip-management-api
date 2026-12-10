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

// Public Read Routes
router.get('/', validate(vehicleQuerySchema), VehicleController.getVehicles);
router.get('/:id', validate(vehicleIdParamSchema), VehicleController.getVehicleById);

// Protected Write Routes (requires JWT & role authorization)
router.post('/', authenticate, requireRole('ADMIN', 'DISPATCHER'), validate(createVehicleSchema), VehicleController.createVehicle);
router.put('/:id', authenticate, requireRole('ADMIN', 'DISPATCHER'), validate(vehicleIdParamSchema), validate(updateVehicleSchema), VehicleController.updateVehicle);
router.delete('/:id', authenticate, requireRole('ADMIN'), validate(vehicleIdParamSchema), VehicleController.deleteVehicle);

// Vehicle Assignment Routes
router.post('/:id/assign', authenticate, requireRole('ADMIN', 'DISPATCHER'), validate(vehicleIdParamSchema), validate(assignVehicleSchema), VehicleController.assignVehicle);
router.post('/:id/unassign', authenticate, requireRole('ADMIN', 'DISPATCHER'), validate(vehicleIdParamSchema), VehicleController.unassignVehicle);

export default router;
