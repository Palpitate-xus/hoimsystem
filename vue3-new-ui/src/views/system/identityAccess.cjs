const policyPath = "/api/access/policies/{kind}/{key}";
const protectedRoles = new Set(["admin", "super_admin"]);
const userActions = {
  create: "create",
  role: "updateRole",
  password: "resetPassword",
  revoke: "revokeSessions",
  delete: "delete",
};

function canManageAccount(actor, row, action, canCall) {
  if (!protectedRoles.has(actor.role)) return false;
  if (action === "create") return canCall("POST /api/user/create");
  if (!row || row.is_self || row.user_id === actor.user_id) return false;
  if (actor.role !== "super_admin" && protectedRoles.has(row.user_role)) return false;

  if (action === "policy" || action === "status") {
    if (row.user_role === "super_admin" || !canCall(`GET ${policyPath}`)) return false;
    if (action === "policy") return canCall("GET /api/access/catalog");
    return !row.role_disabled && typeof row.disabled === "boolean" && canCall(`PUT ${policyPath}`);
  }
  return Object.hasOwn(userActions, action) && canCall(`POST /api/user/${userActions[action]}`);
}

function assignableRoles(roles, actor, action) {
  return roles.filter(({ key }) => {
    if (action === "create" && ["super_admin", "patient"].includes(key)) return false;
    return actor.role === "super_admin" || (actor.role === "admin" && !protectedRoles.has(key));
  });
}

// A status change must preserve any configured role inheritance and grants.
function statusUpdate(row, policy) {
  if (
    !policy?.editable ||
    policy.kind !== "user" ||
    policy.key !== String(row.user_id) ||
    policy.label !== row.username ||
    policy.role !== row.user_role ||
    policy.disabled !== row.disabled ||
    !Number.isInteger(policy.version) ||
    !(policy.allowed_permissions === null || Array.isArray(policy.allowed_permissions))
  ) {
    return null;
  }
  return {
    expected_version: policy.version,
    allowed_permissions: policy.allowed_permissions,
    data_scope: policy.data_scope,
    disabled: !policy.disabled,
  };
}

function usernameError(username) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,19}$/.test(username)) {
    return "请用字母或数字开头，输入 3 至 20 位字母、数字、点、下划线或短横线";
  }
  if (/^(?:[0-9]{15}|[0-9]{17}[0-9Xx])$/.test(username)) return "职工账号不能使用身份证号";
  return "";
}

function passwordError(password, username = "") {
  const min = username ? 12 : 6;
  if ([...password].length < min) return `密码至少 ${min} 位`;
  if (new TextEncoder().encode(password).length > 72) return "密码最多 72 字节";
  if (username && password.toLowerCase().includes(username.toLowerCase()))
    return "密码不能包含账号";
  return "";
}

module.exports = { canManageAccount, assignableRoles, statusUpdate, usernameError, passwordError };
