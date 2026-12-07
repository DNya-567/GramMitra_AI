
import { useEffect, useRef, useState } from "react";
import {
  Outlet,
  NavLink,
  useNavigate,
  useLocation
} from "react-router-dom";

import { supabase } from "../api/supabaseClient";

import {
  Home,
  Activity,
  Thermometer,
  Sparkles,
  MessageSquare,
  AlertTriangle,
  DollarSign,
  Building,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Languages,
  Sprout
} from "lucide-react";

// --------------------------------------
// Navigation items
// --------------------------------------

const NAV_ITEMS = [
  { to: "/dashboard", label: "Home", icon: Home },
  { to: "/crop", label: "Crop Recommendation", icon: Activity },
  { to: "/weather", label: "Weather Advisory", icon: Thermometer },
  { to: "/fertilizer", label: "Fertilizer Suggestion", icon: Sparkles },
  { to: "/chatbot", label: "Ask GramMitra", icon: MessageSquare },
  { to: "/complaint", label: "Report a Problem", icon: AlertTriangle },
  { to: "/prices", label: "Market Prices", icon: DollarSign },
  { to: "/schemes", label: "Scheme Guidance", icon: Building }
];

// --------------------------------------
// Responsive sidebar configuration
// --------------------------------------

const DESKTOP_QUERY = "(min-width: 900px)";
const COLLAPSE_KEY = "grammitra_sidebar_collapsed";

// --------------------------------------
// Main App Layout
// --------------------------------------

