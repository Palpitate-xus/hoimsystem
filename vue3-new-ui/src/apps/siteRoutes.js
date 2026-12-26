import { sites } from "./sites.cjs";

export const currentSite = document.documentElement.dataset.station || "";

export function siteRoutes(routes, id) {
  const root = routes.find((item) => item.path === "/");
  const home = root?.children?.find((item) => item.meta?.station === id);
  if (!home || !Object.hasOwn(sites, id)) {
    return [{ path: "/:pathMatch(.*)*", redirect: "/401" }];
  }
  const pages = [{ ...home, path: "/" }];
  for (const group of routes) {
    for (const page of group.children || []) {
      if (!sites[id].includes(page.name)) continue;
      const path = page.path.startsWith("/") ? page.path : `${group.path}/${page.path}`;
      pages.push({ ...page, path, meta: { ...page.meta, stationParent: group.name } });
    }
  }
  return [...pages, { path: "/:pathMatch(.*)*", redirect: "/404" }];
}
