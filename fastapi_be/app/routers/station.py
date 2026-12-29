"""Authenticated worklists and coordination tasks. Clinical writes stay in their own routers."""

from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.access_control import enforce_permission
from app.database import get_db
from app.dependencies import CLINICAL_ROLES, LAB_ROLES, NURSING_ROLES, PHARMACY_ROLES, require_roles
from app.models import User
from app.station_board import board, ensure_record, stamp
from app.station_history import recent_history
from app.station_models import StationEvent, StationTask
from app.station_sites import SITES, Station

router = APIRouter()
STATION_ROLES = {*CLINICAL_ROLES, *LAB_ROLES, *NURSING_ROLES, *PHARMACY_ROLES}


class Reference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    station: Station
    record_id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,36}$")
    patient_id: int = Field(gt=0, le=2147483647)


class NewTask(Reference):
    kind: str = Field(min_length=1, max_length=24)
    priority: int = Field(ge=0, le=1)
    minutes: Literal[15, 30, 60, 120, 240, 480, 1440, 4320, 10080]
    note: str = Field(default="", max_length=300)


class Change(Reference):
    task_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    version: int = Field(gt=0, le=2147483646)
    action: Literal["claim", "release", "finish", "cancel"]
    note: str = Field(default="", max_length=300)


def result(response, data):
    response.headers["Cache-Control"] = "private, no-store"
    return {"code": 200, "msg": "success", "data": data}


def _tasks(db, ref):
    return db.query(StationTask).filter_by(station=ref.station, record_id=ref.record_id, patient_id=ref.patient_id)


def _actions(task, user):
    if not task.active:
        return []
    if task.owner == user.auth_subject:
        return ["finish", "release"]
    if task.owner is not None:
        return []
    return ["claim", "cancel"] if task.creator == user.auth_subject else ["claim"]


def _event(db, task_id, version, action, user, note, now):
    db.add(StationEvent(task_id=task_id, version=version, action=action, actor=user.auth_subject, actor_name=user.username, note=note, happened_at=now))


@router.get("/station/board")
def get_board(
    station: Station,
    response: Response,
    lane: str = Query("auto", max_length=12),
    page: int = Query(1, ge=1, le=100000),
    current_user: User = Depends(require_roles(*STATION_ROLES)),
    db: Session = Depends(get_db),
):
    return result(response, board(db, current_user, station, lane, page))


@router.post("/station/context")
def get_context(ref: Reference, response: Response, current_user: User = Depends(require_roles(*STATION_ROLES)), db: Session = Depends(get_db)):
    ensure_record(db, current_user, ref)
    now = datetime.now()
    site = SITES[ref.station]
    tasks = _tasks(db, ref)
    active = tasks.filter(StationTask.active == 1).order_by(StationTask.priority.desc(), StationTask.due_at).all()
    events = (
        db.query(StationEvent, StationTask.kind)
        .join(StationTask, StationTask.id == StationEvent.task_id)
        .filter(StationTask.station == ref.station, StationTask.record_id == ref.record_id, StationTask.patient_id == ref.patient_id)
        .order_by(StationEvent.happened_at.desc(), StationEvent.id.desc())
        .limit(20)
        .all()
    )
    return result(
        response,
        {
            "history": recent_history(db, current_user, ref),
            "kinds": {key: title for key, title in site.kinds.items() if key not in {t.kind for t in active}},
            "tasks": [
                {
                    "id": t.id,
                    "version": t.version,
                    "title": site.kinds[t.kind],
                    "owner": t.owner_name,
                    "priority": t.priority,
                    "due": stamp(t.due_at),
                    "late": t.due_at < now,
                    "note": t.note,
                    "actions": _actions(t, current_user),
                }
                for t in active
            ],
            "events": [{"id": e.id, "title": site.kinds[kind], "action": e.action, "actor": e.actor_name, "time": stamp(e.happened_at), "note": e.note} for e, kind in events],
        },
    )


@router.post("/station/task/create")
def create_task(req: NewTask, response: Response, current_user: User = Depends(require_roles(*STATION_ROLES)), db: Session = Depends(get_db)):
    enforce_permission(db, current_user, "POST /api/station/context")
    ensure_record(db, current_user, req)
    if req.kind not in SITES[req.station].kinds:
        raise HTTPException(422, "请选择当前工作站的跟进事项")
    now = datetime.now()
    task = StationTask(
        station=req.station,
        record_id=req.record_id,
        patient_id=req.patient_id,
        kind=req.kind,
        creator=current_user.auth_subject,
        active=1,
        version=1,
        priority=req.priority,
        note=req.note,
        created_at=now,
        due_at=now + timedelta(minutes=req.minutes),
    )
    try:
        db.add(task)
        db.flush()
        identifier = task.id
        _event(db, identifier, 1, "create", current_user, req.note, now)
        db.commit()
    except IntegrityError as error:
        db.rollback()
        if _tasks(db, req).filter_by(kind=req.kind, active=1).first():
            raise HTTPException(409, "已有同类跟进事项，请刷新") from error
        raise
    return result(response, {"id": identifier, "version": 1})


@router.post("/station/task/transition")
def change_task(req: Change, response: Response, current_user: User = Depends(require_roles(*STATION_ROLES)), db: Session = Depends(get_db)):
    enforce_permission(db, current_user, "POST /api/station/context")
    ensure_record(db, current_user, req)
    query = _tasks(db, req).filter_by(id=req.task_id, version=req.version, active=1)
    task = query.first()
    if task is None:
        raise HTTPException(409, "事项已更新，请刷新")
    if req.action not in _actions(task, current_user):
        raise HTTPException(403, "当前账号不能执行该操作")
    if req.action in ("finish", "cancel") and not req.note:
        raise HTTPException(422, "请填写跟进结果或取消原因")
    now = datetime.now()
    values = {"version": req.version + 1}
    if req.action == "claim":
        values.update(owner=current_user.auth_subject, owner_name=current_user.username)
    elif req.action == "release":
        values.update(owner=None, owner_name=None)
    else:
        values.update(active=None, closed_at=now)
    # The versioned update and matching event must succeed in one transaction.
    if query.update(values, synchronize_session=False) != 1:
        db.rollback()
        raise HTTPException(409, "事项已被其他人更新，请刷新")
    _event(db, req.task_id, req.version + 1, req.action, current_user, req.note, now)
    db.commit()
    return result(response, {"id": req.task_id, "version": req.version + 1})