export default function AppLayout() {
  const [userEmail, setUserEmail] = useState("");

  const [isDesktop, setIsDesktop] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia(DESKTOP_QUERY).matches
  );

  // Remember collapsed sidebar preference
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });

  // Mobile navigation drawer
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();

  const toggleRef = useRef(null);
  const closeRef = useRef(null);
  const wasDrawerOpen = useRef(false);

  // --------------------------------------
  // Detect desktop and mobile screen sizes
  // --------------------------------------

  useEffect(() => {
    const mediaQuery = window.matchMedia(DESKTOP_QUERY);

    const handleResize = (event) => {
      setIsDesktop(event.matches);
    };

    mediaQuery.addEventListener("change", handleResize);

    return () => {
      mediaQuery.removeEventListener("change", handleResize);
    };
  }, []);

  // --------------------------------------
  // Close mobile drawer after navigation
  // --------------------------------------

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, isDesktop]);

  // --------------------------------------
  // Close drawer with Escape key
  // --------------------------------------

  useEffect(() => {
    if (!drawerOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [drawerOpen]);

  // --------------------------------------
  // Manage keyboard focus for mobile drawer
  // --------------------------------------

  useEffect(() => {
    if (drawerOpen) {
      closeRef.current?.focus();
    } else if (wasDrawerOpen.current) {
      toggleRef.current?.focus();
    }

    wasDrawerOpen.current = drawerOpen;
  }, [drawerOpen]);

  // --------------------------------------
  // Supabase authentication session
  // --------------------------------------

  useEffect(() => {
    let mounted = true;

    const loadSession = async () => {
      try {
        const {
          data,
          error
        } = await supabase.auth.getSession();

        if (error) throw error;

        if (mounted) {
          setUserEmail(data.session?.user?.email ?? "");
        }
      } catch (error) {
        console.error("Unable to load user session:", error);
      }
    };

    loadSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? "");
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // --------------------------------------
  // Sidebar toggle
  // --------------------------------------

  const handleToggle = () => {
    if (isDesktop) {
      const nextState = !collapsed;

      setCollapsed(nextState);

      try {
        localStorage.setItem(
          COLLAPSE_KEY,
          nextState ? "1" : "0"
        );
      } catch {
        // Continue without saved preference if storage is unavailable
      }
    } else {
      setDrawerOpen((previous) => !previous);
    }
  };

  // --------------------------------------
  // Logout
  // --------------------------------------

  const handleLogout = async () => {
    try {
      const { error } = await supabase.auth.signOut();

      if (error) throw error;

      setUserEmail("");
      navigate("/login", { replace: true });
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  // --------------------------------------
  // Derived display values
  // --------------------------------------

  const railMode = isDesktop && collapsed;

  const initial = userEmail
    ? userEmail.trim().charAt(0).toUpperCase()
    : "?";

  const rawName = userEmail
    ? userEmail.split("@")[0]
    : "";

  const displayName = rawName
    ? rawName.charAt(0).toUpperCase() + rawName.slice(1)
    : "Your profile";

  const ToggleIcon = isDesktop
    ? collapsed
      ? PanelLeftOpen
      : PanelLeftClose
    : Menu;

  const toggleLabel = isDesktop
    ? collapsed
      ? "Expand sidebar"
      : "Collapse sidebar"
    : "Open menu";

  // --------------------------------------
  // UI
  // --------------------------------------

  return (
    <div className="al-shell">

      {/* Skip navigation */}
      <a className="al-skip" href="#main-content">
        Skip to content
      </a>

      {/* Mobile backdrop */}
      <div
        className={`al-backdrop${drawerOpen ? " is-visible" : ""}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar */}
      <aside
        id="al-sidebar"
        aria-label="Primary navigation"
        aria-hidden={!isDesktop && !drawerOpen}
        className={[
          "al-sidebar",
          isDesktop && collapsed ? "is-collapsed" : "",
          drawerOpen ? "is-open" : ""
        ].filter(Boolean).join(" ")}
      >

        {/* Brand */}
        <div className="al-brand">

          <span className="al-monogram" aria-hidden="true">
            <Sprout size={23} strokeWidth={2.2} />
          </span>

          <span className="al-brand-text">
            <span className="al-wordmark">
              GramMitra
            </span>

            <span className="al-tagline">
              किसान का साथी
            </span>
          </span>

          {/* Mobile close button */}
          <button
            ref={closeRef}
            type="button"
            className="al-close"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            tabIndex={drawerOpen ? 0 : -1}
          >
            <X size={20} aria-hidden="true" />
          </button>

        </div>

        {/* Navigation links */}
        <nav className="al-nav" aria-label="Main menu">

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/dashboard"}
                className={({ isActive }) =>
                  isActive ? "al-link active" : "al-link"
                }
                title={railMode ? item.label : undefined}
              >
                <Icon
                  className="al-icon"
                  size={20}
                  aria-hidden="true"
                />

                <span className="al-label">
                  {item.label}
                </span>
              </NavLink>
            );
          })}

        </nav>

        {/* Sidebar footer */}
        <div className="al-sidebar-footer">

          {/* User profile */}
          <NavLink
            to="/profile"
            className={({ isActive }) =>
              isActive ? "al-profile active" : "al-profile"
            }
            title={railMode ? "Profile" : undefined}
          >

            <span className="al-avatar" aria-hidden="true">
              {initial}
            </span>

            <span className="al-user">

              <span className="al-user-name">
                {displayName}
              </span>

              {userEmail && (
                <span className="al-user-email">
                  {userEmail}
                </span>
              )}

            </span>

            <span className="al-sr">
              Open profile
            </span>

          </NavLink>

          {/* Logout */}
          <button
            type="button"
            className="al-link al-logout"
            onClick={handleLogout}
            title={railMode ? "Log out" : undefined}
          >
            <LogOut
              className="al-icon"
              size={20}
              aria-hidden="true"
            />

            <span className="al-label">
              Log out
            </span>
          </button>

        </div>

      </aside>

      {/* Main application */}
      <div className="al-main">

        {/* Top bar */}
        <header className="al-topbar">

          <div className="al-topbar-left">

            <button
              ref={toggleRef}
              type="button"
              className="al-toggle"
              onClick={handleToggle}
              aria-label={toggleLabel}
              aria-controls="al-sidebar"
              aria-expanded={isDesktop ? !collapsed : drawerOpen}
            >
              <ToggleIcon
                size={22}
                aria-hidden="true"
              />
            </button>

            <span className="al-topbar-brand">
              GramMitra
            </span>

          </div>

          {/* Top bar actions */}
          <div className="al-topbar-right">

            <button
              type="button"
              className="al-lang"
              aria-label="Current language: English"
            >
              <Languages
                size={16}
                aria-hidden="true"
              />
              EN
            </button>

            <NavLink
              to="/profile"
              className="al-topbar-avatar"
              aria-label="Open profile"
            >
              {initial}
            </NavLink>

          </div>

        </header>

        {/* Page content */}
        <main
          id="main-content"
          className="al-content page-content"
          tabIndex={-1}
        >
          <Outlet />
        </main>

      </div>

    </div>
  );
}
