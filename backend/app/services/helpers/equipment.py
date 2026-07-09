"""Helper utilities for equipment operations in gameplay services."""

from uuid import UUID

from app.engines.equipment import EquipmentCandidate, EquipmentEngine, EquipmentRuleError
from app.models.gameplay import EquippedItem, Item
from app.repositories.gameplay import GameUnitOfWork
from app.schemas.gameplay import EquipmentItemView, EquipmentSlotView, EquipmentView


async def build_equipment_view(
    uow: GameUnitOfWork, character_id: UUID
) -> EquipmentView:
    """Build a complete equipment view for a character."""
    slots = await uow.definitions.list_equipment_slots()
    equipped = await uow.equipment.list_for_character(character_id)
    by_slot = {slot.id: (entry, item) for _, slot, entry, item in equipped}
    bonuses: dict[str, int] = {}
    for _, item in by_slot.values():
        for name, value in item.base_stats.items():
            bonuses[name] = bonuses.get(name, 0) + int(value)
    return EquipmentView(
        slots=[
            EquipmentSlotView(
                slot_id=slot.id,
                code=slot.code,
                name=slot.name,
                item=(
                    EquipmentItemView(
                        inventory_item_id=by_slot[slot.id][0].id,
                        item_id=by_slot[slot.id][1].id,
                        name=by_slot[slot.id][1].name,
                        base_stats=by_slot[slot.id][1].base_stats,
                    )
                    if slot.id in by_slot
                    else None
                ),
            )
            for slot in slots
        ],
        total_equipment_bonuses=bonuses,
    )


async def validate_and_equip_item(
    uow: GameUnitOfWork,
    character_id: UUID,
    inventory_item_id: UUID,
    slot_id: UUID,
    character_level: int,
) -> tuple:
    """Validate and prepare an equipment operation.
    
    Returns (entry, item, slot, current_item_slot, occupied_slot_item) if valid.
    Raises appropriate errors if validation fails.
    """
    from app.services.gameplay import GameplayNotFoundError, GameplayRuleViolation
    
    result = await uow.inventory.get_entry(character_id, inventory_item_id, for_update=True)
    slot = await uow.definitions.get_equipment_slot(slot_id)
    if result is None or slot is None:
        raise GameplayNotFoundError("Item or equipment slot was not found")
    entry, item = result
    
    try:
        EquipmentEngine.validate_equip(
            EquipmentCandidate(
                inventory_item_id=entry.id,
                quantity=entry.quantity,
                required_level=item.required_level,
                compatible_slots=tuple(item.compatible_slots),
            ),
            slot_code=slot.code,
            character_level=character_level,
        )
    except EquipmentRuleError as error:
        raise GameplayRuleViolation(str(error)) from error
    
    current_item_slot = await uow.equipment.get_by_inventory_item(entry.id, for_update=True)
    if current_item_slot is not None and current_item_slot.slot_id != slot.id:
        raise GameplayRuleViolation("Item is already equipped in another slot")
    
    occupied = await uow.equipment.get_slot(character_id, slot.id, for_update=True)
    
    return entry, item, slot, current_item_slot, occupied
