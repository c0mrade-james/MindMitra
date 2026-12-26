const { StatusCodes } = require('http-status-codes');
const Appointment = require('../models/Appointment.model');
const User = require('../models/User.model');
const AdminLog = require('../models/AdminLog.model');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { sanitizeUser } = require('./auth.controller');
const { getAvailableSlots } = require('../services/availability.service');
const { resolveStudentLocation, computeProximity } = require('../services/counselorMatch.service');
const { reverseGeocodeCoordinates } = require('../services/geocode.service');

// --- Admin: manage all users ---
const getAllUsers = asyncHandler(async (req, res) => {
  const { role, search, page = 1, limit = 20 } = req.query;
  const filter = {};
  if (role) filter.role = role;
  if (search) filter.$or = [{ name: new RegExp(search, 'i') }, { email: new RegExp(search, 'i') }];

  const users = await User.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(Number(limit));
  const total = await User.countDocuments(filter);

  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, { users, total, page: Number(page) }, 'Users fetched'));
});

const getUserById = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(StatusCodes.NOT_FOUND, 'User not found');
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, user, 'User fetched'));
});

const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;
  if (!['student', 'volunteer', 'counselor', 'admin'].includes(role)) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid role');
  }
  const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true });
  if (!user) throw new ApiError(StatusCodes.NOT_FOUND, 'User not found');

  await AdminLog.create({ admin: req.user._id, action: 'update_role', targetType: 'User', targetId: user._id, metadata: { role } });
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, user, 'Role updated'));
});

const toggleBanUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw new ApiError(StatusCodes.NOT_FOUND, 'User not found');
  user.isBanned = !user.isBanned;
  await user.save({ validateBeforeSave: false });

  await AdminLog.create({ admin: req.user._id, action: user.isBanned ? 'ban_user' : 'unban_user', targetType: 'User', targetId: user._id });
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, user, `User ${user.isBanned ? 'banned' : 'unbanned'}`));
});

const deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) throw new ApiError(StatusCodes.NOT_FOUND, 'User not found');
  await AdminLog.create({ admin: req.user._id, action: 'delete_user', targetType: 'User', targetId: user._id });
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, null, 'User deleted'));
});

// --- Any authenticated user: public directory of counselors (for booking) ---
const getCounselorDirectory = asyncHandler(async (req, res) => {
  const counselors = await User.find({ role: 'counselor', isActive: true, isBanned: false })
    .select('name email college counselorProfile').lean();

  // attach rating summary (avg, count) per counselor
  const counselorIds = counselors.map((c) => c._id);
  const ratings = await Appointment.aggregate([
    { $match: { counselor: { $in: counselorIds }, rating: { $exists: true } } },
    { $group: { _id: '$counselor', avgRating: { $avg: '$rating' }, ratingCount: { $sum: 1 } } },
  ]);
  const ratingMap = {};
  ratings.forEach((r) => { ratingMap[String(r._id)] = r; });
  const studentLocation = resolveStudentLocation(req.user, {
    latitude: req.query.latitude,
    longitude: req.query.longitude,
    city: req.query.city,
  });
  const enriched = counselors.map((c) => {
    const proximity = computeProximity(c.counselorProfile || {}, studentLocation, c.college);
    return {
      ...c,
      counselorProfile: {
        ...(c.counselorProfile || {}),
        averageRating: ratingMap[String(c._id)] ? Number(ratingMap[String(c._id)].avgRating.toFixed(2)) : 0,
        ratingCount: ratingMap[String(c._id)] ? ratingMap[String(c._id)].ratingCount : 0,
        distanceKm: proximity.distanceKm,
        locationText: proximity.locationText,
        sameCity: proximity.sameCity,
      },
    };
  });

  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, enriched, 'Counselors fetched'));
});

// --- Any authenticated user: single counselor's full public profile ---
const getCounselorProfile = asyncHandler(async (req, res) => {
  const counselor = await User.findOne({ _id: req.params.id, role: 'counselor' })
    .select('name email college counselorProfile').lean();
  if (!counselor) throw new ApiError(StatusCodes.NOT_FOUND, 'Counselor not found');

  const stats = await Appointment.aggregate([
    { $match: { counselor: counselor._id, rating: { $exists: true } } },
    { $group: { _id: '$counselor', avgRating: { $avg: '$rating' }, ratingCount: { $sum: 1 } } },
  ]);
  const stat = stats[0] || null;
  counselor.counselorProfile = {
    ...(counselor.counselorProfile || {}),
    averageRating: stat ? Number(stat.avgRating.toFixed(2)) : 0,
    ratingCount: stat ? stat.ratingCount : 0,
  };

  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, counselor, 'Counselor profile fetched'));
});

