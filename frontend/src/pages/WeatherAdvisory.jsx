import { useEffect, useState, useCallback, useRef } from 'react';
import {
  MapPin,
  RefreshCw,
  Droplets,
  Sprout,
  Clock,
  Info,
  ChevronDown,
  CloudOff,
} from 'lucide-react';
import useFarmLocation from '../utils/useFarmLocation';
import { cacheWeatherData, getCachedWeatherData, generateWeatherCacheKey, formatTimeAgo } from '../lib/location.js';
import { getUserSession } from '../lib/userSession';
import { useProfile } from '../lib/profileContext.jsx';
import { getPlaceLabel } from '../lib/place';

const SOURCE_LABELS = {
  indian_api_imd: 'Indian Meteorological Department',
  open_meteo: 'Open-Meteo',
};

// Shared page shell so every state (loading, error, data) lines up
function Shell({ children }) {
  return (
    <div className="page-container">
      <div className="wx-wrap">{children}</div>
    </div>
  );
}

function LoadingState() {
  return (
    <Shell>
      <div className="wx-header">
        <div>
          <h1>Weather advisory</h1>
        </div>
      </div>
      <div aria-busy="true">
        <span className="wx-sr">Loading weather advisory…</span>
        <div className="wx-top">
          <div className="skeleton wx-skel-card" />
          <div className="skeleton wx-skel-card" />
        </div>
        <div className="skeleton wx-skel-table" />
      </div>
    </Shell>
  );
}

const isNum = (v) => v !== null && v !== undefined && !Number.isNaN(Number(v));

