import { TripService } from '../services/tripService.js';
import { successResponse, paginatedResponse } from '../utils/response.js';

export class TripController {
  static async createTrip(req, res, next) {
    try {
      const trip = await TripService.createTrip(req.body);
      return successResponse(res, {
        statusCode: 201,
        message: 'Trip created successfully',
        data: trip,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getTrips(req, res, next) {
    try {
      const { trips, total, page, limit } = await TripService.getTrips(req.query);
      return paginatedResponse(res, {
        message: 'Trips retrieved successfully',
        data: trips,
        page,
        limit,
        total,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getTripById(req, res, next) {
    try {
      const trip = await TripService.getTripById(req.params.id);
      return successResponse(res, {
        statusCode: 200,
        message: 'Trip retrieved successfully',
        data: trip,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getTripSummary(req, res, next) {
    try {
      const summary = await TripService.getTripSummary(req.query);
      return successResponse(res, {
        statusCode: 200,
        message: 'Fleet trip summary retrieved successfully',
        data: summary,
      });
    } catch (error) {
      next(error);
    }
  }

  static async updateTripStatus(req, res, next) {
    try {
      const updated = await TripService.updateTripStatus(req.params.id, req.body);
      return successResponse(res, {
        statusCode: 200,
        message: `Trip marked as ${req.body.status} successfully`,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  }

  static async deleteTrip(req, res, next) {
    try {
      const result = await TripService.deleteTrip(req.params.id);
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
