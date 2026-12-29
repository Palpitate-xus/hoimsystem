"""Staff provisioning, directory queries and audited changes to login identities."""

import datetime
import json
import re

from fastapi import HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from sqlalchemy import String, and_, cast, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import aliased

from app.access_control import _decode_permissions, apply_permissions, effective_permissions, enforce_permission, role_permissions
from app.access_models import AccessPolicy, AccessPolicyAudit
from app.account_authority import lock_account_management
from app.dependencies import ROLE_PATIENT, ROLE_SUPER_ADMIN, VALID_USER_ROLES
from app.event_bus import publish_event
from app.models import Doctor, Patient, User
from app.pagination import paginate
from app.search import literal_text_match, search_words
from app.security import decrypt_transport_password, hash_password


class StaffAccountRequest(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    username: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]{2,19}$")
    password: SecretStr = Field(min_length=1, max_length=512)
    user_role: str


class RevokeSessionsRequest(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    user_id: int = Field(gt=0, lt=2**31)


class AccountRoute(APIRoute):
    """Keep request validation errors from echoing the submitted password."""

    def get_route_handler(self):
        handler = super().get_route_handler()
        if not self.path.endswith(("/user/create", "/user/resetPassword")):
            return handler

        async def validated(request):
            try:
                return await handler(request)
            except RequestValidationError as exc:
                raise HTTPException(422, "请检查账号、角色和密码格式") from exc

        return validated


def directory(db, actor, *, role, page, page_size, keyword, enabled, include_status):
    query = db.query(User.user_id, User.username, User.user_role)
    if include_status or enabled is not None:
        personal, group = aliased(AccessPolicy), aliased(AccessPolicy)
        disabled = func.coalesce(personal.disabled, False)
        role_disabled = func.coalesce(group.disabled, False)
        active = and_(disabled.is_(False), role_disabled.is_(False), User.user_role.in_(VALID_USER_ROLES))
        query = (
            query.outerjoin(personal, and_(personal.kind == "user", personal.subject_key == cast(User.user_id, String(40))))
            .outerjoin(group, and_(group.kind == "role", group.subject_key == User.user_role))
            .add_columns(disabled.label("disabled"), role_disabled.label("role_disabled"), active.label("enabled"))
        )
        if enabled is not None:
            query = query.filter(active.is_(enabled))
    if role:
        query = query.filter(User.user_role == role)
    for word in search_words(keyword):
        conditions = [literal_text_match(User.username, word)]
        if word.isascii() and word.isdecimal() and 0 < int(word) < 2**31:
            conditions.append(User.user_id == int(word))
        query = query.filter(or_(*conditions))
    users, total = paginate(query.order_by(User.user_id), page, page_size)
    data = []
    for row in users:
        item = {"user_id": row.user_id, "username": row.username, "user_role": row.user_role}
        if include_status:
            item.update(enabled=bool(row.enabled), disabled=row.disabled, role_disabled=row.role_disabled, is_self=row.user_id == actor.user_id)
        data.append(item)
    result = {"code": 200, "msg": "success", "data": data}
    if page is not None or page_size is not None:
        result["total"] = total
    return result


def _audit(db, actor, target, action, before, after):
    detail = {"kind": "account", "action": action, "role_before": before, "role_after": after}
    db.add(AccessPolicyAudit(actor_id=actor.user_id, actor=actor.username, subject=f"user:{target.user_id}", action=action, detail=json.dumps(detail, ensure_ascii=False)))


def create_staff(db, actor, req: StaffAccountRequest):
    if req.user_role not in VALID_USER_ROLES - {ROLE_PATIENT, ROLE_SUPER_ADMIN}:
        raise HTTPException(422, "请选择职工角色")
    if re.fullmatch(r"[0-9]{15}|[0-9]{17}[0-9Xx]", req.username):
        raise HTTPException(422, "职工账号不能使用身份证号")
    password = decrypt_transport_password(req.password.get_secret_value())
    if not password or not 12 <= len(password) <= 72 or len(password.encode()) > 72 or req.username.casefold() in password.casefold():
        raise HTTPException(422, "密码需至少 12 位、最多 72 字节，且不能包含账号")
    actor, _ = lock_account_management(db, actor, operation="create", new_role=req.user_role)
    enforce_permission(db, actor, "POST /api/user/create", fresh=True)
    if db.query(User.user_id).filter_by(username=req.username).first() or db.query(Patient.patient_id).filter_by(identity=req.username).first():
        raise HTTPException(409, "该账号已被使用")
    user = User(username=req.username, user_role=req.user_role, password=hash_password(password))
    db.add(user)
    try:
        db.flush()
        data = {"user_id": user.user_id, "username": user.username, "user_role": user.user_role}
        _audit(db, actor, user, "创建职工账号", None, user.user_role)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "该账号已被使用") from exc
    return {"code": 200, "msg": "success", "data": data}


