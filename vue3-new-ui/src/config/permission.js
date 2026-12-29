import router, { asyncRoutes } from "@/router";
import { identityPages, identityRoutes, identityTitle } from "@/apps/identity";
import { siteUrl } from "@/apps/sites.cjs";
import store from "@/store";
import { currentSite, siteRoutes } from "@/apps/siteRoutes";
import eventBus from "@/utils/eventBus";
import VabProgress from "nprogress";
import "nprogress/nprogress.css";
import getPageTitle from "@/utils/pageTitle";
import {
  authentication,
  loginInterception,
  progressBar,
  recordRoute,
  routesWhiteList,
} from "@/config";

VabProgress.configure({ easing: "ease", speed: 500, trickleSpeed: 200, showSpinner: false });
const denied = (route) => {
  if (routesWhiteList.includes(route.path)) return false;
  if (currentSite === "iam") {
    return route.meta?.identity && !identityPages(store).some((page) => page.name === route.name);
  }
  const names = store.getters["user/authorization"]?.denied_route_names || [];
  return (
    [route, ...(route.matched || [])].some(
      (item) => (item.name && names.includes(item.name)) || names.includes(item.meta?.stationParent)
    ) ||
    (currentSite && names.includes(stationHome?.name))
  );
};
const stationHome =
  currentSite &&
  asyncRoutes
    .find((route) => route.path === "/")
    .children.find((route) => route.meta?.station === currentSite);
async function updateRoutes() {
  const routes =
    authentication === "all"
      ? await store.dispatch("routes/setAllRoutes")
      : await store.dispatch("routes/setRoutes", store.getters["user/permissions"]);
  const registered =
    currentSite === "iam"
      ? identityRoutes(store)
      : currentSite
        ? siteRoutes(routes || [], currentSite)
        : routes || [];
  registered.forEach((route) => router.addRoute(route));
}
let refreshing;
function refreshAccess(event) {
  if (event?.token && event.token !== store.getters["user/accessToken"]) return;
  if (!store.getters["user/accessToken"] || !store.getters["user/authorization"] || refreshing)
    return refreshing;
  const token = store.getters["user/accessToken"];
  const version = store.getters["user/authorization"].version;
  refreshing = store
    .dispatch("user/refreshAuthorization")
    .then(async (snapshot) => {
      if (!snapshot || snapshot.version === version || token !== store.getters["user/accessToken"])
        return;
      await updateRoutes();
      if (denied(router.currentRoute.value)) await router.replace("/401");
    })
    .catch((error) => {
      // access/me is available to every active account, even when all apps are disabled.
      if (error.response?.status === 403 && store.getters["user/accessToken"] === token) {
        store.dispatch("user/resetAccessToken");
        location.reload();
      }
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}
eventBus.on("access-denied", refreshAccess);
eventBus.on("clinical-event", (event) => {
  if (event.type === "access.policy_changed") refreshAccess();
});

// Policy events cover active sessions. A suspended tab or an account without
// event permissions also rechecks on return and once a minute while visible.
function checkVisibleSession() {
  if (
    document.visibilityState === "visible" &&
    store.getters["user/accessToken"]?.startsWith("web_")
  ) {
    refreshAccess();
  }
}
document.addEventListener("visibilitychange", checkVisibleSession);
window.addEventListener("pageshow", (event) => {
  if (event.persisted) checkVisibleSession();
});
window.setInterval(checkVisibleSession, 60000);

router.beforeEach(async (to, from, next) => {
  // An old bookmark may have been opened in this tab or pasted after login.
  // Resolve only known sites. Never carry query parameters to another document.
  const oldSite = !currentSite && /^\/apps\/([a-z]+)\/?$/.exec(to.path);
  const destination = oldSite && siteUrl(oldSite[1]);
  if (destination) {
    window.location.replace(destination);
    return;
  }
  if (progressBar) VabProgress.start();
  document.title = getPageTitle(to.meta.title);
  const hasToken = !loginInterception || store.getters["user/accessToken"];
  if (!hasToken) {
    next(
      routesWhiteList.includes(to.path)
        ? undefined
        : recordRoute
          ? { path: "/login", query: { redirect: to.fullPath } }
          : "/login"
    );
  } else if (to.path === "/login") {
    next("/");
  } else if (store.getters["user/permissions"]?.length) {
    next(denied(to) ? "/401" : undefined);
  } else {
    try {
      const permissions = !loginInterception
        ? (await store.dispatch("user/setPermissions", ["admin"]), ["admin"])
        : await store.dispatch("user/getUserInfo");
      if (!permissions) throw new Error("获取用户权限失败");
      await updateRoutes();
      const resolved = router.resolve(to.fullPath);
      next(denied(resolved) ? "/401" : { ...to, replace: true });
    } catch {
      await store.dispatch("user/resetAccessToken");
      next({ path: "/login", query: { redirect: to.fullPath } });
    }
  }
  if (progressBar) VabProgress.done();
});
router.afterEach((to, from, failure) => {
  if (currentSite && !failure) {
    const name = currentSite === "iam" ? identityTitle : stationHome?.meta?.title || "临床工作站";
    document.title = to.meta.title && to.meta.title !== name ? to.meta.title + " · " + name : name;
    if (to.path === "/" && location.hash === "#/") {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  }
  if (progressBar) VabProgress.done();
});
