from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.client_ip import client_ip
from app.core.deps import get_current_user
from app.core.security import create_access_token, dummy_verify, hash_password, verify_password
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import ChangePasswordRequest, MeOut, Token
from app.services import login_throttle

# Matches the login_attempts.username column; longer input is cut, not rejected, so it is still counted.
MAX_USERNAME_LENGTH = 255

router = APIRouter(prefix="/auth", tags=["auth"])


def _issue_token(user: User) -> Token:
    token = create_access_token(
        subject=str(user.id), extra_claims={"role": user.role.value, "ver": user.token_version}
    )
    return Token(access_token=token)


@router.post("/login", response_model=Token)
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> Token:
    ip = client_ip(request)
    username = form_data.username[:MAX_USERNAME_LENGTH]
    now = login_throttle.utcnow()
    login_throttle.purge_stale(db, now)
    attempt = login_throttle.acquire(db, username, ip)

    wait = login_throttle.retry_after(attempt, now)
    if wait is not None:
        db.commit()
        # The password is not even checked during a pause — a correct guess must not be confirmed either.
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts",
            headers={"Retry-After": str(wait)},
        )

    user = db.scalar(select(User).where(User.username == form_data.username))
    if user is None:
        dummy_verify(form_data.password)
        ok = False
    else:
        ok = verify_password(form_data.password, user.hashed_password) and user.is_active
    if not ok:
        login_throttle.register_failure(attempt, now)
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect username or password")

    login_throttle.register_success(db, attempt)
    db.commit()
    return _issue_token(user)


@router.get("/me", response_model=MeOut)
def me(current_user: User = Depends(get_current_user)) -> MeOut:
    headed = current_user.headed_department
    # Only teachers have a profile with a name; rector and dean accounts fall back to the username in the UI.
    profile = current_user.teacher_profile
    return MeOut(
        id=current_user.id,
        username=current_user.username,
        email=current_user.email,
        role=current_user.role,
        is_active=current_user.is_active,
        must_change_password=current_user.must_change_password,
        headed_department_id=headed.id if headed is not None else None,
        full_name=profile.full_name if profile is not None else None,
    )


@router.patch("/change-password", response_model=Token)
def change_password(
    payload: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Token:
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.must_change_password = False
    # Ends every other session (a phone left in the staff room, a stolen token); this device stays
    # signed in with the new token returned below. Incremented in SQL, not in Python: a rector's reset
    # landing at the same moment must not be overwritten with the same value, or this new token would
    # survive that reset.
    current_user.token_version = User.token_version + 1
    db.commit()
    db.refresh(current_user)
    return _issue_token(current_user)
