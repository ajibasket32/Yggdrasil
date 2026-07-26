"""v1.4 playable-polish coverage: onboarding quest chain, road encounter,
out-of-combat item use, and the MONSTER_KILL finale objective."""

import typing
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import text

from app.core.database import engine, session_factory
from app.main import app
from app.repositories.combat import CombatUnitOfWork
from app.repositories.gameplay import GameUnitOfWork
from app.repositories.world import WorldUnitOfWork
from app.schemas.combat import CombatActionRequest, StartCombatRequest
from app.schemas.gameplay import CreateCharacterRequest
from app.services.combat import CombatService
from app.services.gameplay import CharacterService, GameplayRuleViolation
from app.services.world import WorldService


async def _create_character(player_id: UUID, name: str) -> typing.Any:
    async with session_factory() as session:
        service = CharacterService(GameUnitOfWork(session))
        definitions = await service.creation_definitions()
        warrior = next(
            value for value in definitions.starting_jobs if value.name == "Warrior"
        )
        return await service.create_character(
            player_id,
            CreateCharacterRequest(
                name=name,
                race_id=definitions.races[0].id,
                gender="Unspecified",
                alignment="NEUTRAL",
                starting_job_id=warrior.id,
            ),
            f"create-{player_id}",
        )


async def _travel_to(
    player_id: UUID, character_id: UUID, location_name: str, key: str
) -> None:
    async with session_factory() as session:
        service = CharacterService(GameUnitOfWork(session))
        locations = await service.locations(player_id, character_id)
        destination = next(
            value for value in locations if value.name == location_name
        )
        await service.travel(player_id, character_id, destination.id, key)


@pytest.mark.asyncio
async def test_frontier_errand_guides_a_new_character_out_of_valeris(
    clean_gameplay_database: None,
) -> None:
    player_id = uuid4()
    character = await _create_character(player_id, "Errand Runner")
    assert character.current_location.name == "Valeris City"
    assert character.level == 1

    async with session_factory() as session:
        world = WorldService(WorldUnitOfWork(session))
        quests = await world.quests(player_id, character.id)
        errand = next(
            value for value in quests if value.title == "The Frontier Errand"
        )
        assert errand.minimum_level == 1
        assert errand.status == "NOT_STARTED"
        accepted = await world.accept_quest(
            player_id, character.id, errand.id, "accept-errand"
        )
    assert accepted.status == "ACTIVE"
    assert [step.objective_type for step in accepted.steps] == [
        "NPC_HELP",
        "LOCATION_DISCOVERY",
    ]

    await _travel_to(player_id, character.id, "Valeris Outskirts", "travel-outskirts")

    async with session_factory() as session:
        combat = CombatService(CombatUnitOfWork(session))
        encounters = await combat.available_encounters(player_id, character.id)
    slime = next(value for value in encounters if value.name == "Slime on the Road")
    assert slime.monster_name == "Greenwood Slime"
    assert slime.monster_level == 1
    assert slime.difficulty == "NORMAL"

    async with session_factory() as session:
        world = WorldService(WorldUnitOfWork(session))
        marcus = next(
            value
            for value in await world.npcs(player_id, character.id)
            if value.name == "Captain Marcus"
        )
        interaction = await world.interact(
            player_id, character.id, marcus.id, "OFFER_HELP", "help-marcus"
        )
    assert interaction.quest_progressed

    await _travel_to(player_id, character.id, "Greenwood Verge", "travel-greenwood")

    async with session_factory() as session:
        world = WorldService(WorldUnitOfWork(session))
        progressed = next(
            value
            for value in await world.quests(player_id, character.id)
            if value.id == errand.id
        )
        assert progressed.objectives_complete
        completed = await world.submit_quest(
            player_id, character.id, errand.id, "submit-errand"
        )
    assert completed.status == "COMPLETED"
    assert completed.rewards == {"experience": 120, "gold": 60, "reputation": 0}

    async with session_factory() as session:
        sheet = await CharacterService(GameUnitOfWork(session)).get_character(
            player_id, character.id
        )
    # 120 quest XP levels the character 1 -> 2 (cost 100) leaving 20 over.
    assert sheet.level == 2
    assert sheet.experience == 20
    assert sheet.gold == character.gold + 60


