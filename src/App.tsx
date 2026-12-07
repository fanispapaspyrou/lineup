import { useLayoutEffect } from "react";
import { Route, Routes, useLocation } from "react-router";
import { AppHome } from "./pages/AppHome.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { Landing } from "./pages/Landing.tsx";
import { Onboarding } from "./pages/Onboarding.tsx";
import { Privacy } from "./pages/Privacy.tsx";
import { Sources } from "./pages/Sources.tsx";

/** A new page starts at its top (the long onboarding form would otherwise open the feed mid-way).
 * Keyed on the path only, so changing feed filters keeps the scroll position. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/app" element={<AppHome />} />
        <Route path="/sources" element={<Sources />} />
        <Route path="/privacy" element={<Privacy />} />
      </Routes>
    </>
  );
}
