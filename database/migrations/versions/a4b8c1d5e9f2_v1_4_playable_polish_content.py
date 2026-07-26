"""v1.4 playable polish content

Revision ID: a4b8c1d5e9f2
Revises: f3b1a7c9d204
Create Date: 2026-07-27
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a4b8c1d5e9f2"
down_revision: str | None = "f3b1a7c9d204"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Existing IDs from previous migrations
VALERIS_ID = "56000000-0000-0000-0000-000000000005"
OUTSKIRTS_ID = "56000000-0000-0000-0000-000000000001"
GREENWOOD_ID = "56000000-0000-0000-0000-000000000002"
HAGAR_ID = "74000000-0000-0000-0000-000000000006"
MARCUS_ID = "74000000-0000-0000-0000-000000000004"
ELARA_ID = "74000000-0000-0000-0000-000000000001"
SLIME_ID = "70000000-0000-0000-0000-000000000001"
SENTRY_ID = "70000000-0000-0000-0000-000000000004"

# New IDs for v1.4
QUEST_FRONTIER_ERRAND_ID = "75000000-0000-0000-0000-000000000010"
QUEST_SYLVAN_GUARDIAN_ID = "75000000-0000-0000-0000-000000000011"
SLIME_ROAD_ENCOUNTER_ID = "71000000-0000-0000-0000-000000000005"
STEP_ERRAND_MARCUS_ID = "76000000-0000-0000-0000-000000000009"
STEP_ERRAND_GREENWOOD_ID = "76000000-0000-0000-0000-000000000010"
STEP_GUARDIAN_SENTRY_ID = "76000000-0000-0000-0000-000000000011"


def upgrade() -> None:
    # 1. Level-1 quest chain that leads new characters out of Valeris City.
    quests = sa.table(
        "quests",
        sa.column("id", sa.Uuid()),
        sa.column("title", sa.String()),
        sa.column("description", sa.Text()),
        sa.column("location_id", sa.Uuid()),
        sa.column("giver_npc_id", sa.Uuid()),
        sa.column("faction_id", sa.Uuid()),
        sa.column("minimum_level", sa.SmallInteger()),
        sa.column("prerequisites", sa.JSON()),
        sa.column("rewards", sa.JSON()),
        sa.column("repeatable", sa.Boolean()),
    )
    op.bulk_insert(
        quests,
        [
            {
                "id": QUEST_FRONTIER_ERRAND_ID,
                "title": "The Frontier Errand",
                "description": (
                    "Hagar has a consignment of toolheads bound for Captain "
                    "Marcus at the Valeris Outskirts. Carry it down the road, "
                    "then scout onward to the Greenwood Verge and see the "
                    "frontier for yourself."
                ),
                "location_id": VALERIS_ID,
                "giver_npc_id": HAGAR_ID,
                "faction_id": None,
                "minimum_level": 1,
                "prerequisites": [],
                "rewards": {"experience": 120, "gold": 60, "reputation": 0},
                "repeatable": False,
            },
            {
                "id": QUEST_SYLVAN_GUARDIAN_ID,
                "title": "The Sylvan Guardian",
                "description": (
                    "The Ancient Sentry that bars the deep forest must fall. "
                    "Warden Elara asks you to end its long vigil at the Sylvan "
                    "Branch and open the path beyond - the final trial of the "
                    "Valerian frontier."
                ),
                "location_id": GREENWOOD_ID,
                "giver_npc_id": ELARA_ID,
                "faction_id": None,
                "minimum_level": 3,
                "prerequisites": [],
                "rewards": {"experience": 500, "gold": 400, "reputation": 0},
                "repeatable": False,
            },
        ],
    )

    steps = sa.table(
        "quest_steps",
        sa.column("id", sa.Uuid()),
        sa.column("quest_id", sa.Uuid()),
        sa.column("sequence", sa.SmallInteger()),
        sa.column("objective_type", sa.String()),
        sa.column("target_id", sa.Uuid()),
        sa.column("description", sa.Text()),
        sa.column("required_count", sa.Integer()),
    )
    op.bulk_insert(
        steps,
        [
            {
                "id": STEP_ERRAND_MARCUS_ID,
                "quest_id": QUEST_FRONTIER_ERRAND_ID,
                "sequence": 0,
                "objective_type": "NPC_HELP",
                "target_id": MARCUS_ID,
                "description": (
                    "Deliver Hagar's toolhead consignment to Captain Marcus "
                    "at the Valeris Outskirts."
                ),
                "required_count": 1,
            },
            {
                "id": STEP_ERRAND_GREENWOOD_ID,
                "quest_id": QUEST_FRONTIER_ERRAND_ID,
                "sequence": 1,
                "objective_type": "LOCATION_DISCOVERY",
                "target_id": GREENWOOD_ID,
                "description": (
                    "Scout the road onward and reach the Greenwood Verge."
                ),
                "required_count": 1,
            },
            {
                "id": STEP_GUARDIAN_SENTRY_ID,
                "quest_id": QUEST_SYLVAN_GUARDIAN_ID,
                "sequence": 0,
                "objective_type": "MONSTER_KILL",
                "target_id": SENTRY_ID,
                "description": (
                    "Defeat the Ancient Sentry, Guardian of the Path, at the "
                    "Sylvan Branch."
                ),
                "required_count": 1,
            },
        ],
    )

    # 2. A level-1 encounter on the road so the Outskirts are no longer empty.
    encounters = sa.table(
        "encounter_definitions",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("location_id", sa.Uuid()),
        sa.column("monster_id", sa.Uuid()),
        sa.column("difficulty", sa.String()),
        sa.column("enabled", sa.Boolean()),
    )
    op.bulk_insert(
        encounters,
        [
            {
                "id": SLIME_ROAD_ENCOUNTER_ID,
                "name": "Slime on the Road",
                "location_id": OUTSKIRTS_ID,
                "monster_id": SLIME_ID,
                "difficulty": "NORMAL",
                "enabled": True,
            }
        ],
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            "DELETE FROM quest_steps WHERE quest_id IN (CAST(:q1 AS UUID), CAST(:q2 AS UUID))"
        ).bindparams(q1=QUEST_FRONTIER_ERRAND_ID, q2=QUEST_SYLVAN_GUARDIAN_ID)
    )
    op.execute(
        sa.text(
            "DELETE FROM quests WHERE id IN (CAST(:q1 AS UUID), CAST(:q2 AS UUID))"
        ).bindparams(q1=QUEST_FRONTIER_ERRAND_ID, q2=QUEST_SYLVAN_GUARDIAN_ID)
    )
    op.execute(
        sa.text(
            "DELETE FROM encounter_definitions WHERE id = CAST(:e1 AS UUID)"
        ).bindparams(e1=SLIME_ROAD_ENCOUNTER_ID)
    )