@pytest.mark.asyncio
async def test_field_potion_use_restores_hp_and_replays_idempotently(
    clean_gameplay_database: None,
) -> None:
    player_id = uuid4()
    character = await _create_character(player_id, "Potion Sipper")

    async with session_factory() as session:
        inventory = await CharacterService(GameUnitOfWork(session)).inventory(
            player_id, character.id
        )
    potion = next(value for value in inventory.items if value.name == "Field Potion")

    async with engine.begin() as connection:
        await connection.execute(
            text("UPDATE characters SET current_hp = 10 WHERE id = :id"),
            {"id": character.id},
        )

    headers = {
        "X-Player-ID": str(player_id),
        "Idempotency-Key": "use-field-potion",
    }
    body = {"inventory_item_id": str(potion.inventory_item_id)}
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post(
            f"/api/v1/characters/{character.id}/items/use",
            json=body,
            headers=headers,
        )
        assert response.status_code == 200
        payload = response.json()["data"]
        assert payload["hp_restored"] == 25
        assert payload["mp_restored"] == 0
        assert payload["current_hp"] == 35
        assert payload["quantity_remaining"] == potion.quantity - 1

        replay = await client.post(
            f"/api/v1/characters/{character.id}/items/use",
            json=body,
            headers=headers,
        )
        assert replay.status_code == 200
        assert replay.json()["data"] == payload

    async with session_factory() as session:
        service = CharacterService(GameUnitOfWork(session))
        inventory_after = await service.inventory(player_id, character.id)
        sheet = await service.get_character(player_id, character.id)
    remaining = next(
        value for value in inventory_after.items if value.name == "Field Potion"
    )
    assert remaining.quantity == potion.quantity - 1
    assert sheet.current_hp == 35


@pytest.mark.asyncio
async def test_item_use_is_rejected_during_active_combat_and_for_quest_items(
    clean_gameplay_database: None,
) -> None:
    player_id = uuid4()
    character = await _create_character(player_id, "Blocked User")
    await _travel_to(
        player_id, character.id, "Valeris Outskirts", "travel-outskirts-block"
    )

    async with session_factory() as session:
        combat = CombatService(CombatUnitOfWork(session))
        slime = next(
            value
            for value in await combat.available_encounters(player_id, character.id)
            if value.name == "Slime on the Road"
        )
        await combat.start(
            player_id,
            StartCombatRequest(
                character_id=character.id,
                encounter_definition_id=slime.id,
                seed=11,
            ),
            "start-blocked",
        )

    async with session_factory() as session:
        service = CharacterService(GameUnitOfWork(session))
        inventory = await service.inventory(player_id, character.id)
        potion = next(
            value for value in inventory.items if value.name == "Field Potion"
        )
        with pytest.raises(GameplayRuleViolation):
            await service.use_item(
                player_id, character.id, potion.inventory_item_id, "use-in-combat"
            )

    async with session_factory() as session:
        service = CharacterService(GameUnitOfWork(session))
        inventory = await service.inventory(player_id, character.id)
        seal = next(
            value for value in inventory.items if value.name == "Traveler Seal"
        )
        with pytest.raises(GameplayRuleViolation):
            await service.use_item(
                player_id, character.id, seal.inventory_item_id, "use-quest-item"
            )


@pytest.mark.asyncio
async def test_defeating_the_ancient_sentry_completes_the_sylvan_guardian(
    clean_gameplay_database: None,
) -> None:
    player_id = uuid4()
    character = await _create_character(player_id, "Guardian Slayer")
    async with session_factory() as session:
        await CharacterService(GameUnitOfWork(session)).award_experience(
            player_id, character.id, 12000, "level-for-guardian"
        )

    await _travel_to(
        player_id, character.id, "Greenwood Verge", "travel-greenwood-finale"
    )

    async with session_factory() as session:
        world = WorldService(WorldUnitOfWork(session))
        finale = next(
            value
            for value in await world.quests(player_id, character.id)
            if value.title == "The Sylvan Guardian"
        )
        assert finale.minimum_level == 3
        accepted = await world.accept_quest(
            player_id, character.id, finale.id, "accept-guardian"
        )
    assert accepted.status == "ACTIVE"
    assert accepted.steps[0].objective_type == "MONSTER_KILL"

    await _travel_to(player_id, character.id, "Sylvan Branch", "travel-sylvan")

    async with session_factory() as session:
        combat = CombatService(CombatUnitOfWork(session))
        guardian = next(
            value
            for value in await combat.available_encounters(player_id, character.id)
            if value.name == "Guardian of the Path"
        )
        state = await combat.start(
            player_id,
            StartCombatRequest(
                character_id=character.id,
                encounter_definition_id=guardian.id,
                seed=29,
            ),
            "start-guardian",
        )
    action = 0
    while state.status == "ACTIVE":
        async with session_factory() as session:
            state = await CombatService(CombatUnitOfWork(session)).act(
                player_id,
                CombatActionRequest(
                    combat_id=state.combat_id,
                    action_type="ATTACK",
                ),
                f"guardian-attack-{action}",
            )
        action += 1
        assert action < 60
    assert state.status == "VICTORY"

    async with session_factory() as session:
        world = WorldService(WorldUnitOfWork(session))
        progressed = next(
            value
            for value in await world.quests(player_id, character.id)
            if value.id == finale.id
        )
        assert progressed.objectives_complete
        completed = await world.submit_quest(
            player_id, character.id, finale.id, "submit-guardian"
        )
    assert completed.status == "COMPLETED"
    assert completed.rewards == {"experience": 500, "gold": 400, "reputation": 0}