export default function WeatherAdvisory() {
  const [weatherData, setWeatherData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshCounter, setRefreshCounter] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const isMountedRef = useRef(false);

  // Location hook
  const {
    location,
    loading: locLoading,
    error: locError,
    getCurrentPosition,
    saveLocation,
    loadLocationFromProfile,
  } = useFarmLocation();

  // Profile context
  const { profile, loading: profileLoading, error: profileError } = useProfile();

  // Is mounted ref for cleanup
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Helper function to format date as "Thu, 8 Oct"
  const formatDate = (dateString) => {
    if (!dateString) return '';
    const options = { weekday: 'short', day: 'numeric', month: 'short' };
    try {
      return new Date(dateString).toLocaleDateString(undefined, options);
    } catch (e) {
      return dateString;
    }
  };

  // Helper function to construct display name from location object
  const getDisplayName = (loc) => {
    if (!loc) return 'Your location';
    const parts = [loc.village, loc.district, loc.state].filter(Boolean);
    if (parts.length > 0) {
      return parts.join(', ');
    }
    if (typeof loc.location === 'string' && loc.location.trim() !== '') {
      return loc.location;
    }
    return 'Your location';
  };

  // Load location from profile when component mounts
  useEffect(() => {
    loadLocationFromProfile();
  }, []);

  // Fetch weather data when we have location data (from profile or location hook)
  useEffect(() => {
    const loadWeatherData = async () => {
      const session = await getUserSession();
      if (!session) {
        if (isMountedRef.current) setError('No active session');
        return;
      }
      const token = session.access_token;

      let lat = undefined;
      let lon = undefined;
      let region = undefined;

      // Try to get location from profile first
      if (profile) {
        if (profile.latitude !== null && profile.longitude !== null) {
          lat = profile.latitude;
          lon = profile.longitude;
        } else if (profile.location) {
          region = profile.location;
        }
      }

      // Fallback to location hook data
      if ((lat === undefined || lon === undefined) && location) {
        if (location.latitude !== undefined && location.longitude !== undefined) {
          lat = location.latitude;
          lon = location.longitude;
        } else if (location.location) {
          region = location.location;
        }
      }

      // Final fallback
      if ((lat === undefined || lon === undefined) && !region) {
        region = 'Delhi';
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort();
      }, 15000);

      try {
        await fetchWeatherData({ lat, lon, region, token, signal: controller.signal });
      } catch (err) {
        if (err.name !== 'AbortError') {
          if (isMountedRef.current) {
            console.error('Failed to load weather data:', err);
            setError(`Failed to load weather: ${err.message}`);
          }
        }
      } finally {
        clearTimeout(timeoutId);
        if (isMountedRef.current) setLoading(false);
      }
    };

    loadWeatherData();
  }, [profile, location, refreshCounter]);

  const fetchWeatherData = useCallback(async ({ lat, lon, region, token, signal }) => {
    try {
      setLoading(true);
      setError(null);

      let url = '/api/v1/weather/weather-advisory';
      const params = new URLSearchParams();

      if (lat !== undefined && lon !== undefined) {
        params.append('lat', lat);
        params.append('lon', lon);
      }
      if (region) {
        params.append('region', region);
      }

      if (params.toString()) {
        url += '?' + params.toString();
      }

      const cacheKey = generateWeatherCacheKey({
        latitude: lat,
        longitude: lon,
        location: region,
      });

      // Show cached data immediately if we have it
      const cachedItem = getCachedWeatherData(cacheKey, 30);

      if (cachedItem) {
        if (isMountedRef.current) {
          setWeatherData({
            ...cachedItem.data,
            _isCached: true,
            _cacheTimestamp: cachedItem.timestamp,
          });
        }
      }

      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: signal,
      });

      if (!response.ok) {
        let errorMessage = `Weather API error: ${response.status}`;
        try {
          const errorData = await response.json();
          if (errorData.detail) {
            errorMessage = errorData.detail;
          }
        } catch (e) {
          errorMessage = `${response.status} ${response.statusText}`;
        }

        if (cachedItem) {
          if (isMountedRef.current) {
            setWeatherData(cachedItem.data);
            setError(`Using cached data (${formatTimeAgo((Date.now() - cachedItem.timestamp) / 60000)} ago)`);
          }
          return;
        }

        if (isMountedRef.current) throw new Error(errorMessage);
      }

      const data = await response.json();
      cacheWeatherData(cacheKey, data);

      if (isMountedRef.current) {
        setWeatherData(data);
        if (error && error.includes('Using cached data')) {
          setError(null);
        }
      }
    } catch (err) {
      if (isMountedRef.current) {
        if (err.name === 'AbortError') {
          return;
        }
        const cacheKey = generateWeatherCacheKey({
          latitude: lat,
          longitude: lon,
          location: region,
        });
        const cachedItem = getCachedWeatherData(cacheKey, 30);

        if (cachedItem) {
          setWeatherData(cachedItem.data);
          setError(`Using cached data (${formatTimeAgo((Date.now() - cachedItem.timestamp) / 60000)} ago)`);
        } else {
          setError(err.message);
        }
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [profile, location]);

  const handleRefresh = () => {
    setRefreshCounter((prev) => prev + 1);
  };

  // ----- Page states -----
  if (profileLoading && !profile) return <LoadingState />;

  if (profileError && !profile) {
    return (
      <Shell>
        <div className="wx-card wx-message" style={{ '--card-color': 'var(--color-clay)' }}>
          <CloudOff size={28} aria-hidden="true" />
          <h2>Couldn’t load your profile</h2>
          <p>We need your profile to find your farm location.</p>
          <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </Shell>
    );
  }

  // Only block the page while loading if there is nothing to show yet
  if (loading && !weatherData) return <LoadingState />;

  const isCachedNotice = !!error && error.includes('Using cached data');

  if (error && !isCachedNotice) {
    return (
      <Shell>
        <div className="wx-card wx-message" style={{ '--card-color': 'var(--color-clay)' }}>
          <CloudOff size={28} aria-hidden="true" />
          <h2>Couldn’t load the weather</h2>
          <p>{error}</p>
          <button type="button" className="btn-primary" onClick={handleRefresh}>
            Try again
          </button>
        </div>
      </Shell>
    );
  }

  // If no location is saved, show location setup UI
  if (!location || (location.latitude === undefined && location.longitude === undefined && !location.location)) {
    return (
      <Shell>
        <div className="wx-card wx-setup" style={{ '--card-color': 'var(--color-accent)' }}>
          <span className="wx-setup-icon" aria-hidden="true">
            <MapPin size={24} />
          </span>
          <h2>Set your farm location</h2>
          <p>Get weather advisories for your exact location.</p>

          <button
            type="button"
            className="btn-primary"
            disabled={locLoading}
            onClick={async () => {
              try {
                const pos = await getCurrentPosition();
                await saveLocation({
                  latitude: pos.latitude,
                  longitude: pos.longitude,
                });
                if (pos.latitude !== undefined && pos.longitude !== undefined) {
                  const session = await getUserSession();
                  const token = session?.access_token;
                  if (token) {
                    fetchWeatherData({ lat: pos.latitude, lon: pos.longitude, token });
                  } else {
                    setError('No session token');
                  }
                }
              } catch (err) {
                // Error is handled by the hook's error state
              }
            }}
          >
            {locLoading ? 'Finding your location…' : 'Use my location'}
          </button>

          {locError && (
            <p className="error-text wx-setup-error" role="alert">
              {String(locError)}
            </p>
          )}

          <p className="wx-setup-note">Your location is stored privately in your profile and never shared.</p>
        </div>
      </Shell>
    );
  }

  // ----- Data prepared for display -----
  const current = weatherData?.current;
  const forecast = weatherData?.forecast ?? [];
  const sprayWindows = weatherData?.best_spray_window ?? [];
  const hasData = weatherData && !weatherData.error;

  // Shared scale so temperature bars are comparable across days
  const allTemps = forecast
    .flatMap((d) => [d.min_temp, d.max_temp])
    .filter(isNum)
    .map(Number);
  const tempMin = allTemps.length ? Math.min(...allTemps) : 0;
  const tempMax = allTemps.length ? Math.max(...allTemps) : 0;
  const tempSpan = tempMax - tempMin || 1;

  const hasExtraDetails = forecast.some((d) => isNum(d.uv_index) || isNum(d.et0));
  const placeName = profile ? getPlaceLabel(profile) : getDisplayName(location);

  return (
    <Shell>
      {/* Header */}
      <div className="wx-header">
        <div>
          <h1>Weather advisory</h1>
          <p className="wx-place">
            <MapPin size={15} aria-hidden="true" />
            <span>{placeName}</span>
          </p>
        </div>
        <button
          type="button"
          className={`wx-refresh${loading ? ' is-loading' : ''}`}
          onClick={handleRefresh}
          disabled={loading}
        >
          <RefreshCw size={15} aria-hidden="true" />
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {isCachedNotice && (
        <div className="wx-notice" role="status">
          <Info size={16} aria-hidden="true" />
          <span>{error}. Couldn’t reach the server just now.</span>
        </div>
      )}

      {/* Service-reported error */}
      {weatherData?.error && (
        <div className="wx-card wx-message" style={{ '--card-color': 'var(--color-clay)' }}>
          <CloudOff size={28} aria-hidden="true" />
          <h2>Something went wrong</h2>
          <p>{weatherData.error}</p>
        </div>
      )}

      {hasData && (
        <>
          {/* Now + advisory */}
          <div className="wx-top">
            {current && (
              <section className="wx-card" style={{ '--card-color': 'var(--color-sky)', '--i': 0 }}>
                <h2 className="wx-card-title">Right now</h2>
                <div className="wx-now">
                  <span className="wx-now-temp">
                    {isNum(current.temperature) ? `${Math.round(current.temperature)}°C` : '—'}
                  </span>
                  <div className="wx-now-meta">
                    {current.condition && <span className="wx-now-cond">{current.condition}</span>}
                    {isNum(current.humidity) && (
                      <span className="wx-stat">
                        <Droplets size={15} aria-hidden="true" />
                        {Math.round(current.humidity)}% humidity
                      </span>
                    )}
                  </div>
                </div>
              </section>
            )}

            <section className="wx-card" style={{ '--card-color': 'var(--color-accent)', '--i': 1 }}>
              <h2 className="wx-card-title">
                <Sprout size={18} aria-hidden="true" />
                Farming advisory
              </h2>
              <p className="wx-advisory">{weatherData?.advisory_tip || 'No specific advisory available'}</p>

              {sprayWindows.length > 0 && (
                <div className="wx-spray">
                  <span className="wx-spray-label">
                    <Clock size={14} aria-hidden="true" />
                    Best time to spray
                  </span>
                  <div className="wx-chips">
                    {sprayWindows.slice(0, 5).map((w, i) => (
                      <span className="wx-chip" key={i}>{w}</span>
                    ))}
                    {sprayWindows.length > 5 && (
                      <span className="wx-chip wx-chip-more">+{sprayWindows.length - 5} more</span>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Forecast table */}
          {forecast.length > 0 && (
            <section className="wx-card wx-forecast" style={{ '--card-color': 'var(--color-primary)', '--i': 2 }}>
              <h2 className="wx-card-title">{forecast.length}-day forecast</h2>

              <div className="wx-table-wrap">
                <table className="wx-table">
                  <caption className="wx-sr">
                    Daily forecast with temperature range, chance of rain and wind
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Day</th>
                      <th scope="col">Temperature</th>
                      <th scope="col">Rain</th>
                      <th scope="col" className="wx-col-wind">Wind</th>
                      {showDetails && (
                        <>
                          <th scope="col">UV index</th>
                          <th scope="col">Evaporation (ET0)</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {forecast.map((day, index) => {
                      const lo = isNum(day.min_temp) ? Number(day.min_temp) : isNum(day.max_temp) ? Number(day.max_temp) : null;
                      const hi = isNum(day.max_temp) ? Number(day.max_temp) : lo;
                      const hasBar = lo !== null && hi !== null;
                      const barWidth = hasBar ? Math.max(((hi - lo) / tempSpan) * 100, 8) : 0;
                      const barLeft = hasBar ? Math.min(((lo - tempMin) / tempSpan) * 100, 100 - barWidth) : 0;

                      const prob = isNum(day.rain_probability) ? Math.min(Math.max(Number(day.rain_probability), 0), 100) : null;
                      const mm = isNum(day.rain_mm) ? Math.round(Number(day.rain_mm) * 10) / 10 : null;

                      return (
                        <tr key={index} style={{ '--r': index }}>
                          <th scope="row" className="wx-day">
                            <strong>{formatDate(day.date) || `Day ${index + 1}`}</strong>
                            {day.description && <small>{day.description}</small>}
                          </th>

                          <td>
                            {hasBar ? (
                              <div className="wx-temp">
                                <span className="wx-temp-min">{isNum(day.min_temp) ? `${Math.round(day.min_temp)}°` : ''}</span>
                                <span className="wx-range" aria-hidden="true">
                                  <span className="wx-range-bar" style={{ left: `${barLeft}%`, width: `${barWidth}%` }} />
                                </span>
                                <span className="wx-temp-max">{isNum(day.max_temp) ? `${Math.round(day.max_temp)}°` : ''}</span>
                              </div>
                            ) : (
                              <span className="wx-empty">—</span>
                            )}
                          </td>

                          <td>
                            {prob !== null || mm !== null ? (
                              <div className="wx-rain">
                                {prob !== null && (
                                  <span className="wx-meter" aria-hidden="true">
                                    <span className="wx-meter-fill" style={{ width: `${prob}%` }} />
                                  </span>
                                )}
                                <span className="wx-rain-text">
                                  {prob !== null && <strong>{Math.round(prob)}%</strong>}
                                  {mm !== null && <span>{mm} mm</span>}
                                </span>
                              </div>
                            ) : (
                              <span className="wx-empty">—</span>
                            )}
                          </td>

                          <td className="wx-col-wind">
                            {isNum(day.wind_max) ? `${Math.round(day.wind_max)} km/h` : <span className="wx-empty">—</span>}
                          </td>

                          {showDetails && (
                            <>
                              <td>{isNum(day.uv_index) ? Math.round(day.uv_index) : <span className="wx-empty">—</span>}</td>
                              <td>{isNum(day.et0) ? `${Number(day.et0).toFixed(1)} mm/day` : <span className="wx-empty">—</span>}</td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {hasExtraDetails && (
                <button
                  type="button"
                  className={`wx-toggle${showDetails ? ' is-open' : ''}`}
                  aria-expanded={showDetails}
                  onClick={() => setShowDetails((s) => !s)}
                >
                  {showDetails ? 'Hide extra details' : 'Show UV and evaporation'}
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
              )}
            </section>
          )}

          {weatherData?.source && (
            <p className="wx-source">
              Source: {SOURCE_LABELS[weatherData.source] || 'Global Weather API'}
            </p>
          )}
        </>
      )}
    </Shell>
  );
}