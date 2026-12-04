import pytest
from datetime import datetime, timedelta
from fastapi import FastAPI
from httpx import AsyncClient
from jose import jwt
from sqlalchemy.orm import Session
from models.user import User, UserRole
from models.organisation import Organisation
from models.member_type import MemberType
from models.peer_group import PeerGroup
from middleware import SECRET_KEY, ALGORITHM, create_access_token
from services.benchmark_service import get_benchmark_service

pytestmark = pytest.mark.asyncio


def _get_or_create_test_org(session: Session) -> Organisation:
    org = session.query(Organisation).first()
    if not org:
        org = Organisation(code="TEST", name="Test Org", active=True)
        session.add(org)
        session.commit()
        session.refresh(org)
    return org


@pytest.fixture
def secretariat_admin_token(session: Session) -> str:
    """Fixture returning valid JWT token for a secretariat_admin user."""
    user = (
        session.query(User)
        .filter(User.role == UserRole.secretariat_admin)
        .first()
    )
    if not user:
        org = _get_or_create_test_org(session)
        user = User(
            name="Secretariat Admin Test",
            email="secretariat_admin_test@akvo.org",
            phone_number="12345",
            password="hashed_pw",
            role=UserRole.secretariat_admin,
            approved=True,
            organisation=org.id,
        )
        user.email_verified = datetime.utcnow()
        session.add(user)
        session.commit()
    elif not user.email_verified:
        user.email_verified = datetime.utcnow()
        session.commit()

    token = create_access_token(data={"email": user.email})
    return token.get("token")


@pytest.fixture
def member_user_token(session: Session) -> str:
    """Fixture returning valid JWT token for a regular member user."""
    user = (
        session.query(User)
        .filter(User.role == UserRole.member_user)
        .first()
    )
    if not user:
        org = _get_or_create_test_org(session)
        user = User(
            name="Member User Test",
            email="member_user_test@akvo.org",
            phone_number="12345",
            password="hashed_pw",
            role=UserRole.member_user,
            approved=True,
            organisation=org.id,
        )
        user.email_verified = datetime.utcnow()
        session.add(user)
        session.commit()
    elif not user.email_verified:
        user.email_verified = datetime.utcnow()
        session.commit()

    token = create_access_token(data={"email": user.email})
    return token.get("token")


async def test_get_peer_groups_unauthenticated(
    app: FastAPI, client: AsyncClient
):
    """TAC-01B.1: Rejects unauthenticated requests with 401/403."""
    res = await client.get(app.url_path_for("peer_group:get_all"))
    assert res.status_code in [401, 403]


async def test_get_peer_groups_expired_token_returns_401(
    app: FastAPI, client: AsyncClient
):
    """Expired JWT returns 401 Unauthorized instead of 500 AttributeError."""
    expired_payload = {
        "email": "secretariat_admin_test@akvo.org",
        "exp": datetime.utcnow() - timedelta(hours=1),
    }
    expired_jwt = jwt.encode(
        expired_payload, SECRET_KEY, algorithm=ALGORITHM
    )
    res = await client.get(
        app.url_path_for("peer_group:get_all"),
        headers={"Authorization": f"Bearer {expired_jwt}"},
    )
    assert res.status_code == 401


async def test_get_peer_groups_forbidden_for_member_user(
    app: FastAPI, client: AsyncClient, member_user_token: str
):
    """TAC-01B.1: Rejects non-super-admin with 403 Forbidden."""
    headers = {"Authorization": f"Bearer {member_user_token}"}
    res = await client.get(
        app.url_path_for("peer_group:get_all"), headers=headers
    )
    assert res.status_code == 403
    assert "super admin only" in res.json().get("detail", "").lower()


