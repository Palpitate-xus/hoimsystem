const assert = require("node:assert/strict");
const test = require("node:test");
const {
  canManageAccount,
  assignableRoles,
  statusUpdate,
  usernameError,
  passwordError,
} = require("../src/views/system/identityAccess.cjs");

const superAdmin = { user_id: 1, role: "super_admin" };
const admin = { user_id: 2, role: "admin" };
const doctor = {
  user_id: 3,
  username: "synthetic",
  user_role: "doctor",
  disabled: false,
  role_disabled: false,
};
const allow = () => true;

test("a user cannot manage themselves and only super administrators may manage other administrators", () => {
  for (const action of ["policy", "role", "password", "status", "revoke", "delete"]) {
    assert.equal(canManageAccount(superAdmin, { ...doctor, is_self: true }, action, allow), false);
    assert.equal(
      canManageAccount(admin, { ...doctor, user_id: admin.user_id }, action, allow),
      false
    );
    for (const user_role of ["admin", "super_admin"]) {
      assert.equal(canManageAccount(admin, { ...doctor, user_role }, action, allow), false);
    }
    assert.equal(
      canManageAccount(superAdmin, { ...doctor, user_role: "admin" }, action, allow),
      true
    );
    assert.equal(
      canManageAccount(admin, doctor, action, () => false),
      false
    );
    assert.equal(canManageAccount(admin, doctor, action, allow), true);
  }
  for (const action of ["policy", "status"]) {
    assert.equal(
      canManageAccount(superAdmin, { ...doctor, user_role: "super_admin" }, action, allow),
      false
    );
  }
});

test("creation is restricted to staff and assignment respects the administrator's authority", () => {
  const roles = ["doctor", "admin", "super_admin", "patient"].map((key) => ({ key }));
  const keys = (actor, action) => assignableRoles(roles, actor, action).map((role) => role.key);
  assert.deepEqual(keys(admin, "create"), ["doctor"]);
  assert.deepEqual(keys(superAdmin, "create"), ["doctor", "admin"]);
  assert.deepEqual(keys(admin, "role"), ["doctor", "patient"]);
  assert.deepEqual(
    keys(superAdmin, "role"),
    roles.map((role) => role.key)
  );
  assert.equal(
    canManageAccount(admin, null, "create", (code) => code === "POST /api/user/create"),
    true
  );
  assert.equal(canManageAccount({ role: "doctor" }, null, "create", allow), false);
});

test("account status requires both policy grants and an editable, current personal policy", () => {
  for (const method of ["GET", "PUT"]) {
    assert.equal(
      canManageAccount(admin, doctor, "status", (code) => code.startsWith(method)),
      false
    );
  }
  assert.equal(canManageAccount(admin, { ...doctor, role_disabled: true }, "status", allow), false);
  const policy = {
    editable: true,
    version: 17,
    kind: "user",
    key: "3",
    label: "synthetic",
    role: "doctor",
    data_scope: "assigned",
    allowed_permissions: null,
    disabled: false,
  };
  for (const allowed_permissions of [null, [], ["GET /api/clinical/visits", "APP outpatient"]]) {
    assert.deepEqual(statusUpdate(doctor, { ...policy, allowed_permissions }), {
      expected_version: 17,
      disabled: true,
      data_scope: "assigned",
      allowed_permissions,
    });
  }
  assert.equal(
    statusUpdate({ ...doctor, disabled: true }, { ...policy, disabled: true }).disabled,
    false
  );
  for (const change of [
    { disabled: true },
    { key: "4" },
    { role: "nurse" },
    { label: "changed" },
    { editable: false },
  ]) {
    assert.equal(statusUpdate(doctor, { ...policy, ...change }), null);
  }
});

test("staff account inputs enforce username, unicode length and encoded password byte limits", () => {
  for (const value of ["a", "-staff", "123456789012345", "12345678901234567X", "a".repeat(21)]) {
    assert.ok(usernameError(value));
  }
  assert.equal(usernameError("employee.a_1-2"), "");
  assert.ok(passwordError("short", "synthetic"));
  assert.ok(passwordError("1234SYNTHETIC", "synthetic"));
  assert.ok(passwordError("测".repeat(25)));
  assert.equal(passwordError("测".repeat(24), "operator"), "");
  assert.equal(passwordError("123456"), "");
});
