"""Helper utilities for travel and navigation in gameplay services."""

from uuid import UUID

from app.engines.navigation import NavigationEngine, NavigationRuleError, TravelRoute
from app.models.gameplay import CharacterLocationDiscovery, Location
from app.repositories.gameplay import GameUnitOfWork
from app.schemas.gameplay import LocationView, TravelResult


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


async def build_location_views(
    uow: GameUnitOfWork, character
) -> list[LocationView]:
    """Build location views for all locations visible to a character."""
    locations = await uow.definitions.list_locations()
    discovered = await uow.navigation.discovered_ids(character.id)
    routes = await uow.definitions.list_routes_from(character.current_location_id)
    reachable = {route.destination_location_id for route in routes}
    return [
        location_view(
            location,
            location.id in discovered,
            location.id in reachable or location.id == character.current_location_id,
        )
        for location in locations
    ]


async def validate_and_execute_travel(
    uow: GameUnitOfWork,
    character,
    destination_id: UUID,
) -> tuple[Location, Location, bool]:
    """Validate and execute a travel operation.
    
    Returns (origin, destination, newly_discovered) if valid.
    Raises appropriate errors if validation fails.
    """
    from app.services.gameplay import DefinitionNotFoundError, GameplayRuleViolation
    
    origin = await uow.definitions.get_location(character.current_location_id)
    destination = await uow.definitions.get_location(destination_id)
    if origin is None or destination is None:
        raise DefinitionNotFoundError("Travel location was not found")
    
    routes = await uow.definitions.list_routes_from(origin.id)
    try:
        NavigationEngine.validate_travel(
            origin.id,
            destination.id,
            [
                TravelRoute(
                    route.origin_location_id,
                    route.destination_location_id,
                    route.requirements,
                )
                for route in routes
            ],
            character_level=character.level,
        )
    except NavigationRuleError as error:
        raise GameplayRuleViolation(str(error)) from error
    
    discovered = await uow.navigation.discovered_ids(character.id)
    newly_discovered = destination.id not in discovered
    if newly_discovered:
        await uow.navigation.add_discovery(
            CharacterLocationDiscovery(
                character_id=character.id,
                location_id=destination.id,
            )
        )
    
    character.current_location_id = destination.id
    
    return origin, destination, newly_discovered
