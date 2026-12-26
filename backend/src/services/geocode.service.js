const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';
const BIGDATACLOUD_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const REQUEST_TIMEOUT_MS = 7000;

const fetchJson = async (url, options = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const reverseGeocodeCoordinates = async (latitude, longitude) => {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(latitude),
    lon: String(longitude),
    addressdetails: '1',
    zoom: '14',
    'accept-language': 'en',
  });
  const nominatim = await fetchJson(`${NOMINATIM_URL}?${params.toString()}`, {
    headers: {
      'User-Agent': 'MindMitra/1.0 (support@mindmitra.app)',
      Accept: 'application/json',
    },
  });

  if (nominatim) {
    const address = nominatim.address || {};
    const city = address.city || address.town || address.village || address.municipality
      || address.state_district || address.county || address.suburb || '';
    if (city || address.state) {
      return {
        city,
        state: address.state || '',
        pincode: address.postcode || '',
        displayName: nominatim.display_name || '',
      };
    }
  }

  const fallbackParams = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    localityLanguage: 'en',
  });
  const fallback = await fetchJson(`${BIGDATACLOUD_URL}?${fallbackParams.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (fallback) {
    const city = fallback.city || fallback.locality || fallback.principalSubdivision || '';
    if (city) {
      return {
        city,
        state: fallback.principalSubdivision || '',
        pincode: fallback.postcode || '',
        displayName: fallback.locality || city,
      };
    }
  }

  return null;
};

module.exports = { reverseGeocodeCoordinates };
