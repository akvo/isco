import pytest
from datetime import datetime, timedelta
from typing import Tuple
from fastapi import FastAPI
from httpx import AsyncClient
from jose import jwt
from middleware import SECRET_KEY, ALGORITHM
from sqlalchemy.orm import Session
from models.user import User, UserRole
from models.organisation import Organisation
from models.organisation_isco import OrganisationIsco
from models.isco_type import IscoType
from models.organisation_member import OrganisationMember
from models.member_type import MemberType
from models.peer_group import PeerGroup, PeerGroupMemberType
from models.form import Form
from models.data import Data
from models.question import Question, QuestionType
from models.question_group import QuestionGroup
from models.answer import Answer
from middleware import create_access_token
import main  # noqa: F401

pytestmark = pytest.mark.asyncio


def _get_or_create_peer_group_with_member_type(
    session: Session,
    code: str = "large_manufacturer",
    name: str = "Large Manufacturer",
) -> Tuple[PeerGroup, MemberType]:
    pg = session.query(PeerGroup).filter(PeerGroup.code == code).first()
    if not pg:
        pg = PeerGroup(name=name, code=code, description=f"Test {name}")
        session.add(pg)
        session.commit()
        session.refresh(pg)

    mt = session.query(MemberType).first()
    if not mt:
        mt = MemberType(id=None, name=f"Test Member Type {code}")
        session.add(mt)
        session.commit()
        session.refresh(mt)

    # Ensure mapping exists
    mapping = (
        session.query(PeerGroupMemberType)
        .filter(
            PeerGroupMemberType.peer_group_id == pg.id,
            PeerGroupMemberType.member_type_id == mt.id,
        )
        .first()
    )
    if not mapping:
        mapping = PeerGroupMemberType(
            peer_group_id=pg.id,
            member_type_id=mt.id,
            isco_scope="ALL",
        )
        session.add(mapping)
        session.commit()

    return pg, mt


@pytest.fixture
def test_setup(session: Session):
    """
    Sets up two member orgs (Org A, Org B) with mapped peer groups,
    one unmapped organisation (Org C), and users for each role.
    """
    pg, mt = _get_or_create_peer_group_with_member_type(session)

    # Org A: mapped to peer group
    org_a = (
        session.query(Organisation)
        .filter(Organisation.code == "ORG_A")
        .first()
    )
    if not org_a:
        org_a = Organisation(
            name="Organisation Alpha", code="ORG_A", active=True
        )
        session.add(org_a)
        session.commit()
        session.refresh(org_a)

    org_a_mem = (
        session.query(OrganisationMember)
        .filter(OrganisationMember.organisation == org_a.id)
        .first()
    )
    if not org_a_mem:
        org_a_mem = OrganisationMember(
            id=None, organisation=org_a.id, member_type=mt.id
        )
        session.add(org_a_mem)
        session.commit()

    # Org B: mapped to peer group
    org_b = (
        session.query(Organisation)
        .filter(Organisation.code == "ORG_B")
        .first()
    )
    if not org_b:
        org_b = Organisation(
            name="Organisation Beta", code="ORG_B", active=True
        )
        session.add(org_b)
        session.commit()
        session.refresh(org_b)

    org_b_mem = (
        session.query(OrganisationMember)
        .filter(OrganisationMember.organisation == org_b.id)
        .first()
    )
    if not org_b_mem:
        org_b_mem = OrganisationMember(
            id=None, organisation=org_b.id, member_type=mt.id
        )
        session.add(org_b_mem)
        session.commit()

    # Org C: no member type mapping
    org_c = (
        session.query(Organisation)
        .filter(Organisation.code == "ORG_C")
        .first()
    )
    if not org_c:
        org_c = Organisation(
            name="Organisation Gamma Unmapped", code="ORG_C", active=True
        )
        session.add(org_c)
        session.commit()
        session.refresh(org_c)

    # Ensure Org A, Org B, Org C share the same ISCO type for sec_admin RBAC
    isco_vis = (
        session.query(IscoType)
        .filter(IscoType.name == "TEST_VIS_ISCO")
        .first()
    )
    if not isco_vis:
        isco_vis = IscoType(id=None, name="TEST_VIS_ISCO")
        session.add(isco_vis)
        session.commit()
        session.refresh(isco_vis)

    for org_obj in (org_a, org_b, org_c):
        existing_isco_map = (
            session.query(OrganisationIsco)
            .filter(
                OrganisationIsco.organisation == org_obj.id,
                OrganisationIsco.isco_type == isco_vis.id,
            )
            .first()
        )
        if not existing_isco_map:
            session.add(
                OrganisationIsco(
                    id=None, organisation=org_obj.id, isco_type=isco_vis.id
                )
            )
            session.commit()

    # User A (member_user in Org A)
    user_a = (
        session.query(User).filter(User.email == "user_a@akvo.org").first()
    )
    if not user_a:
        user_a = User(
            name="User Alpha",
            email="user_a@akvo.org",
            phone_number="11111",
            password="hashed_pw",
            role=UserRole.member_user,
            approved=True,
            organisation=org_a.id,
        )
        user_a.email_verified = datetime.utcnow()
        session.add(user_a)
        session.commit()

    # Admin A (member_admin in Org A)
    admin_a = (
        session.query(User).filter(User.email == "admin_a@akvo.org").first()
    )
    if not admin_a:
        admin_a = User(
            name="Admin Alpha",
            email="admin_a@akvo.org",
            phone_number="22222",
            password="hashed_pw",
            role=UserRole.member_admin,
            approved=True,
            organisation=org_a.id,
        )
        admin_a.email_verified = datetime.utcnow()
        session.add(admin_a)
        session.commit()

    # User B (member_user in Org B)
    user_b = (
        session.query(User).filter(User.email == "user_b@akvo.org").first()
    )
    if not user_b:
        user_b = User(
            name="User Beta",
            email="user_b@akvo.org",
            phone_number="33333",
            password="hashed_pw",
            role=UserRole.member_user,
            approved=True,
            organisation=org_b.id,
        )
        user_b.email_verified = datetime.utcnow()
        session.add(user_b)
        session.commit()

    # Secretariat Admin
    sec_admin = (
        session.query(User)
        .filter(User.email == "sec_admin_vis@akvo.org")
        .first()
    )
    if not sec_admin:
        sec_admin = User(
            name="Secretariat Admin Vis",
            email="sec_admin_vis@akvo.org",
            phone_number="44444",
            password="hashed_pw",
            role=UserRole.secretariat_admin,
            approved=True,
            organisation=org_a.id,
        )
        sec_admin.email_verified = datetime.utcnow()
        session.add(sec_admin)
        session.commit()

    return {
        "org_a": org_a,
        "org_b": org_b,
        "org_c": org_c,
        "peer_group": pg,
        "member_type": mt,
        "user_a_token": create_access_token(
            data={"email": user_a.email}
        )["token"],
        "admin_a_token": create_access_token(
            data={"email": admin_a.email}
        )["token"],
        "user_b_token": create_access_token(
            data={"email": user_b.email}
        )["token"],
        "sec_admin_token": create_access_token(
            data={"email": sec_admin.email}
        )["token"],
    }


async def test_unauthenticated_request_rejected(
    app: FastAPI, client: AsyncClient
):
    """TAC-04.4: Rejects unauthenticated requests with 401/403."""
    res = await client.get("/visualization/individual-dashboard")
    assert res.status_code in [401, 403]


async def test_expired_token_rejected(app: FastAPI, client: AsyncClient):
    """TAC-04.4: Rejects expired bearer token with 401."""
    expired_exp = datetime.utcnow() - timedelta(days=1)
    expired_jwt = jwt.encode(
        {"email": "test@akvo.org", "exp": expired_exp},
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    headers = {"Authorization": f"Bearer {expired_jwt}"}
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers
    )
    assert res.status_code == 401


