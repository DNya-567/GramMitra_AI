import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Thermometer,
  Sparkles,
  MessageSquare,
  AlertTriangle,
  DollarSign,
  Building,
  MapPin,
  ChevronRight,
  Lightbulb,
} from "lucide-react";
import useFarmLocation from "../utils/useFarmLocation";
import { cacheWeatherData, getCachedWeatherData, generateWeatherCacheKey, formatTimeAgo } from "../lib/location.js";
import { getUserSession } from "../lib/userSession";
import { useProfile } from "../lib/profileContext.jsx";
import { getPlaceLabel } from "../lib/place";

const FEATURES = [
  {
    title: "Crop Recommendation",
    desc: "Get a crop suggestion based on your soil and rainfall.",
    path: "/crop",
    color: "var(--color-primary)",
    icon: Activity
  },
  {
    title: "Weather Advisory",
    desc: "See how the forecast should change your plans.",
    path: "/weather",
    color: "var(--color-sky)",
    icon: Thermometer
  },
  {
    title: "Fertilizer Suggestion",
    desc: "Find the right fertilizer for your crop and soil.",
    path: "/fertilizer",
    color: "var(--color-accent)",
    icon: Sparkles
  },
  {
    title: "Ask GramMitra",
    desc: "Chat in your own language about schemes or crops.",
    path: "/chatbot",
    color: "var(--color-primary)",
    icon: MessageSquare
  },
  {
    title: "Report a Problem",
    desc: "Route electricity, water, or crop issues to the right office.",
    path: "/complaint",
    color: "var(--color-clay)",
    icon: AlertTriangle
  },
  {
    title: "Market Prices",
    desc: "Check today's mandi prices near you.",
    path: "/prices",
    color: "var(--color-sky)",
    icon: DollarSign
  },
  {
    title: "Scheme Guidance",
    desc: "Check eligibility for PM-KISAN, PMFBY, and more.",
    path: "/schemes",
    color: "var(--color-accent)",
    icon: Building
  }
];

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [firstName, setFirstName] = useState("Friend");
  const [weatherData, setWeatherData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const isMountedRef = useRef(false);

  // Location hook
  const { location: locData } = useFarmLocation();

  // Profile context
  const { profile, loading: profileCtxLoading, error: profileCtxError, refetch: refreshProfile } = useProfile();

  // Extract first name from email or profile
  useEffect(() => {
    if (profile) {
      const nameFromProfile =
        profile.first_name ||
        profile.name ||
        (profile.email ? profile.email.split("@")[0] : null) ||
        "Friend";
      const formattedName = nameFromProfile.charAt(0).toUpperCase() + nameFromProfile.slice(1);
      setFirstName(formattedName);
    }
  }, [profile]);

  // Fetch weather data when we have location data (from profile or location hook)
  useEffect(() => {
    isMountedRef.current = true;

    const loadWeatherData = async () => {
      const session = await getUserSession();
      if (!session) {
        if (isMountedRef.current) setError("No active session");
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
      if ((lat === undefined || lon === undefined) && locData) {
        if (locData.latitude !== undefined && locData.longitude !== undefined) {
          lat = locData.latitude;
          lon = locData.longitude;
        } else if (locData.location) {
          region = locData.location;
        }
      }

      // Final fallback
      if ((lat === undefined || lon === undefined) && !region) {
        region = "Delhi";
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort();
      }, 15000);

      try {
        await fetchWeatherData({ lat, lon, region, token, signal: controller.signal });
      } catch (err) {
        if (err.name !== "AbortError") {
          if (isMountedRef.current) {
            console.error("Failed to load weather data:", err);
            setError(`Failed to load weather: ${err.message}`);
          }
        }
      } finally {
        clearTimeout(timeoutId);
        if (isMountedRef.current) setLoading(false);
      }
    };

    loadWeatherData();
    return () => {
      isMountedRef.current = false;
    };
  }, [profile, locData]);

  const fetchWeatherData = useCallback(async ({ lat, lon, region, token, signal }) => {
    try {
      setLoading(true);
      setError(null);

      let url = "/api/v1/weather/weather-advisory";
      const params = new URLSearchParams();

      if (lat !== undefined && lon !== undefined) {
        params.append("lat", lat);
        params.append("lon", lon);
      } else if (region) {
        params.append("region", region);
      }

      if (params.toString()) {
        url += "?" + params.toString();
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
          "Content-Type": "application/json",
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

      const weatherDataJson = await response.json();
      cacheWeatherData(cacheKey, weatherDataJson);

      if (isMountedRef.current) {
        setWeatherData(weatherDataJson);
        if (error && error.includes("Using cached data")) {
          setError(null);
        }
      }
    } catch (err) {
      if (isMountedRef.current) {
        if (err.name === "AbortError") {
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
          console.error("Failed to fetch weather data:", err);
          setError(`Failed to load weather data: ${err.message}`);
        }
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [profile, locData]);

  // ----- Derived display state -----
  const profilePending = profileCtxLoading && !profile;
  const profileFailed = !profilePending && !!profileCtxError && !profile;
  const temp = weatherData?.current?.temperature;
  const hasTemp = temp !== null && temp !== undefined;
  const weatherPending = !weatherData && !error;

  return (
    <div className="page-container">
      <div className="dashboard-wrap">
        {/* Greeting + weather */}
        <div className="greeting-card">
          <div className="greeting-main">
            <div className="greeting-text">
              <span>
                {getGreeting()}, {firstName}!
              </span>
              <span className="wave" aria-hidden="true">👋</span>
            </div>

            <div className="greeting-place">
              {profile ? (
                <>
                  <MapPin size={15} aria-hidden="true" />
                  <span>{getPlaceLabel(profile)}</span>
                </>
              ) : profileFailed ? (
                <>
                  <span className="status-error">Couldn’t load your profile.</span>
                  <button
                    type="button"
                    className="btn-text"
                    onClick={() => {
                      refreshProfile().catch(() => {});
                    }}
                  >
                    Try again
                  </button>
                </>
              ) : (
                <span className="status-muted">Loading profile…</span>
              )}
            </div>
          </div>

          {profile && (
            <div className="location-weather">
              <div className="weather-chip" aria-busy={weatherPending}>
                {weatherData ? (
                  hasTemp ? (
                    <>
                      <span className="weather-temp">{Math.round(temp)}°C</span>
                      <span className="weather-cond">{weatherData.current.condition || "Partly cloudy"}</span>
                      {weatherData._isCached && (
                        <span className="weather-updated">
                          Updated {formatTimeAgo((Date.now() - (weatherData._cacheTimestamp || Date.now())) / 60000)} ago
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="status-muted">Weather data unavailable</span>
                  )
                ) : weatherPending ? (
                  <>
                    <span className="skeleton skeleton-temp" />
                    <span className="skeleton skeleton-cond" />
                  </>
                ) : (
                  <span className="status-muted">Weather data unavailable</span>
                )}
              </div>
            </div>
          )}
        </div>

        <h2 className="dashboard-title">What do you need today?</h2>
        <p className="dashboard-description">Pick a service below to get started.</p>

        <div className="dashboard-grid">
          {FEATURES.map((f, i) => (
            <button
              key={f.path}
              type="button"
              onClick={() => navigate(f.path)}
              className="dashboard-tile"
              style={{ "--i": i, "--tile-color": f.color }}
            >
              <span className="tile-top">
                <span className="feature-icon-badge" style={{ backgroundColor: f.color }}>
                 <f.icon
                   size={22}
                   color={
                     f.color === "var(--color-accent)"
                       ? "var(--color-ink)"
                       : "#fff"
                   }
                   aria-hidden="true"
                 />
                </span>
                <ChevronRight className="tile-chevron" size={18} aria-hidden="true" />
              </span>
              <span className="tile-body">
                <span className="feature-title">{f.title}</span>
                <span className="feature-desc">{f.desc}</span>
              </span>
            </button>
          ))}
        </div>

        {/* Tip of the day */}
        <div className="tip-card">
          <span className="tip-icon" aria-hidden="true">
            <Lightbulb size={20} />
          </span>
          <div>
            <div className="tip-card-label">Tip of the day</div>
            <p className="tip-card-text">
              For better crop yield, ensure proper soil preparation by tilling to a depth of 6-8 inches and adding organic compost before planting.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}