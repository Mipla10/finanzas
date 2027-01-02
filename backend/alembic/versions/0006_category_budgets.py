"""category budgets

Revision ID: 0006
Revises: 0005
Create Date: 2027-01-02 13:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006"
down_revision: str | Sequence[str] | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Solo agrega una tabla: no lee ni cambia ningún dato existente (003 RNF-7)."""
    op.create_table(
        "category_budgets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("amount_cents", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "amount_cents IS NULL OR amount_cents > 0",
            name=op.f("ck_category_budgets_amount_positive"),
        ),
        sa.CheckConstraint(
            "EXTRACT(DAY FROM effective_from) = 1",
            name=op.f("ck_category_budgets_starts_on_day_1"),
        ),
        sa.ForeignKeyConstraint(
            ["category_id", "owner_id"],
            ["categories.id", "categories.owner_id"],
            name="fk_category_budgets_category_owner",
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("fk_category_budgets_owner_id_users"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_category_budgets")),
        sa.UniqueConstraint(
            "owner_id",
            "category_id",
            "effective_from",
            name=op.f("uq_category_budgets_owner_id_category_id_effective_from"),
        ),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("category_budgets")
