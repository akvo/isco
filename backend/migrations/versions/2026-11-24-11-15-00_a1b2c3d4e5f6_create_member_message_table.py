"""create member_message table

Revision ID: a1b2c3d4e5f6
Revises: 857e7a330177
Create Date: 2026-11-24 11:15:00.000000

Architecture Note:
    - Creates `member_message` table for annual qualitative feedback
      per member organization.
    - Foreign key to `organisation.id` with cascade deletion.
    - Unique constraint `uq_member_message_org_year` on `(organisation, year)`.
    - Multilingual translation column using ISCO standard `ARRAY(JSONB)`.
"""

from alembic import op
import sqlalchemy as sa
import sqlalchemy.dialects.postgresql as pg


# revision identifiers, used by Alembic.
revision = "a1b2c3d4e5f6"
down_revision = "857e7a330177"
branch_labels = None
depends_on = None


def _create_index_if_not_exists(insp, index_name, table_name, cols, **kw):
    existing = {idx["name"] for idx in insp.get_indexes(table_name)}
    if index_name not in existing:
        op.create_index(index_name, table_name, cols, **kw)


def _drop_index_if_exists(insp, index_name, table_name):
    existing = {idx["name"] for idx in insp.get_indexes(table_name)}
    if index_name in existing:
        op.drop_index(index_name, table_name=table_name)


def upgrade():
    insp = sa.inspect(op.get_bind())
    if "member_message" not in insp.get_table_names():
        op.create_table(
            "member_message",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("organisation", sa.Integer(), nullable=False),
            sa.Column("year", sa.Integer(), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("translations", pg.ARRAY(pg.JSONB), nullable=True),
            sa.Column(
                "created",
                sa.DateTime(),
                server_default=sa.text("now()"),
                nullable=False,
            ),
            sa.Column("updated", sa.DateTime(), nullable=True),
            sa.ForeignKeyConstraint(
                ["organisation"],
                ["organisation.id"],
                ondelete="CASCADE",
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "organisation",
                "year",
                name="uq_member_message_org_year",
            ),
        )
    _create_index_if_not_exists(
        insp,
        op.f("ix_member_message_id"),
        "member_message",
        ["id"],
        unique=False,
    )
    _create_index_if_not_exists(
        insp,
        op.f("ix_member_message_organisation"),
        "member_message",
        ["organisation"],
        unique=False,
    )
    _create_index_if_not_exists(
        insp,
        op.f("ix_member_message_year"),
        "member_message",
        ["year"],
        unique=False,
    )


def downgrade():
    insp = sa.inspect(op.get_bind())
    _drop_index_if_exists(
        insp,
        op.f("ix_member_message_year"),
        "member_message",
    )
    _drop_index_if_exists(
        insp,
        op.f("ix_member_message_organisation"),
        "member_message",
    )
    _drop_index_if_exists(
        insp,
        op.f("ix_member_message_id"),
        "member_message",
    )
    op.drop_table("member_message")
