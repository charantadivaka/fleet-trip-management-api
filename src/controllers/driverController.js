import { DriverService } from '../services/driverService.js';
import { successResponse, paginatedResponse } from '../utils/response.js';

export class DriverController {
  static async createDriver(req, res, next) {
    try {
      const driver = await DriverService.createDriver(req.body);
      return successResponse(res, {
        statusCode: 201,
        message: 'Driver created successfully',
        data: driver,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getDrivers(req, res, next) {
    try {
      const { drivers, total, page, limit } = await DriverService.getDrivers(req.query);
      return paginatedResponse(res, {
        message: 'Drivers retrieved successfully',
        data: drivers,
        page,
        limit,
        total,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getDriverById(req, res, next) {
    try {
      const driver = await DriverService.getDriverById(req.params.id);
      return successResponse(res, {
        statusCode: 200,
        message: 'Driver retrieved successfully',
        data: driver,
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateDriver(req, res, next) {
    try {
      const updated = await DriverService.updateDriver(req.params.id, req.body);
      return successResponse(res, {
        statusCode: 200,
        message: 'Driver updated successfully',
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  static async deleteDriver(req, res, next) {
    try {
      const result = await DriverService.deleteDriver(req.params.id);
      return successResponse(res, {
        statusCode: 200,
        message: result.message,
        data: null,
      });
    } catch (error) {
      next(error);
    }
  }
}