// --- Any authenticated user: available booking slots for a counselor on a date ---
const getCounselorAvailability = asyncHandler(async (req, res) => {
  const { date } = req.query;
  if (!date) throw new ApiError(StatusCodes.BAD_REQUEST, 'A date query param is required (YYYY-MM-DD)');

  const counselor = await User.findOne({ _id: req.params.id, role: 'counselor' });
  if (!counselor) throw new ApiError(StatusCodes.NOT_FOUND, 'Counselor not found');

  const result = await getAvailableSlots(counselor, date);
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, result, 'Availability fetched'));
});

// --- Counselor: update own profile ---
const updateMyCounselorProfile = asyncHandler(async (req, res) => {
  const allowedFields = [
    'photoUrl', 'qualification', 'specialization', 'yearsOfExperience', 'languages', 'bio',
    'consultationModes', 'workingDays', 'workingHours', 'slotDurationMinutes',
    'consultationFee', 'phone', 'officeLocation', 'city', 'state', 'pincode',
    'latitude', 'longitude', 'meetingLink',
  ];
  const update = {};
  allowedFields.forEach((f) => {
    if (req.body[f] !== undefined) {
      let value = req.body[f];
      if (f === 'latitude' || f === 'longitude') {
        if (value === '' || value === null) {
          value = null;
        } else {
          value = Number(value);
          if (!Number.isFinite(value)) throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid location coordinates');
          if (f === 'latitude' && (value < -90 || value > 90)) throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid latitude');
          if (f === 'longitude' && (value < -180 || value > 180)) throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid longitude');
        }
      }
      update[`counselorProfile.${f}`] = value;
    }
  });

  const user = await User.findByIdAndUpdate(req.user._id, { $set: update }, { new: true });
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, sanitizeUser(user), 'Profile updated'));
});

// --- Counselor: view assigned students, sorted by risk (high first) ---
const RISK_WEIGHT = { high: 0, medium: 1, low: 2 };
const getMyAssignedStudents = asyncHandler(async (req, res) => {
  const students = await User.find({ assignedCounselor: req.user._id })
    .select('name email riskLevel riskUpdatedAt lastLogin')
    .lean();
  students.sort((a, b) => RISK_WEIGHT[a.riskLevel] - RISK_WEIGHT[b.riskLevel]);
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, students, 'Assigned students fetched'));
});

// --- Resolve city/state/pincode from GPS coordinates ---
const reverseGeocode = asyncHandler(async (req, res) => {
  const latitude = Number(req.query.latitude);
  const longitude = Number(req.query.longitude);
  if (
    !Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
  ) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Valid latitude and longitude are required');
  }

  const result = await reverseGeocodeCoordinates(latitude, longitude);
  if (!result || (!result.city && !result.state)) {
    throw new ApiError(StatusCodes.BAD_GATEWAY, 'Could not determine your city from GPS coordinates');
  }
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, result, 'Location resolved'));
});

// --- Self profile ---
const updateMyProfile = asyncHandler(async (req, res) => {
  const { name, college, avatarUrl, location } = req.body;
  const update = {
    ...(name && { name }),
    ...(college !== undefined && { college }),
    ...(avatarUrl && { avatarUrl }),
  };

  if (location && typeof location === 'object') {
    const savedLocation = req.user.location?.toObject ? req.user.location.toObject() : (req.user.location || {});
    const nextLocation = {
      city: savedLocation.city || '',
      state: savedLocation.state || '',
      pincode: savedLocation.pincode || '',
      latitude: savedLocation.latitude ?? null,
      longitude: savedLocation.longitude ?? null,
    };
    if (location.city !== undefined) nextLocation.city = String(location.city || '').trim();
    if (location.state !== undefined) nextLocation.state = String(location.state || '').trim();
    if (location.pincode !== undefined) nextLocation.pincode = String(location.pincode || '').trim();
    for (const field of ['latitude', 'longitude']) {
      if (location[field] !== undefined) {
        if (location[field] === '' || location[field] === null) {
          nextLocation[field] = null;
        } else {
          const value = Number(location[field]);
          if (!Number.isFinite(value)) throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid location coordinates');
          if (field === 'latitude' && (value < -90 || value > 90)) throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid latitude');
          if (field === 'longitude' && (value < -180 || value > 180)) throw new ApiError(StatusCodes.BAD_REQUEST, 'Invalid longitude');
          nextLocation[field] = value;
        }
      }
    }
    update.location = nextLocation;
  }

  const user = await User.findByIdAndUpdate(req.user._id, { $set: update }, { new: true });
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, sanitizeUser(user), 'Profile updated'));
});

module.exports = {
  getAllUsers, getUserById, updateUserRole, toggleBanUser, deleteUser, updateMyProfile, getMyAssignedStudents,
  getCounselorDirectory, getCounselorProfile, getCounselorAvailability, updateMyCounselorProfile,
  reverseGeocode,
};