def _personal_policy(db, target):
    return db.query(AccessPolicy).filter_by(kind="user", subject_key=str(target.user_id)).populate_existing().with_for_update().one_or_none()


def _change_role(db, target, new_role, now):
    policy = _personal_policy(db, target)
    if policy:
        if policy.data_scope == "assigned" and new_role not in {"doctor", "director"}:
            raise HTTPException(409, "请先在账号权限中调整本人接诊患者范围")
        if new_role == ROLE_SUPER_ADMIN and (policy.disabled or policy.allowed_json is not None):
            raise HTTPException(409, "请先启用账号并恢复继承角色权限")
        # Explicit account grants can only carry over if both roles permit them.
        if policy.allowed_json is not None:
            previous = effective_permissions(db, target, fresh=True)
            group = db.query(AccessPolicy).filter_by(kind="role", subject_key=new_role).populate_existing().with_for_update(read=True).one_or_none()
            retained = apply_permissions(role_permissions(new_role, _decode_permissions(group)), previous)
            policy.allowed_json = json.dumps(sorted(retained), ensure_ascii=False)
        policy.version += 1
        policy.updated_at = now
    target.user_role = new_role


def _delete_account(db, target):
    if db.query(Doctor.doctor_id).filter_by(user_id=target.user_id).first():
        raise HTTPException(409, "账号关联医生档案，请停用账号")
    policy = _personal_policy(db, target)
    if policy:
        db.delete(policy)
    db.delete(target)


_ACTIONS = {
    "role": ("POST /api/user/updateRole", "调整岗位"),
    "reset_password": ("POST /api/user/resetPassword", "重置密码"),
    "revoke": ("POST /api/user/revokeSessions", "强制退出"),
    "delete": ("POST /api/user/delete", "删除账号"),
}


def change_account(db, actor, user_id, operation, background_tasks, *, new_role=None, new_password=None):
    permission, action = _ACTIONS[operation]
    actor, target = lock_account_management(db, actor, user_id, operation=operation, new_role=new_role)
    enforce_permission(db, actor, permission, fresh=True)
    if not target:
        raise HTTPException(404, "用户不存在")
    now = datetime.datetime.now(datetime.UTC).replace(tzinfo=None)
    before = target.user_role
    if operation == "role":
        if before == new_role:
            return {"code": 200, "msg": "success"}
        _change_role(db, target, new_role, now)
    elif operation == "reset_password":
        target.password = hash_password(new_password)
    if operation == "delete":
        _delete_account(db, target)
    else:
        target.token_invalid_before = now
    _audit(db, actor, target, action, before, None if operation == "delete" else target.user_role)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if operation == "delete":
            raise HTTPException(409, "账号关联业务记录，请停用账号") from exc
        raise
    db.info.pop("access_policy_cache", None)
    background_tasks.add_task(publish_event, "access.policy_changed", {"kind": "user", "key": str(user_id)}, audience_user_ids=[user_id])
    return {"code": 200, "msg": "success"}
