import { VehicleService } from '../services/vehicleService.js';
import { successResponse, paginatedResponse } from '../utils/response.js';

export class VehicleController {
  static async createVehicle(req, res, next) {
    try {
      const vehicle = await VehicleService.createVehicle(req.body);
      return successResponse(res, {
        statusCode: 201,
        message: 'Vehicle created successfully',
        data: vehicle,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getVehicles(req, res, next) {
    try {
      const { vehicles, total, page, limit } = await VehicleService.getVehicles(req.query);
      return paginatedResponse(res, {
        message: 'Vehicles retrieved successfully',
        data: vehicles,
        page,
        limit,
        total,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getVehicleById(req, res, next) {
    try {
      const vehicle = await VehicleService.getVehicleById(req.params.id);
      return successResponse(res, {
        statusCode: 200,
        message: 'Vehicle retrieved successfully',
        data: vehicle,
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateVehicle(req, res, next) {
    try {
      const updated = await VehicleService.updateVehicle(req.params.id, req.body);
      return successResponse(res, {
        statusCode: 200,
        message: 'Vehicle updated successfully',
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  static async deleteVehicle(req, res, next) {
    try {
      const result = await VehicleService.deleteVehicle(req.params.id);
      return successResponse(res, {
        statusCode: 200,
        message: result.message,
        data: null,
      });
    } catch (error) {
      next(error);
    }
  }

  static async assignVehicle(req, res, next) {
    try {
      const { driverId } = req.body;
      const vehicle = await VehicleService.assignVehicle(req.params.id, driverId);
      return successResponse(res, {
        statusCode: 200,
        message: 'Vehicle assigned to driver successfully',
        data: vehicle,
      });
    } catch (error) {
      next(error);
    }
  }

  static async unassignVehicle(req, res, next) {
    try {
      const vehicle = await VehicleService.unassignVehicle(req.params.id);
      return successResponse(res, {
        statusCode: 200,
        message: 'Vehicle unassigned successfully',
        data: vehicle,
      });
    } catch (error) {
      next(error);
    }
  }
}
