import { executeQuery } from '../config/db.js';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const TRIP_WITH_RELATIONS_SELECT = `
  SELECT 
    t.id, 
    t.vehicle_id AS vehicleId, 
    t.driver_id AS driverId, 
    t.start_time AS startTime, 
    t.end_time AS endTime, 
    t.distance, 
    t.fare, 
    t.status, 
    t.created_at AS createdAt, 
    t.updated_at AS updatedAt,
    d.name AS driverName, 
    d.email AS driverEmail,
    d.phone AS driverPhone,
    v.plate_number AS vehiclePlate, 
    v.model AS vehicleModel, 
    v.make AS vehicleMake
  FROM trips t
  INNER JOIN drivers d ON t.driver_id = d.id
  INNER JOIN vehicles v ON t.vehicle_id = v.id
`;

function formatMySqlDateTime(date) {
  return new Date(date).toISOString().slice(0, 19).replace('T', ' ');
}

function appendDateRangeConditions({ startDate, endDate, column = 'start_time', conditions, params }) {
  if (startDate) {
    conditions.push(`${column} >= ?`);
    params.push(formatMySqlDateTime(startDate));
  }

  if (endDate) {
    if (typeof endDate === 'string' && DATE_ONLY_REGEX.test(endDate.trim())) {
      const nextDay = new Date(`${endDate.trim()}T00:00:00.000Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      conditions.push(`${column} < ?`);
      params.push(formatMySqlDateTime(nextDay));
    } else {
      conditions.push(`${column} <= ?`);
      params.push(formatMySqlDateTime(endDate));
    }
  }
}

function formatTripRow(row) {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    driverId: row.driverId,
    startTime: row.startTime,
    endTime: row.endTime,
    distance: parseFloat(row.distance),
    fare: parseFloat(row.fare),
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    driver: {
      id: row.driverId,
      name: row.driverName,
      email: row.driverEmail,
      phone: row.driverPhone,
    },
    vehicle: {
      id: row.vehicleId,
      plateNumber: row.vehiclePlate,
      model: row.vehicleModel,
      make: row.vehicleMake,
    },
  };
}

export class TripRepository {
  /**
   * Finds a trip by ID with populated driver and vehicle details.
   */
  static async findById(id, connection = null) {
    const [rows] = await executeQuery(
      `${TRIP_WITH_RELATIONS_SELECT} WHERE t.id = ?`,
      [id],
      connection
    );
    return rows.length > 0 ? formatTripRow(rows[0]) : null;
  }

  /**
   * Locks and fetches a trip row for status transitions.
   */
  static async findByIdForUpdate(id, connection) {
    const [rows] = await executeQuery(
      'SELECT id, vehicle_id AS vehicleId, driver_id AS driverId, start_time AS startTime, status FROM trips WHERE id = ? FOR UPDATE',
      [id],
      connection
    );
    return rows[0] || null;
  }

  /**
   * Finds an ACTIVE trip for the given vehicle (optionally locked with FOR UPDATE).
   */
  static async findActiveByVehicleId(vehicleId, { forUpdate = false } = {}, connection = null) {
    const lockClause = forUpdate ? ' FOR UPDATE' : '';
    const [rows] = await executeQuery(
      `SELECT id, start_time AS startTime FROM trips WHERE vehicle_id = ? AND status = 'ACTIVE' LIMIT 1${lockClause}`,
      [vehicleId],
      connection
    );
    return rows[0] || null;
  }

  /**
   * Finds an ACTIVE trip for the given driver (optionally locked with FOR UPDATE).
   */
  static async findActiveByDriverId(driverId, { forUpdate = false } = {}, connection = null) {
    const lockClause = forUpdate ? ' FOR UPDATE' : '';
    const [rows] = await executeQuery(
      `SELECT id, start_time AS startTime FROM trips WHERE driver_id = ? AND status = 'ACTIVE' LIMIT 1${lockClause}`,
      [driverId],
      connection
    );
    return rows[0] || null;
  }

  /**
   * Lists trips with dynamic filters and pagination.
   */
  static async findAll({
    driverId,
    vehicleId,
    startDate,
    endDate,
    minFare,
    status,
    page = 1,
    limit = 10,
  }) {
    const conditions = [];
    const params = [];

    if (driverId) {
      conditions.push('t.driver_id = ?');
      params.push(driverId);
    }

    if (vehicleId) {
      conditions.push('t.vehicle_id = ?');
      params.push(vehicleId);
    }

    appendDateRangeConditions({
      startDate,
      endDate,
      column: 't.start_time',
      conditions,
      params,
    });

    if (minFare !== undefined && minFare !== null) {
      conditions.push('t.fare >= ?');
      params.push(Number(minFare));
    }

    if (status) {
      conditions.push('t.status = ?');
      params.push(status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countResult] = await executeQuery(
      `SELECT COUNT(*) AS total FROM trips t ${whereClause}`,
      params
    );
    const total = countResult[0].total;

    const offset = (page - 1) * limit;
    const fetchParams = [...params, Number(limit), Number(offset)];

    const [rows] = await executeQuery(
      `${TRIP_WITH_RELATIONS_SELECT}
       ${whereClause}
       ORDER BY t.start_time DESC
       LIMIT ? OFFSET ?`,
      fetchParams
    );

    return {
      trips: rows.map(formatTripRow),
      total,
    };
  }

  /**
   * Computes aggregate trip metrics for COMPLETED trips within an optional date window.
   */
  static async getSummaryStats({ startDate, endDate } = {}) {
    const conditions = ["status = 'COMPLETED'"];
    const params = [];

    appendDateRangeConditions({
      startDate,
      endDate,
      column: 'start_time',
      conditions,
      params,
    });

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const [overallRows] = await executeQuery(
      `SELECT 
         COUNT(*) AS totalTrips,
         COALESCE(SUM(distance), 0.00) AS totalDistance,
         COALESCE(SUM(fare), 0.00) AS totalFare,
         COALESCE(AVG(fare), 0.00) AS averageFare
       FROM trips
       ${whereClause}`,
      params
    );

    const overall = overallRows[0];
    return {
      totalTrips: Number(overall.totalTrips),
      totalDistance: parseFloat(Number(overall.totalDistance).toFixed(2)),
      totalFare: parseFloat(Number(overall.totalFare).toFixed(2)),
      averageFare: parseFloat(Number(overall.averageFare).toFixed(2)),
    };
  }

  /**
   * Ranks the top drivers by total revenue from COMPLETED trips.
   */
  static async getTopDriversByFare({ startDate, endDate, limit = 5 } = {}) {
    const conditions = ["t.status = 'COMPLETED'"];
    const params = [];

    appendDateRangeConditions({
      startDate,
      endDate,
      column: 't.start_time',
      conditions,
      params,
    });

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const [topDriverRows] = await executeQuery(
      `SELECT 
         d.id AS driverId,
         d.name,
         d.email,
         d.phone,
         COUNT(t.id) AS tripCount,
         COALESCE(SUM(t.fare), 0.00) AS totalFare,
         COALESCE(SUM(t.distance), 0.00) AS totalDistance
       FROM drivers d
       INNER JOIN trips t ON d.id = t.driver_id
       ${whereClause}
       GROUP BY d.id, d.name, d.email, d.phone
       ORDER BY totalFare DESC
       LIMIT ${Number(limit)}`,
      params
    );

    return topDriverRows.map((row, index) => ({
      rank: index + 1,
      driverId: row.driverId,
      name: row.name,
      email: row.email,
      phone: row.phone,
      tripCount: Number(row.tripCount),
      totalFare: parseFloat(Number(row.totalFare).toFixed(2)),
      totalDistance: parseFloat(Number(row.totalDistance).toFixed(2)),
    }));
  }

  /**
   * Inserts a new trip record.
   */
  static async create(
    { id, vehicleId, driverId, startTime, endTime = null, distance = 0.00, fare = 0.00, status = 'ACTIVE' },
    connection = null
  ) {
    const formattedStartTime = formatMySqlDateTime(startTime);
    const formattedEndTime = endTime ? formatMySqlDateTime(endTime) : null;

    await executeQuery(
      `INSERT INTO trips (id, vehicle_id, driver_id, start_time, end_time, distance, fare, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, vehicleId, driverId, formattedStartTime, formattedEndTime, distance, fare, status],
      connection
    );
  }

  /**
   * Updates a trip's status and completion/cancellation fields.
   */
  static async updateStatus(id, { status, endTime, distance, fare }, connection = null) {
    const fields = ['status = ?', 'end_time = ?'];
    const values = [status, formatMySqlDateTime(endTime)];

    if (distance !== undefined) {
      fields.push('distance = ?');
      values.push(distance);
    }

    if (fare !== undefined) {
      fields.push('fare = ?');
      values.push(fare);
    }

    values.push(id);
    await executeQuery(`UPDATE trips SET ${fields.join(', ')} WHERE id = ?`, values, connection);
  }

  /**
   * Deletes a trip record by ID.
   */
  static async deleteById(id, connection = null) {
    await executeQuery('DELETE FROM trips WHERE id = ?', [id], connection);
  }
}
