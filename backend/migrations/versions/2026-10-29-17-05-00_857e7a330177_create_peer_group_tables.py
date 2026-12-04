"""create peer_group and peer_group_member_type tables

Revision ID: 857e7a330177
Revises: 9f3c1b82a74e
Create Date: 2026-10-29 17:05:00.000000

Architecture Note:
    - This migration strictly handles DDL (creating `peer_group` and
      `peer_group_member_type` tables, foreign keys, and indices) and seeds
      the 4 foundational harmonized peer group structural rows.
    - Initial mappings between peer groups and `member_type` are managed
      via the idempotent seeder `python -m seeder.peer_group` and the
      Secretariat Admin UI (/manage-peer-group) to preserve migration
      determinism across fresh test and production databases.
"""

from datetime import datetime
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "857e7a330177"
down_revision = "9f3c1b82a74e"
branch_labels = None
depends_on = None

FOUNDATIONAL_PEER_GROUPS = [
    (
        "Trader/Processor",
        "trader_processor",
        "Traders and cocoa processors cohort",
    ),
    (
        "Large Manufacturer",
        "large_manufacturer",
        "Large industrial cocoa & chocolate manufacturers",
    ),
    (
        "SME",
        "sme",
        "Small and medium enterprises / manufacturers",
    ),
    (
        "Retail",
        "retail",
        "Retailers cohort",
    ),
]


def _create_index_if_not_exists(insp, index_name, table_name, cols, **kw):
    existing = {idx["name"] for idx in insp.get_indexes(table_name)}
    if index_name not in existing:
        op.create_index(index_name, table_name, cols, **kw)


def upgrade():
    bind = op.get_bind()
    insp = sa.inspect(bind)
    existing_tables = set(insp.get_table_names())

    # 1. Create peer_group table
    if "peer_group" not in existing_tables:
        op.create_table(
            "peer_group",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("name", sa.String(), nullable=False),
            sa.Column("code", sa.String(), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("created", sa.DateTime(), nullable=True),
            sa.PrimaryKeyConstraint("id"),
        )
    _create_index_if_not_exists(
        insp,
        op.f("ix_peer_group_id"),
        "peer_group",
        ["id"],
        unique=False,
    )
    _create_index_if_not_exists(
        insp,
        op.f("ix_peer_group_code"),
        "peer_group",
        ["code"],
        unique=True,
    )

    # 2. Create peer_group_member_type table
    if "peer_group_member_type" not in existing_tables:
        op.create_table(
            "peer_group_member_type",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("peer_group_id", sa.Integer(), nullable=False),
            sa.Column("member_type_id", sa.Integer(), nullable=False),
            sa.Column(
                "isco_scope",
                sa.String(),
                nullable=False,
                server_default="ALL",
            ),
            sa.ForeignKeyConstraint(
                ["peer_group_id"],
                ["peer_group.id"],
                ondelete="CASCADE",
            ),
            sa.ForeignKeyConstraint(
                ["member_type_id"],
                ["member_type.id"],
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "peer_group_id",
                "member_type_id",
                name="uix_peer_group_member_type",
            ),
        )
    _create_index_if_not_exists(
        insp,
        op.f("ix_peer_group_member_type_id"),
        "peer_group_member_type",
        ["id"],
        unique=False,
    )
    _create_index_if_not_exists(
        insp,
        op.f("ix_peer_group_member_type_peer_group_id"),
        "peer_group_member_type",
        ["peer_group_id"],
        unique=False,
    )
    _create_index_if_not_exists(
        insp,
        op.f("ix_peer_group_member_type_member_type_id"),
        "peer_group_member_type",
        ["member_type_id"],
        unique=False,
    )

    # 3. Seed 4 Foundational Harmonized Peer Groups
    peer_group_tbl = sa.table(
        "peer_group",
        sa.column("id", sa.Integer),
        sa.column("name", sa.String),
        sa.column("code", sa.String),
        sa.column("description", sa.Text),
        sa.column("created", sa.DateTime),
    )
    now = datetime.utcnow()
    for name, code, desc in FOUNDATIONAL_PEER_GROUPS:
        existing = bind.execute(
            sa.select([peer_group_tbl.c.id]).where(
                peer_group_tbl.c.code == code
            )
        ).fetchone()
        if not existing:
            bind.execute(
                peer_group_tbl.insert().values(
                    name=name,
                    code=code,
                    description=desc,
                    created=now,
                )
            )


def _drop_index_if_exists(insp, index_name, table_name):
    existing = {idx["name"] for idx in insp.get_indexes(table_name)}
    if index_name in existing:
        op.drop_index(index_name, table_name=table_name)


def downgrade():
    insp = sa.inspect(op.get_bind())
    _drop_index_if_exists(
        insp,
        op.f("ix_peer_group_member_type_member_type_id"),
        "peer_group_member_type",
    )
    _drop_index_if_exists(
        insp,
        op.f("ix_peer_group_member_type_peer_group_id"),
        "peer_group_member_type",
    )
    _drop_index_if_exists(
        insp,
        op.f("ix_peer_group_member_type_id"),
        "peer_group_member_type",
    )
    op.drop_table("peer_group_member_type")
    _drop_index_if_exists(insp, op.f("ix_peer_group_code"), "peer_group")
    _drop_index_if_exists(insp, op.f("ix_peer_group_id"), "peer_group")
    op.drop_table("peer_group")
