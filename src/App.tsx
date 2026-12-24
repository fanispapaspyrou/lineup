import { useLayoutEffect } from "react";
import { Route, Routes, useLocation } from "react-router";
import { Analytics } from "./components/Analytics.tsx";
import { useSession } from "./lib/session-context.ts";
import { noteRoute } from "./lib/auth.ts";
import { AppHome } from "./pages/AppHome.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { Landing } from "./pages/Landing.tsx";
import { Onboarding } from "./pages/Onboarding.tsx";
import { ForgotPassword, ResetPassword } from "./pages/PasswordPages.tsx";
import { Privacy } from "./pages/Privacy.tsx";
import { SeoIndexPage, SeoPage } from "./pages/SeoPages.tsx";
import { Sources } from "./pages/Sources.tsx";
import { ALL_SEO_PAGES, GUIDES_INDEX } from "./seo/pages.ts";

/** A new page starts at its top (the long onboarding form would otherwise open the feed mid-way).
 * Keyed on the path only, so changing feed filters keeps the scroll position. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    noteRoute(pathname);
  }, [pathname]);
  return null;
}

export function App() {
  // A different tab can switch accounts without an intermediate signed-out render.
  const session = useSession();
  const account = session.status === "signed-in" ? session.session.user.id : null;
  return (
    <>
      <ScrollToTop />
      <Analytics />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/onboarding" element={<Onboarding key={account} />} />
        <Route path="/app" element={<AppHome key={account} />} />
        <Route path="/sources" element={<Sources key={account} />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path={GUIDES_INDEX.path} element={<SeoIndexPage />} />
        {ALL_SEO_PAGES.map((page) => (
          <Route key={page.path} path={page.path} element={<SeoPage page={page} />} />
        ))}
      </Routes>
    </>
  );
}
