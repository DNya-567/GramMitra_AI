import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../api/supabaseClient";
import { apiFetch } from "../api/client";
import {
  Edit2,
  Save,
  X,
  Sprout,
  FileText,
  CalendarDays,
  LogOut,
  Phone,
  MapPin,
  Languages,
  Ruler,
  Layers,
  Wheat,
  Check,
  AlertCircle,
  CloudOff,
} from "lucide-react";
import { getPlaceLabel } from "../lib/place";
import { useProfile } from "../lib/profileContext.jsx";

const STATS = [
  { key: "crops_tracked", label: "Crops tracked", icon: Sprout, color: "#33633c", tint: "rgba(51, 99, 60, 0.12)" },
  { key: "reports_filed", label: "Reports filed", icon: FileText, color: "#4a7c96", tint: "rgba(74, 124, 150, 0.14)" },
  { key: "days_active", label: "Days active", icon: CalendarDays, color: "#8a6416", tint: "rgba(217, 164, 65, 0.2)" },
];

const SOIL_TYPES = ["Alluvial", "Black Cotton", "Red Soil", "Laterite", "Sandy", "Loamy", "Clayey"];
const LANGUAGES = ["English", "Hindi", "Marathi"];

const hasValue = (v) => v !== null && v !== undefined;

// Convert an API profile into the values used by the edit form
function toEditableFields(profileData) {
  return {
    farmSize: hasValue(profileData.farm_size_acres) ? String(profileData.farm_size_acres) : "",
    soilType: hasValue(profileData.soil_type) ? profileData.soil_type : "",
    primaryCrop: hasValue(profileData.primary_crop) ? profileData.primary_crop : "",
    phone: hasValue(profileData.phone) ? profileData.phone : "",
    preferredLanguage: hasValue(profileData.preferred_language) ? profileData.preferred_language : "English",
    location: hasValue(profileData.location) ? profileData.location : "",
  };
}

function Shell({ children }) {
  return (
    <div className="page-container">
      <div className="pf-wrap">{children}</div>
    </div>
  );
}

function LoadingState() {
  return (
    <Shell>
      <div aria-busy="true">
        <span className="pf-sr">Loading your profile…</span>
        <div className="skeleton pf-skel-hero" />
        <div className="pf-stats">
          <div className="skeleton pf-skel-stat" />
          <div className="skeleton pf-skel-stat" />
          <div className="skeleton pf-skel-stat" />
        </div>
        <div className="skeleton pf-skel-card" />
      </div>
    </Shell>
  );
}