async def test_member_user_access_own_dashboard(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    UAC-04.1 & TAC-04.1:
    Authenticated member_user sees own dashboard payload with 200 OK.
    """
    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers
    )
    assert res.status_code == 200

    data = res.json()
    assert "organisation" not in data
    assert test_setup["org_a"].name not in res.text
    assert "assigned_peer_group" in data
    pg_res = data["assigned_peer_group"]
    assert pg_res["id"] == test_setup["peer_group"].id
    assert pg_res["code"] == test_setup["peer_group"].code

    assert "years" in data
    assert data["peer_aggregation"] == "median"
    assert isinstance(data["years"], list)
    assert len(data["years"]) >= 3

    assert "challenges" in data
    assert len(data["challenges"]) == 4

    # Verify indicator series structure
    challenge = data["challenges"][0]
    assert "indicators" in challenge
    assert len(challenge["indicators"]) > 0
    ind = challenge["indicators"][0]
    assert "series" in ind
    assert "chart_type" in ind
    assert "higher_is_better" in ind
    assert ind["peer_aggregation"] == "median"
    for point in ind["series"]:
        assert "year" in point
        assert "member" in point
        assert "isco_median" in point
        assert "gisco_median" in point


async def test_member_user_forbidden_foreign_organisation(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    UAC-04.3 & TAC-04.2:
    member_user passing foreign organisation_id is blocked with 403.
    """
    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    other_org_id = test_setup["org_b"].id
    res = await client.get(
        f"/visualization/individual-dashboard?organisation_id={other_org_id}",
        headers=headers,
    )
    assert res.status_code == 403
    assert "not authorized" in res.json().get("detail", "").lower()


async def test_member_admin_forbidden_foreign_organisation(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    UAC-04.3 & TAC-04.2:
    member_admin passing foreign organisation_id is blocked with 403.
    """
    headers = {"Authorization": f"Bearer {test_setup['admin_a_token']}"}
    other_org_id = test_setup["org_b"].id
    res = await client.get(
        f"/visualization/individual-dashboard?organisation_id={other_org_id}",
        headers=headers,
    )
    assert res.status_code == 403
    assert "not authorized" in res.json().get("detail", "").lower()


async def test_member_user_own_organisation_query_param_allowed(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    member_user passing own organisation_id explicitly is allowed (200 OK).
    """
    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    own_org_id = test_setup["org_a"].id
    res = await client.get(
        f"/visualization/individual-dashboard?organisation_id={own_org_id}",
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert "organisation" not in data
    assert test_setup["org_a"].name not in res.text
    assert data["assigned_peer_group"]["id"] == test_setup["peer_group"].id


async def test_secretariat_admin_switch_organisation(
    app: FastAPI, client: AsyncClient, test_setup: dict, session: Session
):
    """
    UAC-04.2:
    secretariat_admin can pass ?organisation_id={id} to inspect any member.
    """
    from models.member_message import MemberMessage

    org_b_id = test_setup["org_b"].id
    created_msg = MemberMessage(
        organisation=org_b_id,
        year=2024,
        message="Org B specific verification feedback",
    )
    session.add(created_msg)
    session.commit()

    try:
        headers = {"Authorization": f"Bearer {test_setup['sec_admin_token']}"}
        res = await client.get(
            f"/visualization/individual-dashboard?organisation_id={org_b_id}",
            headers=headers,
        )
        assert res.status_code == 200
        data = res.json()
        assert "organisation" not in data
        assert test_setup["org_b"].name not in res.text
        assert data["assigned_peer_group"]["id"] == test_setup["peer_group"].id
        assert any(
            m["message"] == "Org B specific verification feedback"
            for m in (data.get("member_messages") or [])
        )
    finally:
        session.delete(created_msg)
        session.commit()


async def test_individual_dashboard_json_anonymized_preserves_rbac(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    TASK-06: Response JSON excludes organisation ID/name for both member and
    secretariat_admin while enforcing cross-org 403 Forbidden RBAC.
    """
    member_headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    res_member = await client.get(
        "/visualization/individual-dashboard", headers=member_headers
    )
    assert res_member.status_code == 200
    assert "organisation" not in res_member.json()
    assert test_setup["org_a"].name not in res_member.text

    # Member requesting another org stays blocked with 403
    res_forbidden = await client.get(
        "/visualization/individual-dashboard"
        f"?organisation_id={test_setup['org_b'].id}",
        headers=member_headers,
    )
    assert res_forbidden.status_code == 403

    # Secretariat admin inspecting org_b sees no organisation PII in JSON
    admin_headers = {
        "Authorization": f"Bearer {test_setup['sec_admin_token']}"
    }
    res_admin = await client.get(
        "/visualization/individual-dashboard"
        f"?organisation_id={test_setup['org_b'].id}",
        headers=admin_headers,
    )
    assert res_admin.status_code == 200
    assert "organisation" not in res_admin.json()
    assert test_setup["org_b"].name not in res_admin.text


async def test_secretariat_admin_cannot_switch_to_other_isco_org_403(
    app: FastAPI, client: AsyncClient, test_setup: dict, session: Session
):
    """
    secretariat_admin cannot inspect an organisation belonging to another ISCO.
    """
    other_isco = (
        session.query(IscoType)
        .filter(IscoType.name == "OTHER_VIS_ISCO")
        .first()
    )
    if not other_isco:
        other_isco = IscoType(id=None, name="OTHER_VIS_ISCO")
        session.add(other_isco)
        session.commit()
        session.refresh(other_isco)

    org_other = (
        session.query(Organisation)
        .filter(Organisation.code == "ORG_OTHER_ISCO")
        .first()
    )
    if not org_other:
        org_other = Organisation(
            name="Organisation Other ISCO",
            code="ORG_OTHER_ISCO",
            active=True,
        )
        session.add(org_other)
        session.commit()
        session.refresh(org_other)

    if (
        not session.query(OrganisationIsco)
        .filter(
            OrganisationIsco.organisation == org_other.id,
            OrganisationIsco.isco_type == other_isco.id,
        )
        .first()
    ):
        session.add(
            OrganisationIsco(
                id=None,
                organisation=org_other.id,
                isco_type=other_isco.id,
            )
        )
        session.commit()

    headers = {"Authorization": f"Bearer {test_setup['sec_admin_token']}"}
    res = await client.get(
        f"/visualization/individual-dashboard?organisation_id={org_other.id}",
        headers=headers,
    )
    assert res.status_code == 403
    assert "outside your secretariat" in res.json().get("detail", "").lower()


async def test_secretariat_admin_default_organisation(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    secretariat_admin omitting organisation_id defaults to admin's own org.
    """
    headers = {"Authorization": f"Bearer {test_setup['sec_admin_token']}"}
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers
    )
    assert res.status_code == 200
    data = res.json()
    assert "organisation" not in data
    assert test_setup["org_a"].name not in res.text
    assert data["assigned_peer_group"]["id"] == test_setup["peer_group"].id


async def test_non_existent_organisation_404(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    Anti-enumeration RBAC: Out-of-scope / non-existent organisation_id
    returns 403 Forbidden before existence lookup.
    """
    headers = {"Authorization": f"Bearer {test_setup['sec_admin_token']}"}
    res = await client.get(
        "/visualization/individual-dashboard?organisation_id=999999",
        headers=headers,
    )
    assert res.status_code == 403
    assert "outside your secretariat" in res.json().get("detail", "").lower()


async def test_organisation_without_mapped_peer_group_422(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """TAC-04.4: Organisation without mapped peer group returns 422."""
    headers = {"Authorization": f"Bearer {test_setup['sec_admin_token']}"}
    unmapped_org_id = test_setup["org_c"].id
    res = await client.get(
        f"/visualization/individual-dashboard?organisation_id="
        f"{unmapped_org_id}",
        headers=headers,
    )
    assert res.status_code == 422
    detail = res.json().get("detail", "")
    assert test_setup["org_c"].name not in detail
    assert (
        "no mapped member type" in detail.lower()
        or "no mapped peer group" in detail.lower()
    )


async def test_years_filter_query_param(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """TAC-04.1: Parameterized years query limits returned years in series."""
    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    res = await client.get(
        "/visualization/individual-dashboard?years=2022&years=2023",
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["years"] == [2022, 2023]
    for ch in data["challenges"]:
        for ind in ch["indicators"]:
            years_in_series = [pt["year"] for pt in ind["series"]]
            assert years_in_series == [2022, 2023]


async def test_member_answers_evaluation_with_real_submissions(
    app: FastAPI, client: AsyncClient, test_setup: dict, session: Session
):
    """
    TAC-04.1 & UAC-04.1:
    Verifies that member's submitted survey answers are extracted,
    evaluated against formulas, and populated in the member series.
    """
    from services.survey_id_resolver import SurveyIdResolver

    org_a = test_setup["org_a"]

    # 1. Ensure Form and Question Group exist
    form = session.query(Form).filter(Form.id == 7).first()
    if not form:
        form = Form(
            id=7,
            name="Member Survey Webform",
            description="Test",
            enable_prefilled_value=False,
            languages=["en"],
        )
        session.add(form)
        session.commit()

    qg = session.query(QuestionGroup).filter(QuestionGroup.form == 7).first()
    if not qg:
        qg = QuestionGroup(
            id=7790,
            form=7,
            name="Test Group",
            translations=[],
            repeat=False,
            order=1,
            description=None,
            repeat_text=None,
            leading_question=None,
            show_repeat_in_question_level=False,
        )
        session.add(qg)
        session.commit()

    resolver = SurveyIdResolver()
    local_qid = resolver.resolve_question_id(86)
    q86 = session.query(Question).filter(Question.id == local_qid).first()
    if not q86:
        q86 = Question(
            id=local_qid,
            name="Share sourced directly",
            form=7,
            question_group=qg.id,
            translations=[],
            mandatory=False,
            datapoint_name=False,
            variable_name="ID86",
            type=QuestionType.number,
            personal_data=False,
            rule={},
            tooltip=None,
            cascade=None,
            tooltip_translations=[],
            repeating_objects=[],
            order=1,
            core_mandatory=False,
            deactivate=False,
            autofield={},
        )
        session.add(q86)
        session.commit()

    data_sub = datetime(2023, 6, 1)
    data_2023 = Data(
        name="Org A 2023 Submission",
        form=7,
        geo=[],
        locked_by=None,
        created_by=1,
        organisation=org_a.id,
        submitted_by=1,
        created=data_sub,
        updated=data_sub,
        submitted=data_sub,
    )
    session.add(data_2023)
    session.commit()
    session.refresh(data_2023)

    ans86 = Answer(
        question=local_qid,
        created=data_sub,
        data=data_2023.id,
        value=0.755,
    )
    session.add(ans86)
    session.commit()

    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers
    )
    assert res.status_code == 200

    data = res.json()
    # Find sourced_directly indicator
    found = False
    for ch in data["challenges"]:
        for ind in ch["indicators"]:
            if ind["id"] == "sourced_directly":
                found = True
                for pt in ind["series"]:
                    if pt["year"] == 2023:
                        assert pt["member"] == 0.755
    assert found


async def test_endpoint_user_without_organisation_400(
    app: FastAPI, client: AsyncClient, session: Session
):
    """Verifies that user without an organisation returns 400 Bad Request."""
    no_org_user = (
        session.query(User).filter(User.email == "no_org@akvo.org").first()
    )
    if not no_org_user:
        no_org_user = User(
            name="No Org User",
            email="no_org@akvo.org",
            phone_number="55555",
            password="hashed_pw",
            role=UserRole.member_user,
            approved=True,
            organisation=None,
        )
        no_org_user.email_verified = datetime.utcnow()
        session.add(no_org_user)
        session.commit()

    token = create_access_token(data={"email": no_org_user.email})["token"]
    headers = {"Authorization": f"Bearer {token}"}
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers
    )
    assert res.status_code == 400
    assert (
        "not associated with an organisation"
        in res.json().get("detail", "").lower()
    )


def test_service_direct_not_found(session: Session):
    """Direct service unit test verifying 404 for non-existent org."""
    from services.visualization_service import VisualizationService
    from fastapi import HTTPException

    service = VisualizationService()
    with pytest.raises(HTTPException) as exc_info:
        service.get_individual_dashboard(
            session=session, organisation_id=987654
        )
    assert exc_info.value.status_code == 404


def test_service_direct_no_member_type(session: Session, test_setup: dict):
    """Direct service unit test verifying 422 for org without member type."""
    from services.visualization_service import VisualizationService
    from fastapi import HTTPException

    service = VisualizationService()
    with pytest.raises(HTTPException) as exc_info:
        service.get_individual_dashboard(
            session=session, organisation_id=test_setup["org_c"].id
        )
    assert exc_info.value.status_code == 422
    assert "no mapped member type" in str(exc_info.value.detail).lower()


def test_service_direct_no_peer_group(session: Session):
    """Direct service test verifying 422 for unmapped member type."""
    from services.visualization_service import VisualizationService
    from fastapi import HTTPException

    # Create unmapped member type and organisation
    unmapped_mt = (
        session.query(MemberType)
        .filter(MemberType.name == "Unmapped MT")
        .first()
    )
    if not unmapped_mt:
        unmapped_mt = MemberType(id=None, name="Unmapped MT")
        session.add(unmapped_mt)
        session.commit()

    unmapped_org = (
        session.query(Organisation)
        .filter(Organisation.code == "ORG_UNMAPPED")
        .first()
    )
    if not unmapped_org:
        unmapped_org = Organisation(
            name="Unmapped Org", code="ORG_UNMAPPED", active=True
        )
        session.add(unmapped_org)
        session.commit()
        session.refresh(unmapped_org)

    org_mem = (
        session.query(OrganisationMember)
        .filter(OrganisationMember.organisation == unmapped_org.id)
        .first()
    )
    if not org_mem:
        org_mem = OrganisationMember(
            id=None, organisation=unmapped_org.id, member_type=unmapped_mt.id
        )
        session.add(org_mem)
        session.commit()

    service = VisualizationService()
    with pytest.raises(HTTPException) as exc_info:
        service.get_individual_dashboard(
            session=session, organisation_id=unmapped_org.id
        )
    assert exc_info.value.status_code == 422
    assert unmapped_org.name not in exc_info.value.detail
    assert "no mapped peer group" in str(exc_info.value.detail).lower()


def test_service_latest_submission_deduplication(
    session: Session, test_setup: dict
):
    """
    Verifies that extract_member_answers picks the latest submission
    when multiple submissions exist for the same organisation, form, and year.
    """
    from services.visualization_service import VisualizationService

    service = VisualizationService()
    org_a = test_setup["org_a"]

    # Use an existing question ID to satisfy foreign key
    existing_q = session.query(Question).first()
    assert existing_q is not None
    target_qid = existing_q.id

    # First submission for 2024 (earlier timestamp)
    t1 = datetime(2024, 1, 10, 10, 0, 0)
    d1 = Data(
        name="Org A 2024 Sub 1",
        form=7,
        geo=[],
        locked_by=None,
        created_by=1,
        organisation=org_a.id,
        submitted_by=1,
        created=t1,
        updated=t1,
        submitted=t1,
    )
    session.add(d1)
    session.commit()
    session.refresh(d1)

    ans1 = Answer(
        question=target_qid,
        created=t1,
        data=d1.id,
        value=10.0,
    )
    session.add(ans1)

    # Second submission for 2024 (later timestamp)
    t2 = datetime(2024, 2, 20, 15, 0, 0)
    d2 = Data(
        name="Org A 2024 Sub 2",
        form=7,
        geo=[],
        locked_by=None,
        created_by=1,
        organisation=org_a.id,
        submitted_by=1,
        created=t2,
        updated=t2,
        submitted=t2,
    )
    session.add(d2)
    session.commit()
    session.refresh(d2)

    ans2 = Answer(
        question=target_qid,
        created=t2,
        data=d2.id,
        value=25.0,
    )
    session.add(ans2)
    session.commit()

    answers = service.extract_member_answers(
        session=session,
        organisation_id=org_a.id,
        years=[2024],
    )

    # Must contain value from the later submission (ans2 = 25.0)
    assert answers[2024].get(target_qid) == 25.0


def test_service_config_and_singleton():
    """Verifies service.config lazy loader and singleton provider."""
    from services.visualization_service import (
        VisualizationService,
        get_visualization_service,
    )
    svc = VisualizationService()
    assert "challenges" in svc.config
    assert len(svc.config["challenges"]) == 4

    singleton = get_visualization_service()
    assert singleton is not None
    assert isinstance(singleton, VisualizationService)


def test_route_handler_direct_calls(session: Session, test_setup: dict):
    """
    Directly exercises get_individual_dashboard route handler
    to ensure full code coverage across all RBAC branches.
    """
    from routes.visualization import get_individual_dashboard
    from services.visualization_service import VisualizationService
    from fastapi import HTTPException
    from unittest.mock import MagicMock

    service = VisualizationService()
    service.get_individual_dashboard = MagicMock(
        wraps=service.get_individual_dashboard
    )

    # 1. Secretariat Admin accessing foreign org
    mock_req_admin = MagicMock()
    mock_req_admin.state.authenticated = {
        "email": "sec_admin_vis@akvo.org",
        "exp": datetime.utcnow().timestamp() + 3600,
    }
    res_admin = get_individual_dashboard(
        req=mock_req_admin,
        organisation_id=test_setup["org_b"].id,
        years=[2022],
        session=session,
        credentials=None,
        service=service,
    )
    assert service.get_individual_dashboard.call_args.kwargs[
        "organisation_id"
    ] == test_setup["org_b"].id
    assert "organisation" not in res_admin
    assert (
        res_admin["assigned_peer_group"]["id"] == test_setup["peer_group"].id
    )

    # 2. Secretariat Admin omitting organisation_id
    res_admin_default = get_individual_dashboard(
        req=mock_req_admin,
        organisation_id=None,
        years=[2022],
        session=session,
        credentials=None,
        service=service,
    )
    assert service.get_individual_dashboard.call_args.kwargs[
        "organisation_id"
    ] == test_setup["org_a"].id
    assert "organisation" not in res_admin_default
    assert (
        res_admin_default["assigned_peer_group"]["id"]
        == test_setup["peer_group"].id
    )

    # 3. Member User accessing own org
    mock_req_user = MagicMock()
    mock_req_user.state.authenticated = {
        "email": "user_a@akvo.org",
        "exp": datetime.utcnow().timestamp() + 3600,
    }
    res_user = get_individual_dashboard(
        req=mock_req_user,
        organisation_id=None,
        years=[2022],
        session=session,
        credentials=None,
        service=service,
    )
    assert "organisation" not in res_user
    assert res_user["assigned_peer_group"]["id"] == test_setup["peer_group"].id

    # 4. Member User passing another org -> 403 Forbidden
    with pytest.raises(HTTPException) as exc_403:
        get_individual_dashboard(
            req=mock_req_user,
            organisation_id=test_setup["org_b"].id,
            years=[2022],
            session=session,
            credentials=None,
            service=service,
        )
    assert exc_403.value.status_code == 403

    # 5. User without an organisation -> 400 Bad Request
    mock_req_no_org = MagicMock()
    mock_req_no_org.state.authenticated = {
        "email": "no_org@akvo.org",
        "exp": datetime.utcnow().timestamp() + 3600,
    }
    with pytest.raises(HTTPException) as exc_400:
        get_individual_dashboard(
            req=mock_req_no_org,
            organisation_id=None,
            years=[2022],
            session=session,
            credentials=None,
            service=service,
        )
    assert exc_400.value.status_code == 400

    # 6. Request with HTTPException in state.authenticated -> raised
    mock_req_err = MagicMock()
    mock_req_err.state.authenticated = HTTPException(
        status_code=401, detail="Unauthorized"
    )
    with pytest.raises(HTTPException) as exc_auth:
        get_individual_dashboard(
            req=mock_req_err,
            organisation_id=None,
            years=[2022],
            session=session,
            credentials=None,
            service=service,
        )
    assert exc_auth.value.status_code == 401


def test_extract_member_answers_repeat_questions(
    session: Session, test_setup: dict
):
    """
    Verifies that multiple answers for the same question within a submission
    (repeat groups) are correctly accumulated into a list.
    """
    from services.visualization_service import VisualizationService

    service = VisualizationService()
    org_a = test_setup["org_a"]

    existing_q = session.query(Question).first()
    assert existing_q is not None
    target_qid = existing_q.id

    t_rep = datetime(2023, 6, 1, 12, 0, 0)
    d_rep = Data(
        name="Org A 2023 Repeat Sub",
        form=7,
        geo=[],
        locked_by=None,
        created_by=1,
        organisation=org_a.id,
        submitted_by=1,
        created=t_rep,
        updated=t_rep,
        submitted=t_rep,
    )
    session.add(d_rep)
    session.commit()
    session.refresh(d_rep)

    ans_rep1 = Answer(
        question=target_qid,
        created=t_rep,
        data=d_rep.id,
        value=100.0,
        repeat_index="0",
    )
    ans_rep2 = Answer(
        question=target_qid,
        created=t_rep,
        data=d_rep.id,
        value=200.0,
        repeat_index="1",
    )
    ans_rep3 = Answer(
        question=target_qid,
        created=t_rep,
        data=d_rep.id,
        value=300.0,
        repeat_index="2",
    )
    session.add_all([ans_rep1, ans_rep2, ans_rep3])
    session.commit()

    answers = service.extract_member_answers(
        session=session,
        organisation_id=org_a.id,
        years=[2023],
    )

    # Must be accumulated as a list of 3 items
    res_val = answers[2023].get(target_qid)
    assert isinstance(res_val, list)
    assert res_val == [100.0, 200.0, 300.0]

    # Clean up
    session.delete(ans_rep1)
    session.delete(ans_rep2)
    session.delete(ans_rep3)
    session.delete(d_rep)
    session.commit()


async def test_individual_dashboard_out_of_range_years(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    Verifies that past years without submissions return None curves, while
    current/future years are clamped by the <= last_year cutoff.
    """
    token = test_setup["user_a_token"]
    headers = {"Authorization": f"Bearer {token}"}

    res_past = await client.get(
        app.url_path_for("visualization:individual_dashboard"),
        headers=headers,
        params=[("years", 2018), ("years", 2019)],
    )
    assert res_past.status_code == 200
    data_past = res_past.json()
    assert data_past["years"] == [2018, 2019]

    for ch in data_past["challenges"]:
        for ind in ch["indicators"]:
            assert len(ind["series"]) == 2
            for pt in ind["series"]:
                assert pt["year"] in [2018, 2019]
                assert pt["member"] is None
                assert pt["isco_median"] is None
                assert pt["gisco_median"] is None

    current_year = datetime.now().year
    res_future = await client.get(
        app.url_path_for("visualization:individual_dashboard"),
        headers=headers,
        params=[("years", current_year), ("years", 2038), ("years", 2039)],
    )
    assert res_future.status_code == 200
    data_future = res_future.json()
    assert data_future["years"] == []
    for ch in data_future["challenges"]:
        for ind in ch["indicators"]:
            assert ind["series"] == []


async def test_individual_dashboard_all_twelve_indicators_present(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    Verifies that all 12 canonical indicators spanning the 4 challenges
    are always returned in the response contract.
    """
    token = test_setup["user_a_token"]
    headers = {"Authorization": f"Bearer {token}"}

    res = await client.get(
        app.url_path_for("visualization:individual_dashboard"),
        headers=headers,
        params=[("years", 2022)],
    )
    assert res.status_code == 200
    data = res.json()

    expected_challenges = {
        "transparency_and_traceability",
        "agroforestry_and_deforestation",
        "living_income",
        "child_labour",
    }
    found_challenges = {ch["id"] for ch in data["challenges"]}
    assert expected_challenges == found_challenges

    expected_indicators = {
        "sourced_directly",
        "sourced_traceable",
        "certified_company_program",
        "deforestation_free",
        "cocoa_agroforestry_systems",
        "li_strategy_implemented",
        "li_strategy_volume_share",
        "li_benchmark_above_100",
        "clmrs_covered",
        "child_labour_identified",
        "support_received",
        "follow_up_visits",
    }
    found_indicators = set()
    for ch in data["challenges"]:
        for ind in ch["indicators"]:
            found_indicators.add(ind["id"])
            assert "country" in ind
            assert "unit" in ind
            assert "higher_is_better" in ind
            assert "chart_type" in ind

    assert expected_indicators == found_indicators


def test_individual_dashboard_caching_and_subsequent_calls(
    session: Session, test_setup: dict
):
    """
    Verifies that consecutive calls to get_individual_dashboard
    leverage benchmark caching without inconsistencies.
    """
    from services.visualization_service import VisualizationService

    service = VisualizationService()
    org_a = test_setup["org_a"]

    # First call primes cache
    res1 = service.get_individual_dashboard(
        session=session,
        organisation_id=org_a.id,
        years=[2022, 2023],
    )
    # Second call should leverage TTLCache
    res2 = service.get_individual_dashboard(
        session=session,
        organisation_id=org_a.id,
        years=[2022, 2023],
    )

    assert "organisation" not in res1
    assert "organisation" not in res2
    assert res1["assigned_peer_group"] == res2["assigned_peer_group"]
    assert res1["years"] == res2["years"]
    assert len(res1["challenges"]) == len(res2["challenges"])


async def test_individual_dashboard_peer_group_override(
    app: FastAPI, client: AsyncClient, session: Session, test_setup: dict
):
    """
    TAC-07.1: Passing peer_group_id query parameter overrides benchmark
    cohort while retaining member values.
    """
    from models.peer_group import PeerGroup

    # Create a secondary peer group
    pg2 = (
        session.query(PeerGroup)
        .filter(PeerGroup.code == "large_manufacturer")
        .first()
    )
    if not pg2:
        pg2 = PeerGroup(
            name="Large Manufacturer",
            code="large_manufacturer",
            description="Large manufacturer cohort",
        )
        session.add(pg2)
        session.commit()
        session.refresh(pg2)

    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    res = await client.get(
        f"/visualization/individual-dashboard?peer_group_id={pg2.id}",
        headers=headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert "peer_groups" in data
    assert len(data["peer_groups"]) >= 1
    assert data["active_peer_group"]["id"] == pg2.id
    assert (
        data["assigned_peer_group"]["id"]
        == test_setup["peer_group"].id
    )


async def test_individual_dashboard_invalid_peer_group_404(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    TAC-07.3: Invalid peer_group_id returns 404 Not Found.
    """
    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    res = await client.get(
        "/visualization/individual-dashboard?peer_group_id=99999",
        headers=headers,
    )
    assert res.status_code == 404
    assert "peer group 99999 not found" in res.json().get("detail", "").lower()


async def test_individual_dashboard_unmapped_org_with_peer_group_override(
    app: FastAPI, client: AsyncClient, test_setup: dict
):
    """
    UAC-07.5: Unmapped organisation with explicit peer_group_id allows
    secretariat admins to preview benchmarks without triggering 422.
    """
    headers = {"Authorization": f"Bearer {test_setup['sec_admin_token']}"}
    unmapped_org_id = test_setup["org_c"].id
    mapped_pg_id = test_setup["peer_group"].id

    url = (
        f"/visualization/individual-dashboard?"
        f"organisation_id={unmapped_org_id}&peer_group_id={mapped_pg_id}"
    )
    res = await client.get(url, headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert "organisation" not in data
    assert test_setup["org_c"].name not in res.text
    assert data["assigned_peer_group"] is None
    assert data["active_peer_group"]["id"] == mapped_pg_id
    assert data["enable_peer_group_filter"] is True


def test_peer_group_filter_feature_flag_disabled(
    session: Session, test_setup: dict
):
    """
    Verifies that when enable_peer_group_filter is False in config,
    peer_group override is ignored, returning the mapped peer group
    and empty peer_groups list.
    """
    from services.visualization_service import VisualizationService

    service = VisualizationService()
    # Temporarily set flag to False
    orig_flag = service.config.get("enable_peer_group_filter", True)
    try:
        service.config["enable_peer_group_filter"] = False
        res = service.get_individual_dashboard(
            session=session,
            organisation_id=test_setup["org_a"].id,
            years=[2022],
            peer_group_id=99999,  # Even with invalid/override ID
        )
        assert res["enable_peer_group_filter"] is False
        assert res["peer_groups"] == []
        assert (
            res["assigned_peer_group"]["id"]
            == test_setup["peer_group"].id
        )
    finally:
        service.config["enable_peer_group_filter"] = orig_flag


def test_member_message_model_crud_and_uniqueness(
    session: Session, test_setup: dict
):
    """
    TASK-1.1: Verify MemberMessage model creation, retrieval,
    translations JSONB array storage, and unique constraint on
    (organisation, year).
    """
    from models.member_message import MemberMessage
    from models.organisation import Organisation
    from sqlalchemy.exc import IntegrityError

    org = Organisation(
        name="Org For Model Test", code="ORG_MODEL_TEST", active=True
    )
    session.add(org)
    session.commit()
    session.refresh(org)

    # 1. Create a new MemberMessage
    msg = MemberMessage(
        organisation=org.id,
        year=2024,
        message="Achievements: Great progress. Growth area: Deforestation.",
        translations=[
            {"language": "de", "message": "Erfolge: Gute Fortschritte."},
            {"language": "fr", "message": "Réalisations: Bons progrès."},
        ],
    )
    session.add(msg)
    session.commit()
    session.refresh(msg)

    assert msg.id is not None
    assert msg.organisation == org.id
    assert msg.year == 2024
    assert "Achievements" in msg.message
    assert len(msg.translations) == 2
    assert msg.translations[0]["language"] == "de"
    assert msg.created is not None

    # 2. Duplicate (organisation, year) should violate unique constraint
    duplicate_msg = MemberMessage(
        organisation=org.id,
        year=2024,
        message="Duplicate message for same year",
    )
    session.add(duplicate_msg)
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()

    # 3. Different year for same organisation succeeds
    msg_2023 = MemberMessage(
        organisation=org.id,
        year=2023,
        message="2023 Historic message",
    )
    session.add(msg_2023)
    session.commit()
    assert msg_2023.id is not None

    # Cleanup
    session.query(MemberMessage).filter(
        MemberMessage.organisation == org.id
    ).delete()
    session.delete(org)
    session.commit()


def test_member_message_cascade_delete(session: Session):
    """
    TASK-1.1: Verify deleting an organisation cascades to its MemberMessage
    records.
    """
    from models.member_message import MemberMessage
    from models.organisation import Organisation

    temp_org = Organisation(
        name="Temp Org For Cascade", code="TEMP_CAS", active=True
    )
    session.add(temp_org)
    session.commit()
    session.refresh(temp_org)

    msg = MemberMessage(
        organisation=temp_org.id,
        year=2024,
        message="Message to be deleted",
    )
    session.add(msg)
    session.commit()
    msg_id = msg.id

    # Delete organisation
    session.delete(temp_org)
    session.commit()

    # MemberMessage must be deleted
    assert (
        session.query(MemberMessage)
        .filter(MemberMessage.id == msg_id)
        .first()
        is None
    )


@pytest.mark.asyncio
async def test_get_individual_dashboard_member_message_resolution(
    client: AsyncClient, test_setup: dict, session: Session
):
    """
    TASK-1.2: Verify GET /visualization/individual-dashboard resolves
    member_message for active/latest year, handles multiple years,
    and returns null when no message exists.
    """
    from models.member_message import MemberMessage

    org_a = test_setup["org_a"]
    org_b = test_setup["org_b"]
    headers_member = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    headers_admin = {
        "Authorization": f"Bearer {test_setup['sec_admin_token']}"
    }

    # 1. Before creating any messages, member_message is None
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers_member
    )
    assert res.status_code == 200
    data = res.json()
    assert data["member_message"] is None

    # 2. Add two messages for Org A: 2023 and 2024
    msg_2023 = MemberMessage(
        organisation=org_a.id,
        year=2023,
        message="2023 message for Org A",
        translations=[{"language": "de", "message": "2023 Botschaft"}],
    )
    msg_2024 = MemberMessage(
        organisation=org_a.id,
        year=2024,
        message="2024 latest message for Org A",
        translations=[{"language": "de", "message": "2024 Botschaft"}],
    )
    session.add_all([msg_2023, msg_2024])
    session.commit()

    # 3. Default query (no year specified) returns latest year (2024)
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers_member
    )
    assert res.status_code == 200
    data = res.json()
    assert data["member_message"] is not None
    assert data["member_message"]["year"] == 2024
    assert data["member_message"]["message"] == "2024 latest message for Org A"
    assert len(data["member_message"]["translations"]) == 1

    # 4. Filter by specific year 2023
    res = await client.get(
        "/visualization/individual-dashboard?years=2023",
        headers=headers_member,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["member_message"] is not None
    assert data["member_message"]["year"] == 2023
    assert data["member_message"]["message"] == "2023 message for Org A"

    # 5. Secretariat Admin switches to Org B (which has no message) -> None
    res = await client.get(
        f"/visualization/individual-dashboard?organisation_id={org_b.id}",
        headers=headers_admin,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["member_message"] is None


def test_generate_protected_feedback_template_structure_and_locks(
    session: Session, test_setup: dict
):
    """
    TASK-1.3: Verify Excel template generation with sheet protection,
    locked identifier columns A-C, and unlocked data entry columns D-H.
    """
    import openpyxl
    from io import BytesIO
    from util.feedback_template import generate_protected_feedback_template

    orgs = [test_setup["org_a"], test_setup["org_b"]]
    excel_stream = generate_protected_feedback_template(orgs, 2024)

    assert isinstance(excel_stream, BytesIO)
    wb = openpyxl.load_workbook(excel_stream, data_only=True)

    # 1. Sheets check
    assert "Member Feedback" in wb.sheetnames
    assert "Instructions & Examples" in wb.sheetnames

    ws = wb["Member Feedback"]
    # 2. Protection enabled
    assert ws.protection.sheet is True

    # 3. Headers check
    headers = [cell.value for cell in ws[1]]
    expected_headers = [
        "organisation_id",
        "organisation_name",
        "year",
        "achievements",
        "growth_areas",
        "general_message",
        "language",
    ]
    assert headers == expected_headers

    # 4. Pre-populated org rows
    assert ws.cell(row=2, column=1).value == test_setup["org_a"].id
    assert ws.cell(row=2, column=2).value == test_setup["org_a"].name
    assert ws.cell(row=2, column=3).value == 2024

    assert ws.cell(row=3, column=1).value == test_setup["org_b"].id


@pytest.mark.asyncio
async def test_download_feedback_template_endpoint(
    client: AsyncClient, test_setup: dict
):
    """
    TASK-1.3: Verify GET /visualization/member-messages/template:
    - 403 Forbidden for non-secretariat members
    - 200 OK binary streaming for secretariat admin
    """
    import openpyxl
    from io import BytesIO

    headers_member = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    headers_admin = {
        "Authorization": f"Bearer {test_setup['sec_admin_token']}"
    }

    # Non-secretariat user gets 403
    res_forbidden = await client.get(
        "/visualization/member-messages/template?year=2024",
        headers=headers_member,
    )
    assert res_forbidden.status_code == 403

    # Secretariat admin gets 200 with attachment
    res = await client.get(
        "/visualization/member-messages/template?year=2024",
        headers=headers_admin,
    )
    assert res.status_code == 200
    assert "spreadsheetml" in res.headers.get("content-type", "")
    assert "attachment" in res.headers.get("content-disposition", "")
    assert (
        "ISCO_Member_Feedback_Template_2024.xlsx"
        in res.headers.get("content-disposition", "")
    )

    # Content is readable valid xlsx
    wb = openpyxl.load_workbook(BytesIO(res.content))
    assert "Member Feedback" in wb.sheetnames


@pytest.mark.asyncio
async def test_upload_feedback_spreadsheet_endpoint(
    client: AsyncClient, test_setup: dict, session: Session
):
    """
    TASK-1.3: Verify POST /visualization/member-messages/upload:
    - Dry-run returns statistics without committing
    - Actual import parses achievements & growth areas into markdown
    - Upserts records into member_message table
    """
    import pandas as pd
    from io import BytesIO
    from models.member_message import MemberMessage

    org_a = test_setup["org_a"]
    org_b = test_setup["org_b"]
    headers_admin = {
        "Authorization": f"Bearer {test_setup['sec_admin_token']}"
    }

    # Create in-memory test Excel data
    df = pd.DataFrame([
        {
            "organisation_id": org_a.id,
            "organisation_code": org_a.code,
            "organisation_name": org_a.name,
            "year": 2024,
            "achievements": "High child labour remediation rate.",
            "growth_areas": "Traceability needs farm-level mapping.",
            "general_message": None,
            "language": "en",
        },
        {
            "organisation_id": org_b.id,
            "organisation_code": org_b.code,
            "organisation_name": org_b.name,
            "year": 2024,
            "achievements": None,
            "growth_areas": None,
            "general_message": "General feedback paragraph override.",
            "language": "en",
        },
    ])
    excel_buffer = BytesIO()
    with pd.ExcelWriter(excel_buffer, engine="xlsxwriter") as writer:
        df.to_excel(writer, sheet_name="Member Feedback", index=False)
    excel_buffer.seek(0)

    content_type = (
        "application/vnd.openxmlformats-officedocument"
        ".spreadsheetml.sheet"
    )

    # 1. Test Dry Run
    files = {
        "file": (
            "test_import.xlsx",
            excel_buffer.getvalue(),
            content_type,
        )
    }
    data = {"dry_run": "true"}
    res_dry = await client.post(
        "/visualization/member-messages/upload",
        files=files,
        data=data,
        headers=headers_admin,
    )
    assert res_dry.status_code == 200
    res_dry_json = res_dry.json()
    assert res_dry_json["status"] == "success"
    assert res_dry_json["dry_run"] is True
    assert res_dry_json["total_rows"] == 2
    assert res_dry_json["imported"] == 2

    # 2. Test Actual Upload
    files_actual = {
        "file": (
            "test_import.xlsx",
            excel_buffer.getvalue(),
            content_type,
        )
    }
    res_actual = await client.post(
        "/visualization/member-messages/upload",
        files=files_actual,
        data={"dry_run": "false"},
        headers=headers_admin,
    )
    assert res_actual.status_code == 200
    res_actual_json = res_actual.json()
    assert res_actual_json["status"] == "success"
    assert res_actual_json["dry_run"] is False
    assert res_actual_json["imported"] == 2

    # Verify rows in database
    msg_a = session.query(MemberMessage).filter(
        MemberMessage.organisation == org_a.id,
        MemberMessage.year == 2024,
    ).first()
    assert msg_a is not None
    assert "**Achievements:**" in msg_a.message
    assert "High child labour remediation rate." in msg_a.message
    assert "**Growth area:**" in msg_a.message
    assert "Traceability needs farm-level mapping." in msg_a.message

    msg_b = session.query(MemberMessage).filter(
        MemberMessage.organisation == org_b.id,
        MemberMessage.year == 2024,
    ).first()
    assert msg_b is not None
    assert msg_b.message == "General feedback paragraph override."

    # Cleanup
    session.query(MemberMessage).filter(
        MemberMessage.organisation.in_([org_a.id, org_b.id]),
        MemberMessage.year == 2024,
    ).delete(synchronize_session=False)
    session.commit()


@pytest.mark.asyncio
async def test_get_individual_dashboard_indicator_tooltips_and_translations(
    client: AsyncClient, test_setup: dict
):
    """
    TASK-09.2: Verify that every indicator in individual dashboard response
    contains description and translations list with fallback support.
    """
    headers = {"Authorization": f"Bearer {test_setup['user_a_token']}"}
    res = await client.get(
        "/visualization/individual-dashboard", headers=headers
    )
    assert res.status_code == 200
    data = res.json()
    challenges = data.get("challenges", [])
    assert len(challenges) > 0

    all_indicators = []
    for ch in challenges:
        for ind in ch.get("indicators", []):
            all_indicators.append(ind)

    assert len(all_indicators) > 0
    for ind in all_indicators:
        assert "description" in ind
        assert ind["description"] is not None
        assert isinstance(ind["description"], str)
        assert len(ind["description"].strip()) > 0
        assert "translations" in ind
        assert isinstance(ind["translations"], list)


@pytest.mark.asyncio
async def test_indicator_dto_fallback_to_default_description(
    session: Session, test_setup: dict
):
    """
    TASK-09.2: Verify that VisualizationService falls back to
    DEFAULT_LOREM_IPSUM and empty list when description or
    translations are omitted.
    """
    from services.visualization_service import (
        VisualizationService,
        DEFAULT_LOREM_IPSUM,
    )

    service = VisualizationService()
    org_a = test_setup["org_a"]

    # Temporarily override config to simulate missing description
    original_config = service.benchmark_service._config
    try:
        service.benchmark_service._config = {
            "start_year": 2024,
            "end_year": 2024,
            "enable_peer_group_filter": False,
            "challenges": [
                {
                    "id": "test_challenge",
                    "name": "Test Challenge",
                    "indicators": [
                        {
                            "id": "test_ind_no_desc",
                            "name": "Test No Desc",
                            "formula": "ID86",
                        }
                    ],
                }
            ],
        }

        res = service.get_individual_dashboard(
            session=session,
            organisation_id=org_a.id,
            years=[2024],
        )

        ind = res["challenges"][0]["indicators"][0]
        assert ind["description"] == DEFAULT_LOREM_IPSUM
        assert ind["translations"] == []
    finally:
        service.benchmark_service._config = original_config


def test_individual_dashboard_year_index_remapping():
    """Verifies that an indicator with year_index_question maps to year."""
    from unittest.mock import MagicMock
    from services.visualization_service import VisualizationService

    service = VisualizationService()
    mock_session = MagicMock()

    mock_org = MagicMock()
    mock_org.id = 1
    mock_org.name = "Test Org"
    mock_pg = MagicMock()
    mock_pg.id = 10
    mock_pg.code = "TEST"
    mock_pg.name = "Test Peer Group"
    service.resolve_organisation_peer_group = MagicMock(
        return_value=(mock_org, mock_pg)
    )

    qid_950 = service.resolver.resolve_question_id(950)
    qid_845 = service.resolver.resolve_question_id(845)
    qid_1215 = service.resolver.resolve_question_id(1215)

    # In 2023 submission, answered 1215 with 2022
    # ID950 / ID845 = 45 / 100 = 0.45
    year_answers = {
        2022: {},
        2023: {
            qid_950: 45.0,
            qid_845: 100.0,
            qid_1215: 2022.0,
        },
    }
    service.extract_member_answers = MagicMock(return_value=year_answers)
    service.benchmark_service.get_peer_group_benchmarks = MagicMock(
        return_value={}
    )
    (
        mock_session.query.return_value
        .filter.return_value
        .order_by.return_value
        .all.return_value
    ) = []
    mock_session.query.return_value.order_by.return_value.all.return_value = []

    res = service.get_individual_dashboard(
        session=mock_session,
        organisation_id=1,
        years=[2022, 2023],
    )

    target_ind = None
    for ch in res["challenges"]:
        for ind in ch["indicators"]:
            if ind["id"] == "li_benchmark_above_100":
                target_ind = ind
                break
        if target_ind:
            break

    assert target_ind is not None
    series_2022 = next(s for s in target_ind["series"] if s["year"] == 2022)
    series_2023 = next(s for s in target_ind["series"] if s["year"] == 2023)

    # Remapped: 2022 has 0.45, 2023 has None
    assert series_2022["member"] == 0.45
    assert series_2023["member"] is None


@pytest.mark.asyncio
async def test_download_feedback_template_invalid_years_400(
    client: AsyncClient, test_setup: dict
):
    """Non-numeric years query returns 400 rather than 500 ValueError."""
    headers_admin = {
        "Authorization": f"Bearer {test_setup['sec_admin_token']}"
    }
    res = await client.get(
        "/visualization/member-messages/template?years=abc,xyz",
        headers=headers_admin,
    )
    assert res.status_code == 400
    assert "invalid years" in res.json().get("detail", "").lower()


@pytest.mark.asyncio
async def test_upload_feedback_validation_errors(
    client: AsyncClient, test_setup: dict
):
    """Rejects unsupported extension, empty, corrupt, and >5MB uploads."""
    headers_admin = {
        "Authorization": f"Bearer {test_setup['sec_admin_token']}"
    }

    # 1. Unsupported extension
    res_ext = await client.post(
        "/visualization/member-messages/upload",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        headers=headers_admin,
    )
    assert res_ext.status_code == 400
    assert (
        "unsupported file format"
        in res_ext.json().get("detail", "").lower()
    )

    # 2. Empty file
    res_empty = await client.post(
        "/visualization/member-messages/upload",
        files={"file": ("empty.csv", b"", "text/csv")},
        headers=headers_admin,
    )
    assert res_empty.status_code == 400
    assert "empty" in res_empty.json().get("detail", "").lower()

    # 3. Corrupt xlsx payload
    res_corrupt = await client.post(
        "/visualization/member-messages/upload",
        files={
            "file": (
                "corrupt.xlsx",
                b"not-a-valid-zip-excel",
                "application/octet-stream",
            )
        },
        headers=headers_admin,
    )
    assert res_corrupt.status_code == 400
    assert "unable to parse" in res_corrupt.json().get("detail", "").lower()

    # 4. Oversized payload (> 5 MB)
    oversized = b"a" * (5 * 1024 * 1024 + 10)
    res_large = await client.post(
        "/visualization/member-messages/upload",
        files={"file": ("big.csv", oversized, "text/csv")},
        headers=headers_admin,
    )
    assert res_large.status_code == 413


def test_extract_member_comments_and_dashboard_series_aggregation(
    session: Session, test_setup: dict
):
    """
    TASK-05: Verifies question comment extraction, deduplication across
    multi-question indicators & repeat rows, empty/whitespace filtering,
    and None when a year has no comments.
    """
    from routes.visualization import IndividualDashboardResponse
    from services.visualization_service import VisualizationService

    service = VisualizationService()
    org_a = test_setup["org_a"]

    form = session.query(Form).filter(Form.id == 7).first()
    if not form:
        form = Form(
            id=7,
            name="Member Survey Webform",
            description="Test",
            enable_prefilled_value=False,
            languages=["en"],
        )
        session.add(form)
        session.commit()

    qg = session.query(QuestionGroup).filter(QuestionGroup.form == 7).first()
    if not qg:
        qg = QuestionGroup(
            id=7790,
            form=7,
            name="Test Group",
            translations=[],
            repeat=False,
            order=1,
            description=None,
            repeat_text=None,
            leading_question=None,
            show_repeat_in_question_level=False,
        )
        session.add(qg)
        session.commit()

    qid_840 = service.resolver.resolve_question_id(840)
    qid_841 = service.resolver.resolve_question_id(841)
    q_meta = {
        qid_840: (
            "<b>Direct</b> farm coordinates",
            [{"language": "de", "name": "<b>Direkte</b> Koordinaten"}],
        ),
        qid_841: (
            "Farm polygon share",
            [{"language": "de", "name": "Anteil mit Polygonen"}],
        ),
    }
    created_q_meta = {}
    for qid, (q_name, q_trans) in q_meta.items():
        existing_q = session.query(Question).filter(Question.id == qid).first()
        if not existing_q:
            existing_q = Question(
                id=qid,
                name=q_name,
                form=7,
                question_group=qg.id,
                translations=q_trans,
                mandatory=False,
                datapoint_name=False,
                variable_name=f"ID{qid}",
                type=QuestionType.number,
                personal_data=False,
                rule={},
                tooltip=None,
                cascade=None,
                tooltip_translations=[],
                repeating_objects=[],
                order=qid,
                core_mandatory=False,
                deactivate=False,
                autofield={},
            )
            session.add(existing_q)
            session.commit()
        created_q_meta[qid] = existing_q

    sub_2022 = datetime(2022, 6, 15, 12, 0, 0)
    sub_2023 = datetime(2023, 6, 15, 12, 0, 0)
    data_2022 = Data(
        name="Org A 2022 Comments",
        form=7,
        geo=[],
        locked_by=None,
        created_by=1,
        organisation=org_a.id,
        submitted_by=1,
        created=sub_2022,
        updated=sub_2022,
        submitted=sub_2022,
    )
    data_2023 = Data(
        name="Org A 2023 Comments",
        form=7,
        geo=[],
        locked_by=None,
        created_by=1,
        organisation=org_a.id,
        submitted_by=1,
        created=sub_2023,
        updated=sub_2023,
        submitted=sub_2023,
    )
    session.add_all([data_2022, data_2023])
    session.commit()
    session.refresh(data_2022)
    session.refresh(data_2023)

    session.add_all(
        [
            Answer(
                data=data_2022.id,
                question=qid_840,
                created=sub_2022,
                value=10.0,
                repeat_index=0,
                comment="  Verified farm list  ",
            ),
            Answer(
                data=data_2022.id,
                question=qid_840,
                created=sub_2022,
                value=5.0,
                repeat_index=1,
                comment="Verified farm list",
            ),
            Answer(
                data=data_2022.id,
                question=qid_840,
                created=sub_2022,
                value=2.0,
                repeat_index=2,
                comment="Updated GPS boundary notes",
            ),
            Answer(
                data=data_2022.id,
                question=qid_841,
                created=sub_2022,
                value=20.0,
                repeat_index=0,
                comment="Includes cooperative polygons",
            ),
            Answer(
                data=data_2023.id,
                question=qid_840,
                created=sub_2023,
                value=15.0,
                repeat_index=0,
                comment="   ",
            ),
        ]
    )
    session.commit()

    res = service.get_individual_dashboard(
        session=session,
        organisation_id=org_a.id,
        years=[2022, 2023],
    )

    traceable_ind = None
    for ch in res["challenges"]:
        for ind in ch["indicators"]:
            if ind["id"] == "sourced_traceable":
                traceable_ind = ind
                break
        if traceable_ind:
            break

    assert traceable_ind is not None
    pt_2022 = next(s for s in traceable_ind["series"] if s["year"] == 2022)
    pt_2023 = next(s for s in traceable_ind["series"] if s["year"] == 2023)

    expected_840_name = VisualizationService._strip_html(
        created_q_meta[qid_840].name
    )
    expected_841_name = VisualizationService._strip_html(
        created_q_meta[qid_841].name
    )
    expected_840_trans = VisualizationService._sanitize_question_translations(
        created_q_meta[qid_840].translations
    )
    expected_841_trans = VisualizationService._sanitize_question_translations(
        created_q_meta[qid_841].translations
    )

    assert pt_2022["comments"] == [
        {
            "question_id": qid_840,
            "comments": ["Verified farm list", "Updated GPS boundary notes"],
        },
        {
            "question_id": qid_841,
            "comments": ["Includes cooperative polygons"],
        },
    ]
    assert res["question_metadata"][str(qid_840)] == {
        "name": expected_840_name,
        "translations": expected_840_trans,
    }
    assert res["question_metadata"][str(qid_841)] == {
        "name": expected_841_name,
        "translations": expected_841_trans,
    }
    assert "<b>" not in res["question_metadata"][str(qid_840)]["name"]
    assert pt_2023["comments"] is None

    validated = IndividualDashboardResponse(**res)
    assert validated.question_metadata is not None
    assert str(qid_840) in validated.question_metadata
    assert (
        validated.question_metadata[str(qid_840)].name == expected_840_name
    )


def test_individual_dashboard_year_index_remaps_comments():
    """
    TASK-05: Verifies comments on year_index_question indicators follow
    the remapped target_year.
    """
    from unittest.mock import MagicMock
    from services.visualization_service import VisualizationService

    service = VisualizationService()
    mock_session = MagicMock()
    mock_org = MagicMock()
    mock_org.id = 1
    mock_pg = MagicMock()
    mock_pg.id = 10
    mock_pg.code = "TEST"
    mock_pg.name = "Test PG"
    service.resolve_organisation_peer_group = MagicMock(
        return_value=(mock_org, mock_pg)
    )

    qid_950 = service.resolver.resolve_question_id(950)
    qid_845 = service.resolver.resolve_question_id(845)
    qid_1215 = service.resolver.resolve_question_id(1215)

    service.extract_member_answers = MagicMock(
        return_value={
            2022: {},
            2023: {qid_950: 45.0, qid_845: 100.0, qid_1215: 2022.0},
        }
    )
    service.extract_member_comments = MagicMock(
        return_value={
            2022: {},
            2023: {
                qid_950: {
                    "question_id": qid_950,
                    "question_name": "Households with LI gap measured",
                    "translations": [
                        {"language": "de", "name": "Haushalte mit LI-Lücke"}
                    ],
                    "comments": ["2022 benchmark study verified"],
                }
            },
        }
    )
    service.benchmark_service.get_peer_group_benchmarks = MagicMock(
        return_value={}
    )
    (
        mock_session.query.return_value.filter.return_value
        .order_by.return_value.all.return_value
    ) = []
    mock_session.query.return_value.order_by.return_value.all.return_value = []

    res = service.get_individual_dashboard(
        session=mock_session,
        organisation_id=1,
        years=[2022, 2023],
    )

    target_ind = None
    for ch in res["challenges"]:
        for ind in ch["indicators"]:
            if ind["id"] == "li_benchmark_above_100":
                target_ind = ind
                break
        if target_ind:
            break

    assert target_ind is not None
    pt_2022 = next(s for s in target_ind["series"] if s["year"] == 2022)
    pt_2023 = next(s for s in target_ind["series"] if s["year"] == 2023)
    assert pt_2022["comments"] == [
        {
            "question_id": qid_950,
            "comments": ["2022 benchmark study verified"],
        }
    ]
    assert res["question_metadata"] == {
        str(qid_950): {
            "name": "Households with LI gap measured",
            "translations": [
                {"language": "de", "name": "Haushalte mit LI-Lücke"}
            ],
        }
    }
    assert pt_2023["comments"] is None

    # Newer submission without comments mapping to same target_year clears old
    service.extract_member_answers = MagicMock(
        return_value={
            2022: {qid_950: 40.0, qid_845: 100.0, qid_1215: 2022.0},
            2023: {qid_950: 55.0, qid_845: 100.0, qid_1215: 2022.0},
        }
    )
    service.extract_member_comments = MagicMock(
        return_value={
            2022: {
                qid_950: {
                    "question_id": qid_950,
                    "question_name": "Households with LI gap measured",
                    "translations": None,
                    "comments": ["Stale 2022 submission comment"],
                }
            },
            2023: {},
        }
    )
    res_cleared = service.get_individual_dashboard(
        session=mock_session,
        organisation_id=1,
        years=[2022, 2023],
    )
    cleared_ind = next(
        ind
        for ch in res_cleared["challenges"]
        for ind in ch["indicators"]
        if ind["id"] == "li_benchmark_above_100"
    )
    cleared_pt_2022 = next(
        s for s in cleared_ind["series"] if s["year"] == 2022
    )
    assert cleared_pt_2022["member"] == 0.55
    assert cleared_pt_2022["comments"] is None


async def test_peer_group_dashboard_access_gating_endpoints(
    app: FastAPI, client: AsyncClient, test_setup: dict, session: Session
):
    """
    TASK-01 (#721):
    - /user/me returns has_dashboard_access True for sec_admin & mapped member,
      and False for unmapped member.
    - /organisation/isco attaches has_peer_group via batched lookup.
    - /visualization/individual-dashboard returns 403 for unmapped member even
      with ?peer_group_id=, while sec_admin keeps 200 override access.
    """
    org_c_id = test_setup["org_c"].id
    mapped_pg_id = test_setup["peer_group"].id

    user_c = User(
        name="User Gamma Unmapped",
        email="user_c_gating@akvo.org",
        phone_number="55555",
        password="hashed_pw",
        role=UserRole.member_user,
        approved=True,
        organisation=org_c_id,
    )
    user_c.email_verified = datetime.utcnow()
    session.add(user_c)
    session.commit()
    session.refresh(user_c)

    try:
        user_c_token = create_access_token(
            data={"email": user_c.email}
        )["token"]
        admin_headers = {
            "Authorization": f"Bearer {test_setup['sec_admin_token']}"
        }
        mapped_headers = {
            "Authorization": f"Bearer {test_setup['user_a_token']}"
        }
        unmapped_headers = {"Authorization": f"Bearer {user_c_token}"}

        res_me_admin = await client.get("/user/me", headers=admin_headers)
        assert res_me_admin.status_code == 200
        assert res_me_admin.json()["has_dashboard_access"] is True

        res_me_mapped = await client.get("/user/me", headers=mapped_headers)
        assert res_me_mapped.status_code == 200
        assert res_me_mapped.json()["has_dashboard_access"] is True

        res_me_unmapped = await client.get(
            "/user/me", headers=unmapped_headers
        )
        assert res_me_unmapped.status_code == 200
        assert res_me_unmapped.json()["has_dashboard_access"] is False

        res_isco = await client.get(
            "/organisation/isco", headers=admin_headers
        )
        assert res_isco.status_code == 200
        by_id = {o["id"]: o for o in res_isco.json()}
        assert by_id[test_setup["org_a"].id]["has_peer_group"] is True
        assert by_id[test_setup["org_b"].id]["has_peer_group"] is True
        assert by_id[org_c_id]["has_peer_group"] is False

        res_unmapped_plain = await client.get(
            "/visualization/individual-dashboard",
            headers=unmapped_headers,
        )
        assert res_unmapped_plain.status_code == 403

        res_unmapped_bypass = await client.get(
            "/visualization/individual-dashboard"
            f"?peer_group_id={mapped_pg_id}",
            headers=unmapped_headers,
        )
        assert res_unmapped_bypass.status_code == 403

        res_admin_override = await client.get(
            "/visualization/individual-dashboard"
            f"?organisation_id={org_c_id}&peer_group_id={mapped_pg_id}",
            headers=admin_headers,
        )
        assert res_admin_override.status_code == 200
    finally:
        session.delete(user_c)
        session.commit()


async def test_individual_dashboard_excludes_current_year_data_and_messages(
    app: FastAPI, client: AsyncClient, test_setup: dict, session: Session
):
    """
    TASK-02 (#721): Enforces max year = current_year - 1 uniformly across
    member_user and secretariat_admin, including MemberMessage queries and
    explicit ?years=<current_year> params.
    """
    from models.member_message import MemberMessage

    org_a_id = test_setup["org_a"].id
    current_year = datetime.now().year
    msg_current = MemberMessage(
        organisation=org_a_id,
        year=current_year,
        message="Unpublished current-year feedback",
    )
    session.add(msg_current)
    session.commit()

    try:
        member_headers = {
            "Authorization": f"Bearer {test_setup['user_a_token']}"
        }
        admin_headers = {
            "Authorization": f"Bearer {test_setup['sec_admin_token']}"
        }

        for hdrs in (member_headers, admin_headers):
            res_def = await client.get(
                "/visualization/individual-dashboard", headers=hdrs
            )
            assert res_def.status_code == 200
            d_def = res_def.json()
            assert max(d_def["years"]) <= current_year - 1
            assert current_year not in d_def["years"]
            assert all(
                m["year"] <= current_year - 1
                for m in (d_def.get("member_messages") or [])
            )
            if d_def.get("member_message"):
                assert d_def["member_message"]["year"] <= current_year - 1

            res_explicit = await client.get(
                f"/visualization/individual-dashboard?years={current_year}",
                headers=hdrs,
            )
            assert res_explicit.status_code == 200
            d_exp = res_explicit.json()
            assert d_exp["years"] == []
            assert d_exp["member_message"] is None
            assert d_exp["member_messages"] is None
    finally:
        session.delete(msg_current)
        session.commit()
