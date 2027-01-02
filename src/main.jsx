import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";

import App from "./App.jsx";
import Dashboard from "./Dashboard.jsx";
import SiteAnalytics from "./SiteAnalytics.jsx";
import PrivacyNotice from "./PrivacyNotice.jsx";
import RestaurantDemo from "./demo/RestaurantDemo.jsx";
import RestaurantDesktopDemo from "./demo/RestaurantDesktopDemo.jsx";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <SiteAnalytics />
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/privacy" element={<PrivacyNotice />} />
        <Route path="/restaurant-demo" element={<RestaurantDemo />} />
        <Route path="/restaurant-demo/desktop" element={<RestaurantDesktopDemo />} />
      </Routes>
    </BrowserRouter>
  </React.StrictMode>
);