async def test_get_peer_groups_success_for_secretariat_admin(
    app: FastAPI, client: AsyncClient, secretariat_admin_token: str
):
    """UAC-01B.2: Returns all peer groups with mapped member types."""
    headers = {"Authorization": f"Bearer {secretariat_admin_token}"}
    res = await client.get(
        app.url_path_for("peer_group:get_all"), headers=headers
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 4
    codes = [g["code"] for g in data]
    assert "trader_processor" in codes
    assert "large_manufacturer" in codes
    assert "sme" in codes
    assert "retail" in codes
    for group in data:
        assert "id" in group
        assert "name" in group
        assert "member_types" in group
        assert isinstance(group["member_types"], list)


async def test_get_peer_group_by_id(
    app: FastAPI, client: AsyncClient, secretariat_admin_token: str,
    session: Session
):
    """Verifies GET /peer_group/{id}."""
    first_pg = session.query(PeerGroup).first()
    headers = {"Authorization": f"Bearer {secretariat_admin_token}"}
    res = await client.get(
        app.url_path_for("peer_group:get_by_id", id=first_pg.id),
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["id"] == first_pg.id
    assert data["code"] == first_pg.code


async def test_update_peer_group_mappings_atomic(
    app: FastAPI, client: AsyncClient, secretariat_admin_token: str,
    session: Session
):
    """
    TAC-01B.2 & UAC-01B.3:
    Atomically updates member types mapped to a peer group, invalidates
    benchmark cache, and enforces 1-to-1 cohort mapping.
    """
    target_pg = PeerGroup(
        name="Route Test Group",
        code="route_test_group",
        description="Temp group for mapping update route tests",
    )
    other_pg = PeerGroup(
        name="Other Route Test Group",
        code="other_route_test_group",
        description="Secondary temp group for 1-to-1 check",
    )
    session.add_all([target_pg, other_pg])
    mt1 = MemberType(id=None, name="Route Test MT 1")
    mt2 = MemberType(id=None, name="Route Test MT 2")
    session.add_all([mt1, mt2])
    session.commit()
    session.refresh(target_pg)
    session.refresh(other_pg)
    session.refresh(mt1)
    session.refresh(mt2)

    headers = {"Authorization": f"Bearer {secretariat_admin_token}"}
    new_ids = [mt1.id, mt2.id]

    bench_service = get_benchmark_service()
    bench_service.cache.set("benchmarks_pg_test_dummy", ({}, set()))

    payload = {"member_type_ids": new_ids}
    res = await client.put(
        app.url_path_for("peer_group:update_mappings", id=target_pg.id),
        json=payload,
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    mapped_ids = [mt["id"] for mt in data["member_types"]]
    assert sorted(mapped_ids) == sorted(new_ids)
    assert bench_service.cache.get("benchmarks_pg_test_dummy") is None

    # Reassigning mt1 to other_pg removes it from target_pg (1-to-1)
    res_move = await client.put(
        app.url_path_for("peer_group:update_mappings", id=other_pg.id),
        json={"member_type_ids": [mt1.id]},
        headers=headers,
    )
    assert res_move.status_code == 200
    res_target_after = await client.get(
        app.url_path_for("peer_group:get_by_id", id=target_pg.id),
        headers=headers,
    )
    remaining_ids = [
        mt["id"] for mt in res_target_after.json()["member_types"]
    ]
    assert remaining_ids == [mt2.id]

    # Empty list clears mappings safely
    res_empty = await client.put(
        app.url_path_for("peer_group:update_mappings", id=target_pg.id),
        json={"member_type_ids": []},
        headers=headers,
    )
    assert res_empty.status_code == 200
    assert len(res_empty.json()["member_types"]) == 0

    # Clean up test records
    session.delete(target_pg)
    session.delete(other_pg)
    session.delete(mt1)
    session.delete(mt2)
    session.commit()


async def test_update_mappings_invalid_member_type(
    app: FastAPI, client: AsyncClient, secretariat_admin_token: str,
    session: Session
):
    """Rejects invalid member type IDs with 422 Unprocessable Entity."""
    first_pg = session.query(PeerGroup).first()
    headers = {"Authorization": f"Bearer {secretariat_admin_token}"}
    payload = {"member_type_ids": [99999999]}
    res = await client.put(
        app.url_path_for("peer_group:update_mappings", id=first_pg.id),
        json=payload,
        headers=headers,
    )
    assert res.status_code == 422
    assert "member types not found" in res.json().get("detail", "").lower()
