export const identityTitle = "统一用户管理";

const pages = [
  {
    path: "/users",
    name: "IdentityUsers",
    component: () => import("@/views/system/IdentityUsers.vue"),
    meta: { title: "用户管理", identity: "GET /api/user/getList" },
  },
  {
    path: "/permissions",
    name: "IdentityPermissions",
    component: () => import("@/views/system/permission.vue"),
    props: (route) => ({ iam: true, userId: route.query.user_id }),
    meta: { title: "权限分配", identity: "GET /api/access/catalog" },
  },
];

export function identityPages(store) {
  const roles = store.getters["user/permissions"] || [];
  const codes = store.getters["user/authorization"]?.permission_codes || [];
  if (!roles.some((role) => role === "admin" || role === "super_admin")) return [];
  return pages.filter((page) => codes.includes(page.meta.identity));
}

export function identityRoutes(store) {
  return [
    {
      path: "/",
      name: "IdentityHome",
      redirect: () => identityPages(store)[0]?.path || "/401",
    },
    ...pages,
    { path: "/:pathMatch(.*)*", name: "IdentityUnknown", redirect: "/404" },
  ];
}
