from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

from app.core.config import DEFAULT_SETTINGS, Settings
from app.core.errors import DuplicateError, ServiceError
from app.core.models import ExternalIdentity, Session, User, UserSettings
from app.core.security import (
    hash_password,
    new_id,
    new_token,
    now_utc,
    sha256_hex,
    verify_password,
)
from app.modules.auth.oauth import OAuthProfile
from app.modules.auth.schemas import (
    AuthResponse,
    DisplayNamePayload,
    IdentityOut,
    LoginPayload,
    PasswordChangePayload,
    PasswordSetPayload,
    RegisterPayload,
    SettingsOut,
    SettingsPatch,
    UserOut,
)
from app.repositories.base import Repositories


class OAuthConflictError(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


@dataclass
class SessionBundle:
    user: User
    session: Session
    raw_token: str


class AuthService:
    def __init__(self, repos: Repositories, settings: Settings) -> None:
        self.repos = repos
        self.settings = settings

    @property
    def session_ttl(self) -> timedelta:
        return timedelta(days=self.settings.session_ttl_days)

    # --- sessions ---------------------------------------------------------
    async def _create_session(self, user_id: str, user_agent: str = "") -> SessionBundle:
        now = now_utc()
        raw_token = new_token(32)
        session = Session(
            id=new_id(),
            user_id=user_id,
            token_hash=sha256_hex(raw_token),
            csrf_token=new_token(24),
            user_agent=user_agent[:300],
            created_at=now,
            last_used_at=now,
            expires_at=now + self.session_ttl,
        )
        await self.repos.sessions.create(session)
        return SessionBundle(
            user=await self._get_user(user_id), session=session, raw_token=raw_token
        )

    async def _get_user(self, user_id: str) -> User:
        user = await self.repos.users.get_by_id(user_id)
        if user is None:
            raise ServiceError(401, "Сессия недействительна")
        return user

    async def resolve_session(self, raw_token: str | None) -> tuple[User, Session] | None:
        if not raw_token:
            return None
        session = await self.repos.sessions.get_by_token_hash(sha256_hex(raw_token))
        if session is None or session.revoked_at is not None:
            return None
        now = now_utc()
        if session.expires_at <= now:
            return None
        user = await self.repos.users.get_by_id(session.user_id)
        if user is None:
            return None

        # Extend the session on activity, throttled to at most one write per hour.
        ttl = self.session_ttl
        if session.last_used_at + timedelta(hours=1) <= now or (
            session.expires_at - now < ttl - timedelta(hours=1)
        ):
            session.last_used_at = now
            session.expires_at = now + ttl
            await self.repos.sessions.update(session)
        return user, session

    async def build_auth_response(self, user: User, session: Session) -> AuthResponse:
        identities = await self.repos.identities.list_by_user(user.id)
        return AuthResponse(
            user=UserOut(
                id=user.id,
                email=user.email,
                display_name=user.display_name,
                has_password=user.password_hash is not None,
                created_at=user.created_at,
            ),
            identities=[
                IdentityOut(
                    provider=item.provider,
                    linked_at=item.linked_at,
                    email_at_provider=item.email_at_provider,
                )
                for item in identities
            ],
            settings=SettingsOut(**user.settings.model_dump()),
            csrf_token=session.csrf_token,
        )

    # --- local accounts ---------------------------------------------------
    async def register(self, payload: RegisterPayload, user_agent: str = "") -> SessionBundle:
        email = str(payload.email).strip().lower()
        if await self.repos.users.get_by_email(email):
            raise ServiceError(409, "Аккаунт с таким email уже существует")
        now = now_utc()
        user = User(
            id=new_id(),
            email=email,
            password_hash=hash_password(payload.password),
            display_name=payload.display_name.strip(),
            settings=UserSettings(**DEFAULT_SETTINGS),
            created_at=now,
            updated_at=now,
        )
        try:
            await self.repos.users.create(user)
        except DuplicateError as exc:
            raise ServiceError(409, "Аккаунт с таким email уже существует") from exc
        try:
            return await self._create_session(user.id, user_agent)
        except Exception:
            await self.repos.users.delete(user.id)
            raise

    async def authenticate(self, payload: LoginPayload, user_agent: str = "") -> SessionBundle:
        email = str(payload.email).strip().lower()
        user = await self.repos.users.get_by_email(email)
        if user is None or not user.password_hash:
            raise ServiceError(401, "Неверный email или пароль")
        if not verify_password(payload.password, user.password_hash):
            raise ServiceError(401, "Неверный email или пароль")
        return await self._create_session(user.id, user_agent)

    async def logout(self, session: Session) -> None:
        await self.repos.sessions.revoke(session.id, now_utc())

    async def _rotate_session(self, user: User, session: Session) -> SessionBundle:
        now = now_utc()
        raw_token = new_token(32)
        session.token_hash = sha256_hex(raw_token)
        session.csrf_token = new_token(24)
        session.last_used_at = now
        session.expires_at = now + self.session_ttl
        await self.repos.sessions.update(session)
        await self.repos.sessions.revoke_all_for_user(user.id, now, except_session_id=session.id)
        return SessionBundle(user=user, session=session, raw_token=raw_token)

    async def change_password(
        self, user: User, session: Session, payload: PasswordChangePayload
    ) -> SessionBundle:
        if not user.password_hash:
            raise ServiceError(422, "Пароль ещё не задан", field="current_password")
        if not verify_password(payload.current_password, user.password_hash):
            raise ServiceError(422, "Неверный текущий пароль", field="current_password")
        user.password_hash = hash_password(payload.new_password)
        user.updated_at = now_utc()
        await self.repos.users.update(user)
        return await self._rotate_session(user, session)

    async def set_password(
        self, user: User, session: Session, payload: PasswordSetPayload
    ) -> SessionBundle:
        if not user.email:
            raise ServiceError(409, "Email не указан: задать пароль нельзя")
        if user.password_hash:
            raise ServiceError(409, "Пароль уже задан")
        user.password_hash = hash_password(payload.new_password)
        user.updated_at = now_utc()
        await self.repos.users.update(user)
        return await self._rotate_session(user, session)

    async def update_display_name(self, user: User, payload: DisplayNamePayload) -> User:
        name = payload.display_name.strip()
        if not name:
            raise ServiceError(422, "Имя не может быть пустым", field="display_name")
        user.display_name = name
        user.updated_at = now_utc()
        return await self.repos.users.update(user)

    async def update_settings(self, user: User, patch: SettingsPatch) -> User:
        data = user.settings.model_dump()
        changes = patch.model_dump(exclude_unset=True, exclude_none=True)
        data.update(changes)
        user.settings = UserSettings(**data)
        user.updated_at = now_utc()
        return await self.repos.users.update(user)

    async def delete_account(self, user: User, payload_password: str | None) -> None:
        if user.password_hash:
            if not payload_password:
                raise ServiceError(422, "Введите текущий пароль", field="password")
            if not verify_password(payload_password, user.password_hash):
                raise ServiceError(422, "Неверный пароль", field="password")
        await self.repos.characters.delete_by_owner(user.id)
        await self.repos.identities.delete_by_user(user.id)
        await self.repos.sessions.delete_by_user(user.id)
        await self.repos.users.delete(user.id)

    # --- external identities / OAuth --------------------------------------
    async def unlink_identity(self, user: User, provider: str) -> None:
        identities = await self.repos.identities.list_by_user(user.id)
        identity = next((item for item in identities if item.provider == provider), None)
        if identity is None:
            raise ServiceError(404, "Способ входа не привязан")
        if user.password_hash is None and len(identities) <= 1:
            raise ServiceError(409, "Нельзя отвязать единственный способ входа")
        await self.repos.identities.delete_by_user_provider(user.id, provider)

    async def link_identity(self, user_id: str, profile: OAuthProfile) -> ExternalIdentity:
        user = await self.repos.users.get_by_id(user_id)
        if user is None:
            raise OAuthConflictError("user_missing")
        existing = await self.repos.identities.get(profile.provider, profile.provider_user_id)
        if existing is not None:
            if existing.user_id == user_id:
                return existing
            raise OAuthConflictError("already_linked_other")
        already_for_user = await self.repos.identities.get_by_user_provider(
            user_id, profile.provider
        )
        if already_for_user is not None:
            raise OAuthConflictError("provider_already_linked")
        now = now_utc()
        identity = ExternalIdentity(
            id=new_id(),
            user_id=user_id,
            provider=profile.provider,
            provider_user_id=profile.provider_user_id,
            email_at_provider=profile.email,
            linked_at=now,
        )
        try:
            return await self.repos.identities.create(identity)
        except DuplicateError as exc:
            raise OAuthConflictError("already_linked_other") from exc

    async def oauth_login(self, profile: OAuthProfile, user_agent: str = "") -> SessionBundle:
        identity = await self.repos.identities.get(profile.provider, profile.provider_user_id)
        if identity is not None:
            user = await self.repos.users.get_by_id(identity.user_id)
            if user is None:
                raise ServiceError(503, "Аккаунт для внешнего входа не найден")
            return await self._create_session(user.id, user_agent)

        if profile.email:
            existing = await self.repos.users.get_by_email(profile.email)
            if existing is not None:
                # Never auto-link by email: user must sign in and link explicitly.
                raise OAuthConflictError("email_conflict")

        now = now_utc()
        user = User(
            id=new_id(),
            email=profile.email,
            password_hash=None,
            display_name=profile.display_name.strip()[:100] or "Пользователь",
            settings=UserSettings(**DEFAULT_SETTINGS),
            created_at=now,
            updated_at=now,
        )
        created_user = False
        try:
            await self.repos.users.create(user)
            created_user = True
            await self.repos.identities.create(
                ExternalIdentity(
                    id=new_id(),
                    user_id=user.id,
                    provider=profile.provider,
                    provider_user_id=profile.provider_user_id,
                    email_at_provider=profile.email,
                    linked_at=now,
                )
            )
        except DuplicateError as exc:
            if created_user:
                await self.repos.users.delete(user.id)
            # Concurrent first login with the same identity: use the winner.
            identity = await self.repos.identities.get(profile.provider, profile.provider_user_id)
            if identity is not None:
                existing_user = await self.repos.users.get_by_id(identity.user_id)
                if existing_user is not None:
                    return await self._create_session(existing_user.id, user_agent)
            raise ServiceError(409, "Не удалось завершить вход через провайдера") from exc
        except Exception:
            if created_user:
                await self.repos.users.delete(user.id)
            raise
        return await self._create_session(user.id, user_agent)
