import { useEffect } from "react";
import { useLocation } from "react-router-dom";

// Count a route once per navigation, not twice under React StrictMode.
let lastPath = null;
const pages = { "/": "home", "/restaurant-demo": "demo-mobile", "/restaurant-demo/desktop": "demo-desktop" };

export default function SiteAnalytics() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (lastPath === pathname) return;
    lastPath = pathname;
    const page = pages[pathname];
    if (!import.meta.env.PROD || !page) return;
    // No cookies, visitor identifiers, query strings or referrers are collected.
    fetch("/api/visitor", {
      method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pageview", page }), keepalive: true
    }).catch(() => {});
  }, [pathname]);
  return null;
}
