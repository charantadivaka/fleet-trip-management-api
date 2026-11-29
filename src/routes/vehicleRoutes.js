import { Router } from 'express';
import { VehicleController } from '../controllers/vehicleController.js';
import { authenticate } from '../middlewares/authMiddleware.js';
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

// Protected Write Routes (requires JWT)
router.post('/', authenticate, validate(createVehicleSchema), VehicleController.createVehicle);
router.put('/:id', authenticate, validate(vehicleIdParamSchema), validate(updateVehicleSchema), VehicleController.updateVehicle);
router.delete('/:id', authenticate, validate(vehicleIdParamSchema), VehicleController.deleteVehicle);

// Vehicle Assignment Routes
router.post('/:id/assign', authenticate, validate(vehicleIdParamSchema), validate(assignVehicleSchema), VehicleController.assignVehicle);
router.post('/:id/unassign', authenticate, validate(vehicleIdParamSchema), VehicleController.unassignVehicle);

export default router;