export default function Profile() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [originalValues, setOriginalValues] = useState({});
  const [editableFields, setEditableFields] = useState({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "" });
  const [error, setError] = useState(null); // API error message (non-401)
  const navigate = useNavigate();
  const { refresh: refreshProfileContext } = useProfile();

  // Helper to check if error is 401 Unauthorized
  const isUnauthorizedError = (err) => {
    const msg = err?.message || "";
    return (
      msg.includes("401") ||
      msg.includes("Unauthorized") ||
      msg.includes("Missing bearer token")
    );
  };

  useEffect(() => {
    let mounted = true;

    const getSessionAndProfile = async () => {
      setLoading(true);
      setError(null);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session && mounted) {
          const userData = {
            email: session.user.email,
            name: session.user.email?.split("@")[0] || "User",
          };
          setUser(userData);

          // Fetch profile data
          try {
            const profileData = await apiFetch("/profile");
            if (mounted) {
              setProfile(profileData);
              setEditableFields(toEditableFields(profileData));
              setLoading(false);
            }
          } catch (err) {
            if (mounted) {
              setLoading(false);
              if (isUnauthorizedError(err)) {
                navigate("/login", { replace: true });
              } else {
                setError("Couldn't load your profile — try again");
                setProfile(null);
                setEditableFields({});
              }
            }
          }
        } else if (mounted) {
          // No session
          setUser(null);
          setProfile(null);
          setEditableFields({});
          setLoading(false);
          navigate("/login", { replace: true });
        }
      } catch (err) {
        if (mounted) {
          setLoading(false);
          setError("Couldn't load your profile — try again");
          setUser(null);
          setProfile(null);
          setEditableFields({});
        }
      }
    };

    getSessionAndProfile();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session && mounted) {
          const userData = {
            email: session.user.email,
            name: session.user.email?.split("@")[0] || "User",
          };
          setUser(userData);
          // Refetch profile without affecting the loading state (because we are already loaded)
          apiFetch("/profile")
            .then((profileData) => {
              if (mounted) {
                setProfile(profileData);
                setEditableFields(toEditableFields(profileData));
                setError(null);
              }
            })
            .catch((err) => {
              if (mounted) {
                console.error("Failed to refetch profile on auth state change:", err);
                setProfile(null);
                setEditableFields({});
                if (isUnauthorizedError(err)) {
                  supabase.auth.signOut();
                  navigate("/login", { replace: true });
                } else {
                  setError("Couldn't load your profile — try again");
                }
              }
            });
        } else if (mounted) {
          // No session
          setUser(null);
          setProfile(null);
          setEditableFields({});
          navigate("/login", { replace: true });
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [navigate]);

  const handleRetry = () => {
    setError(null);
    if (!user) {
      navigate("/login", { replace: true });
      return;
    }
    setLoading(true);
    apiFetch("/profile")
      .then((profileData) => {
        setLoading(false);
        setProfile(profileData);
        setEditableFields(toEditableFields(profileData));
        setError(null);
      })
      .catch((err) => {
        setLoading(false);
        if (isUnauthorizedError(err)) {
          navigate("/login", { replace: true });
        } else {
          setError("Couldn't load your profile — try again");
        }
      });
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage({ text: "", type: "" });
    try {
      const updates = {
        farm_size_acres:
          editableFields.farmSize === "" ? null : parseFloat(editableFields.farmSize),
        soil_type: editableFields.soilType || null,
        primary_crop: editableFields.primaryCrop || null,
        phone: editableFields.phone || null,
        preferred_language: editableFields.preferredLanguage || null,
        location: editableFields.location || null,
      };

      await apiFetch("/profile", {
        method: "PUT",
        body: JSON.stringify(updates),
      });

      // Show the saved values straight away and leave edit mode
      setProfile((prev) => ({ ...(prev || {}), ...updates }));
      setOriginalValues({ ...editableFields });
      setEditMode(false);
      setMessage({ text: "Saved", type: "success" });
      // Keep the rest of the app (dashboard, weather) in sync
      if (refreshProfileContext) refreshProfileContext();

      setTimeout(() => {
        setMessage({ text: "", type: "" });
      }, 2500);
    } catch (err) {
      console.error("Save error:", err);
      setMessage({ text: "Failed to save: " + err.message, type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setEditableFields({ ...originalValues });
    setEditMode(false);
    setMessage({ text: "", type: "" });
  };

  const handleEdit = () => {
    setOriginalValues({ ...editableFields });
    setMessage({ text: "", type: "" });
    setEditMode(true);
  };

  const setField = (key) => (e) =>
    setEditableFields({ ...editableFields, [key]: e.target.value });

  // ----- Page states -----
  if (loading) return <LoadingState />;

  if (error && !profile) {
    return (
      <Shell>
        <div className="pf-card pf-state">
          <CloudOff size={28} aria-hidden="true" />
          <h2>Something went wrong</h2>
          <p className="error-text">{error}</p>
          <button type="button" className="btn-primary" onClick={handleRetry}>
            Retry
          </button>
        </div>
      </Shell>
    );
  }

  if (!user) {
    return (
      <Shell>
        <div className="pf-card pf-state">
          <h2>You’re not signed in</h2>
          <p>Log in to see your profile.</p>
          <button type="button" className="btn-primary" onClick={() => navigate("/login", { replace: true })}>
            Go to log in
          </button>
        </div>
      </Shell>
    );
  }

  // ----- Display values -----
  const rawName = profile?.first_name || profile?.name || user.name;
  const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
  const email = user.email;
  const initials =
    name
      .split(" ")
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase() || "??";

  const detailItems = [
    {
      label: "Farm size",
      icon: Ruler,
      value: hasValue(profile?.farm_size_acres) ? `${profile.farm_size_acres} acres` : "",
    },
    { label: "Soil type", icon: Layers, value: profile?.soil_type ?? "" },
    { label: "Primary crop", icon: Wheat, value: profile?.primary_crop ?? "" },
    { label: "Phone", icon: Phone, value: profile?.phone ?? "" },
    { label: "Preferred language", icon: Languages, value: profile?.preferred_language ?? "" },
    { label: "Location", icon: MapPin, value: profile ? getPlaceLabel(profile) : "" },
  ];

  return (
    <Shell>
      {/* Identity */}
      <section className="pf-hero">
        <div className="pf-avatar" aria-hidden="true">
          <span>{initials}</span>
        </div>
        <div className="pf-id">
          <h1 className="pf-name">{name}</h1>
          <p className="pf-email">{email}</p>
        </div>
        {!editMode && (
          <button type="button" className="pf-edit" onClick={handleEdit} disabled={saving}>
            <Edit2 size={15} aria-hidden="true" />
            Edit profile
          </button>
        )}
      </section>

      {/* Stats */}
      <div className="pf-stats">
        {STATS.map((s, i) => (
          <div
            className="pf-stat"
            key={s.key}
            style={{ "--i": i, "--stat-color": s.color, "--stat-tint": s.tint }}
          >
            <span className="pf-stat-icon" aria-hidden="true">
              <s.icon size={18} />
            </span>
            <span className="pf-stat-value">{profile?.stats?.[s.key] ?? 0}</span>
            <span className="pf-stat-label">{s.label}</span>
          </div>
        ))}
      </div>

      {/* Details */}
      <section className="pf-card pf-details">
        <h2 className="pf-card-title">Your details</h2>

        <div role="status" aria-live="polite">
          {message.text && (
            <div className={`pf-message pf-message-${message.type === "success" ? "success" : "error"}`}>
              {message.type === "success" ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <AlertCircle size={16} aria-hidden="true" />
              )}
              <span>{message.text}</span>
            </div>
          )}
        </div>

        {editMode ? (
          <form
            className="pf-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleSave();
            }}
          >
            <div className="field">
              <label htmlFor="pf-farm-size">Farm size (acres)</label>
              <input
                id="pf-farm-size"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                placeholder="e.g. 2.5"
                value={editableFields.farmSize}
                onChange={setField("farmSize")}
              />
            </div>

            <div className="field">
              <label htmlFor="pf-soil">Soil type</label>
              <select id="pf-soil" value={editableFields.soilType} onChange={setField("soilType")}>
                <option value="">Select soil type</option>
                {SOIL_TYPES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="pf-crop">Primary crop</label>
              <input
                id="pf-crop"
                type="text"
                placeholder="e.g. Wheat"
                value={editableFields.primaryCrop}
                onChange={setField("primaryCrop")}
              />
            </div>

            <div className="field">
              <label htmlFor="pf-phone">Phone</label>
              <input
                id="pf-phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder="10-digit mobile number"
                value={editableFields.phone}
                onChange={setField("phone")}
              />
            </div>

            <div className="field">
              <label htmlFor="pf-language">Preferred language</label>
              <select id="pf-language" value={editableFields.preferredLanguage} onChange={setField("preferredLanguage")}>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="pf-location">Location</label>
              <input
                id="pf-location"
                type="text"
                placeholder="Village, district"
                value={editableFields.location}
                onChange={setField("location")}
              />
              <span className="pf-hint">Used to find your local weather.</span>
            </div>

            <div className="pf-actions">
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? <span className="btn-spinner" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
                {saving ? "Saving…" : "Save changes"}
              </button>
              <button type="button" className="pf-cancel" onClick={handleCancel} disabled={saving}>
                <X size={16} aria-hidden="true" />
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <dl className="pf-list">
            {detailItems.map((item) => (
              <div className="pf-item" key={item.label}>
                <dt>
                  <item.icon size={15} aria-hidden="true" />
                  {item.label}
                </dt>
                <dd>{item.value || <span className="pf-empty">Not added</span>}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* Log out */}
      <div className="pf-footer">
        <button
          type="button"
          className="btn-outline-red pf-logout"
          onClick={async () => {
            await supabase.auth.signOut();
            navigate("/login", { replace: true });
          }}
        >
          <LogOut size={16} aria-hidden="true" />
          Log out
        </button>
      </div>
    </Shell>
  );
}