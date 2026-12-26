const { StatusCodes } = require('http-status-codes');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const { getStudentRecommendations } = require('../services/recommendation.service');
const { getRecommendedCounselors } = require('../services/counselorMatch.service');

const getMyRecommendations = asyncHandler(async (req, res) => {
  const recommendations = await getStudentRecommendations(req.user._id);
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, recommendations, 'Recommendations fetched'));
});

const getCounselorMatches = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 3, 1), 5);
  const result = await getRecommendedCounselors(req.user, {
    message: String(req.query.message || '').slice(0, 2000),
    latitude: req.query.latitude,
    longitude: req.query.longitude,
    city: req.query.city,
    limit,
  });
  res.status(StatusCodes.OK).json(new ApiResponse(StatusCodes.OK, result, 'Counselor matches fetched'));
});

module.exports = { getMyRecommendations, getCounselorMatches };
