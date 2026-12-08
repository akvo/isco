"""
Visualization Service for Individual Member Reporting Back Dashboard.

Coordinates member survey answer extraction, AST formula evaluation,
and peer group benchmark aggregation to deliver time-series comparison curves.
"""

import re
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy import extract
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from models.organisation import Organisation
from models.organisation_member import OrganisationMember
from models.peer_group import PeerGroup, PeerGroupMemberType
from models.member_message import MemberMessage
from models.data import Data
from models.answer import Answer
from services.benchmark_service import (
    BenchmarkService,
    extract_year_index,
    get_benchmark_service,
)
from services.formula_evaluator import FormulaEvaluator
from services.survey_id_resolver import SurveyIdResolver

DEFAULT_LOREM_IPSUM = (
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit. "
    "Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua."
)


class VisualizationService:
    """
    Service coordinating individual dashboard data aggregation,
    member formula evaluation, and peer group benchmark integration.
    """

    def __init__(
        self,
        benchmark_service: Optional[BenchmarkService] = None,
        evaluator: Optional[FormulaEvaluator] = None,
        resolver: Optional[SurveyIdResolver] = None,
    ):
        self.benchmark_service = benchmark_service or get_benchmark_service()
        self.evaluator = evaluator or self.benchmark_service.evaluator
        self.resolver = resolver or self.benchmark_service.resolver

    @property
    def config(self) -> Dict[str, Any]:
        """Declarative configuration loaded via benchmark service."""
        return self.benchmark_service.config

    def resolve_organisation_peer_group(
        self, session: Session, organisation_id: int
    ) -> Tuple[Organisation, PeerGroup]:
        """
        Resolves organisation and its mapped peer group from member_type.
        Raises 404 if organisation is not found, or 422 if no peer group.
        """
        org = (
            session.query(Organisation)
            .filter(Organisation.id == organisation_id)
            .first()
        )
        if not org:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Organisation {organisation_id} not found",
            )

        org_members = (
            session.query(OrganisationMember.member_type)
            .filter(OrganisationMember.organisation == organisation_id)
            .order_by(OrganisationMember.id.asc())
            .all()
        )
        mt_ids = [m[0] for m in org_members if m[0] is not None]
        if not mt_ids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Organisation has no mapped member type",
            )

        mapping = (
            session.query(PeerGroupMemberType)
            .filter(PeerGroupMemberType.member_type_id.in_(mt_ids))
            .order_by(
                PeerGroupMemberType.peer_group_id.asc(),
                PeerGroupMemberType.id.asc(),
            )
            .first()
        )
        if not mapping or not mapping.peer_group_detail:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Organisation has no mapped peer group",
            )

        return org, mapping.peer_group_detail

    def _try_resolve_assigned_peer_group(
        self, session: Session, organisation_id: int
    ) -> Optional[PeerGroup]:
        """Returns assigned peer group if mapped, else None."""
        try:
            _, assigned_pg = self.resolve_organisation_peer_group(
                session=session, organisation_id=organisation_id
            )
            return assigned_pg
        except HTTPException as exc:
            if exc.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY:
                return None
            raise

    def _extract_latest_submission_ids(
        self,
        session: Session,
        organisation_id: int,
        years: List[int],
    ) -> Tuple[List[int], Dict[int, int]]:
        """
        Finds the latest submitted Data ID per (year, form) for an
        organisation across target years.
        """
        data_rows = (
            session.query(
                Data.id,
                Data.form,
                extract("year", Data.submitted).label("sub_year"),
                Data.submitted,
            )
            .filter(
                Data.organisation == organisation_id,
                Data.submitted.isnot(None),
                extract("year", Data.submitted).in_(years),
            )
            .order_by(Data.submitted.desc(), Data.id.desc())
            .all()
        )

        latest_submissions: Dict[Tuple[int, int], int] = {}
        data_to_year: Dict[int, int] = {}

        for row in data_rows:
            year = int(row.sub_year)
            key = (year, row.form)
            if key not in latest_submissions:
                latest_submissions[key] = row.id
                data_to_year[row.id] = year

        return list(latest_submissions.values()), data_to_year

    def extract_member_answers(
        self,
        session: Session,
        organisation_id: int,
        years: List[int],
    ) -> Dict[int, Dict[int, Any]]:
        """
        Extracts submitted survey answers for organisation across target years.
        Selects the latest submission per (year, form).
        Returns a dictionary mapping: year -> question_id -> value/list.
        """
        selected_data_ids, data_to_year = self._extract_latest_submission_ids(
            session=session,
            organisation_id=organisation_id,
            years=years,
        )
        year_answers: Dict[int, Dict[int, Any]] = {y: {} for y in years}

        if not selected_data_ids:
            return year_answers

        answer_rows = (
            session.query(
                Answer.data,
                Answer.question,
                Answer.value,
                Answer.repeat_index,
            )
            .filter(Answer.data.in_(selected_data_ids))
            .order_by(Answer.repeat_index.asc(), Answer.id.asc())
            .all()
        )

        for a_row in answer_rows:
            if a_row.data not in data_to_year:
                continue
            y = data_to_year[a_row.data]
            qid = a_row.question
            val = a_row.value
            curr = year_answers[y].get(qid)
            if curr is None:
                year_answers[y][qid] = val
            elif isinstance(curr, list):
                curr.append(val)
            else:
                year_answers[y][qid] = [curr, val]

        return year_answers

    def extract_member_comments(
        self,
        session: Session,
        organisation_id: int,
        years: List[int],
    ) -> Dict[int, Dict[int, List[str]]]:
        """
        Extracts non-empty survey question comments for organisation across
        target years, deduplicated per (year, question_id) in display order.
        """
        selected_data_ids, data_to_year = self._extract_latest_submission_ids(
            session=session,
            organisation_id=organisation_id,
            years=years,
        )
        year_comments: Dict[int, Dict[int, List[str]]] = {y: {} for y in years}

        if not selected_data_ids:
            return year_comments

        comment_rows = (
            session.query(
                Answer.data,
                Answer.question,
                Answer.comment,
                Answer.repeat_index,
            )
            .filter(
                Answer.data.in_(selected_data_ids),
                Answer.comment.isnot(None),
            )
            .order_by(Answer.repeat_index.asc(), Answer.id.asc())
            .all()
        )

        for c_row in comment_rows:
            if c_row.data not in data_to_year:
                continue
            cleaned = (c_row.comment or "").strip()
            if not cleaned:
                continue
            y = data_to_year[c_row.data]
            qid = c_row.question
            existing = year_comments[y].setdefault(qid, [])
            if cleaned not in existing:
                existing.append(cleaned)

        return year_comments

    @staticmethod
    def _extract_formula_question_ids(formula: str) -> List[int]:
        """Returns unique resolved question IDs referenced in formula."""
        if not formula:
            return []
        return list(
            dict.fromkeys(int(m) for m in re.findall(r"\bID(\d+)\b", formula))
        )

    @staticmethod
    def _collect_indicator_comments(
        question_ids: List[int],
        comments_for_year: Dict[int, List[str]],
    ) -> Optional[List[str]]:
        """Aggregates distinct comments across indicator questions."""
        collected: List[str] = []
        seen = set()
        for qid in question_ids:
            for comment in comments_for_year.get(qid, []):
                if comment not in seen:
                    seen.add(comment)
                    collected.append(comment)
        return collected if collected else None

    def get_individual_dashboard(
        self,
        session: Session,
        organisation_id: int,
        years: Optional[List[int]] = None,
        peer_group_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Main entrypoint generating full individual member dashboard payload.
        Resolves peer group, evaluates member values, merges peer averages.
        """
        enable_filter = bool(self.config.get("enable_peer_group_filter", True))

        if (
            enable_filter
            and peer_group_id is not None
            and isinstance(peer_group_id, int)
        ):
            benchmark_peer_group = (
                session.query(PeerGroup)
                .filter(PeerGroup.id == peer_group_id)
                .first()
            )
            if not benchmark_peer_group:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Peer group {peer_group_id} not found",
                )
            org = (
                session.query(Organisation)
                .filter(Organisation.id == organisation_id)
                .first()
            )
            if not org:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Organisation {organisation_id} not found",
                )
            assigned_peer_group = self._try_resolve_assigned_peer_group(
                session=session, organisation_id=organisation_id
            )
        else:
            _, assigned_peer_group = self.resolve_organisation_peer_group(
                session=session, organisation_id=organisation_id
            )
            benchmark_peer_group = assigned_peer_group

        resolved_years = self.benchmark_service.resolve_years(years)

        # 1. Extract member survey submissions and question comments
        year_answers = self.extract_member_answers(
            session=session,
            organisation_id=organisation_id,
            years=resolved_years,
        )
        year_comments = self.extract_member_comments(
            session=session,
            organisation_id=organisation_id,
            years=resolved_years,
        )

        # 2. Retrieve peer group benchmarks from BenchmarkService
        benchmarks = self.benchmark_service.get_peer_group_benchmarks(
            session=session,
            peer_group_id=benchmark_peer_group.id,
            current_org_id=organisation_id,
            years=resolved_years,
        )

        # Index benchmarks by (indicator_id, year)
        bench_lookup: Dict[Tuple[str, int], Dict[str, Any]] = {}
        for ind_id, b_list in benchmarks.items():
            for pt in b_list:
                bench_lookup[(ind_id, pt["year"])] = pt

        # 3. Assemble challenges and indicators
        challenges_dto = []
        for ch in self.config.get("challenges", []):
            ch_dto = {
                "id": ch["id"],
                "name": ch["name"],
                "indicators": [],
            }

            for ind in ch.get("indicators", []):
                ind_id = ind["id"]
                formula = ind["formula"]
                resolved_formula = self.resolver.resolve_formula(formula)
                resolved_qids = self._extract_formula_question_ids(
                    resolved_formula
                )
                year_index_qid = ind.get("year_index_question")
                resolved_year_qid = (
                    self.resolver.resolve_question_id(year_index_qid)
                    if year_index_qid
                    else None
                )

                series = []
                if resolved_year_qid:
                    member_values_by_year: Dict[int, Optional[float]] = {}
                    member_comments_by_year: Dict[
                        int, Optional[List[str]]
                    ] = {}
                    for sub_y in sorted(resolved_years):
                        answers_for_year = year_answers.get(sub_y, {})
                        if not answers_for_year:
                            continue
                        raw_val = self.evaluator.evaluate(
                            resolved_formula, answers_for_year
                        )
                        if raw_val is not None:
                            calc_val = round(float(raw_val), 4)
                            raw_target_year = answers_for_year.get(
                                resolved_year_qid
                            )
                            target_year = extract_year_index(raw_target_year)
                            if target_year is None:
                                target_year = sub_y
                            member_values_by_year[target_year] = calc_val
                            ind_comments = self._collect_indicator_comments(
                                resolved_qids, year_comments.get(sub_y, {})
                            )
                            if ind_comments:
                                member_comments_by_year[target_year] = (
                                    ind_comments
                                )

                    for y in resolved_years:
                        calc_val = member_values_by_year.get(y)
                        b_pt = bench_lookup.get((ind_id, y), {})
                        series.append(
                            {
                                "year": y,
                                "member": calc_val,
                                "isco_median": b_pt.get("isco_median"),
                                "gisco_median": b_pt.get("gisco_median"),
                                "comments": member_comments_by_year.get(y),
                            }
                        )
                else:
                    for y in resolved_years:
                        answers_for_year = year_answers.get(y, {})
                        calc_val = None
                        if answers_for_year:
                            raw_val = self.evaluator.evaluate(
                                resolved_formula, answers_for_year
                            )
                            if raw_val is not None:
                                calc_val = round(float(raw_val), 4)

                        b_pt = bench_lookup.get((ind_id, y), {})
                        series.append(
                            {
                                "year": y,
                                "member": calc_val,
                                "isco_median": b_pt.get("isco_median"),
                                "gisco_median": b_pt.get("gisco_median"),
                                "comments": self._collect_indicator_comments(
                                    resolved_qids,
                                    year_comments.get(y, {}),
                                ),
                            }
                        )

                ind_dto = {
                    "id": ind_id,
                    "name": ind["name"],
                    "country": ind.get("country", "Global"),
                    "unit": ind.get("unit", ind.get("type", "percentage")),
                    "chart_type": ind.get("chart_type", "line"),
                    "higher_is_better": ind.get("higher_is_better", True),
                    "peer_aggregation": (
                        self.benchmark_service.resolve_aggregation_strategy(
                            ind
                        )
                    ),
                    "description": (
                        ind.get("description") or DEFAULT_LOREM_IPSUM
                    ),
                    "translations": ind.get("translations", []),
                    "series": series,
                }
                ch_dto["indicators"].append(ind_dto)

            challenges_dto.append(ch_dto)

        if enable_filter:
            all_peer_groups = (
                session.query(PeerGroup)
                .order_by(PeerGroup.id.asc())
                .all()
            )
            peer_groups_dto = [
                {"id": pg.id, "code": pg.code, "name": pg.name}
                for pg in all_peer_groups
            ]
        else:
            peer_groups_dto = []

        # Query all member messages for target organisation
        all_member_msgs = (
            session.query(MemberMessage)
            .filter(MemberMessage.organisation == organisation_id)
            .order_by(MemberMessage.year.desc())
            .all()
        )

        member_messages_dto = (
            [
                {
                    "id": m.id,
                    "year": m.year,
                    "message": m.message,
                    "translations": m.translations,
                }
                for m in all_member_msgs
            ]
            if all_member_msgs
            else None
        )

        # Resolve primary/active member message (latest or requested year)
        member_msg = None
        if years and len(years) == 1:
            for m in all_member_msgs:
                if m.year == years[0]:
                    member_msg = m
                    break
        elif all_member_msgs:
            member_msg = all_member_msgs[0]

        member_message_dto = None
        if member_msg:
            member_message_dto = {
                "id": member_msg.id,
                "year": member_msg.year,
                "message": member_msg.message,
                "translations": member_msg.translations,
            }

        return {
            "assigned_peer_group": (
                {
                    "id": assigned_peer_group.id,
                    "code": assigned_peer_group.code,
                    "name": assigned_peer_group.name,
                }
                if assigned_peer_group
                else None
            ),
            "active_peer_group": {
                "id": benchmark_peer_group.id,
                "code": benchmark_peer_group.code,
                "name": benchmark_peer_group.name,
            },
            "years": resolved_years,
            "challenges": challenges_dto,
            "peer_groups": peer_groups_dto,
            "enable_peer_group_filter": enable_filter,
            "peer_aggregation": (
                self.benchmark_service.resolve_aggregation_strategy()
            ),
            "member_message": member_message_dto,
            "member_messages": member_messages_dto,
        }


_visualization_service_instance: Optional[VisualizationService] = None


def get_visualization_service() -> VisualizationService:
    """Dependency provider returning singleton service instance."""
    global _visualization_service_instance
    if _visualization_service_instance is None:
        _visualization_service_instance = VisualizationService()
    return _visualization_service_instance
