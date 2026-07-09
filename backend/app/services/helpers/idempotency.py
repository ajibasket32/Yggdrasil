"""Helper utilities for gameplay services."""

import hashlib
import json
from datetime import UTC, datetime, timedelta
from uuid import UUID

from pydantic import JsonValue

from app.engines.character import CharacterStats
from app.models.gameplay import Character, Item, Location
from app.models.idempotency_record import IdempotencyRecord
from app.repositories.gameplay import GameUnitOfWork
from app.schemas.gameplay import LocationView


def fingerprint(payload: dict[str, JsonValue]) -> str:
    """Generate a SHA256 fingerprint of a payload for idempotency checks."""
    serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def stats_from_character(character: Character) -> CharacterStats:
    """Extract base stats from a character model."""
    return CharacterStats(
        strength=character.strength,
        dexterity=character.dexterity,
        agility=character.agility,
        vitality=character.vitality,
        intelligence=character.intelligence,
        wisdom=character.wisdom,
        charisma=character.charisma,
    )


def apply_stats_to_character(character: Character, stats: CharacterStats) -> None:
    """Apply stats from a CharacterStats object to a character model."""
    for name, value in stats.as_dict().items():
        setattr(character, name, value)


def location_view(location: Location, discovered: bool, reachable: bool) -> LocationView:
    """Build a location view from a location model."""
    return LocationView(
        id=location.id,
        name=location.name,
        location_type=location.location_type,
        description=location.description,
        danger_level=location.danger_level,
        discovered=discovered,
        reachable=reachable,
    )


async def get_owned_character(
    uow: GameUnitOfWork, player_id: UUID, character_id: UUID, *, for_update: bool = False
) -> Character:
    """Get a character owned by a player, raising error if not found.
    
    Returns the character if found and owned by the player.
    Raises CharacterNotFoundError if not found.
    """
    from app.services.gameplay import CharacterNotFoundError
    
    character = await uow.characters.get_owned(player_id, character_id, for_update=for_update)
    if character is None:
        raise CharacterNotFoundError("Character was not found")
    return character


async def check_existing_idempotency(
    uow: GameUnitOfWork,
    player_id: UUID,
    idempotency_key: str,
    operation: str,
    fingerprint: str,
) -> IdempotencyRecord | None:
    """Check for existing idempotency record.
    
    Returns the existing record if found with matching fingerprint.
    Raises GameplayIdempotencyConflict if found with different fingerprint.
    Returns None if no existing record.
    """
    from app.services.gameplay import GameplayIdempotencyConflict
    
    existing = await uow.idempotency.get(player_id, idempotency_key, operation)
    if existing is None:
        return None
    if existing.request_fingerprint != fingerprint:
        raise GameplayIdempotencyConflict(
            "Idempotency key was already used with a different request"
        )
    return existing


async def guard_idempotent_operation(
    uow: GameUnitOfWork,
    player_id: UUID,
    idempotency_key: str,
    operation: str,
    fingerprint: str,
) -> IdempotencyRecord | None:
    """Lock and check for existing idempotent operation.
    
    Acquires the idempotency lock and checks for existing records.
    Returns existing record if found, None otherwise.
    """
    await uow.lock_key(f"idempotency:{player_id}:{operation}:{idempotency_key}")
    return await check_existing_idempotency(uow, player_id, idempotency_key, operation, fingerprint)


async def record_idempotent_result(
    uow: GameUnitOfWork,
    player_id: UUID,
    key: str,
    operation: str,
    fingerprint: str,
    character_id: UUID,
    extra: dict[str, JsonValue] | None = None,
) -> None:
    """Record the result of an idempotent operation."""
    await uow.idempotency.add(
        IdempotencyRecord(
            player_id=player_id,
            idempotency_key=key,
            request_fingerprint=fingerprint,
            operation=operation,
            response_status=200,
            response_body={
                "character_id": str(character_id),
                **(extra or {}),
            },
            expires_at=datetime.now(UTC) + timedelta(hours=24),
        )
    )
