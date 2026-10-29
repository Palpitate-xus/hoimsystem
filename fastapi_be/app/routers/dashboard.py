"""Homepage dashboard with live, role-scoped aggregates."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.dashboard import build_dashboard
from app.database import get_db
from app.dependencies import get_current_user
from app.models import User

router = APIRouter()


@router.get("/dashboard/overview")
def dashboard_overview(response: Response, days: int = Query(7), current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if days not in {7, 30}:
        raise HTTPException(422, "驾驶舱统计区间仅支持7天或30天")
    response.headers["Cache-Control"] = "private, no-store"
    return {"code": 200, "msg": "success", "data": build_dashboard(db, current_user, days)}
