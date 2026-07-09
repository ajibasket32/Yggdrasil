"""Helper utilities for inventory operations in gameplay services."""

from uuid import UUID, uuid4

from app.engines.inventory import InventoryEngine, InventoryEntry, InventoryRuleError, ItemRule
from app.models.gameplay import Inventory, InventoryItem, Item
from app.repositories.gameplay import GameUnitOfWork
from app.schemas.gameplay import InventoryItemView, InventoryView


def entry_from_model(entry: InventoryItem) -> InventoryEntry:
    """Convert an InventoryItem model to an InventoryEntry engine object."""
    return InventoryEntry(
        entry_id=entry.id,
        item_id=entry.item_id,
        quantity=entry.quantity,
        slot_index=entry.slot_index,
        unique_instance_id=entry.unique_instance_id,
    )


def item_rule_from_model(item: Item) -> ItemRule:
    """Convert an Item model to an ItemRule engine object."""
    from app.models.gameplay import Item
    return ItemRule(
        item_id=item.id,
        weight=float(item.weight),
        is_stackable=item.is_stackable,
        max_stack=item.max_stack,
        is_quest_item=item.is_quest_item,
        is_droppable=item.is_droppable,
    )


async def get_inventory_or_error(
    uow: GameUnitOfWork, character_id: UUID, *, for_update: bool = False
) -> Inventory:
    """Get a character's inventory, raising error if not found."""
    from app.services.gameplay import GameplayNotFoundError
    
    inventory = await uow.inventory.get_for_character(character_id, for_update=for_update)
    if inventory is None:
        raise GameplayNotFoundError("Character inventory was not found")
    return inventory


async def build_inventory_view(
    uow: GameUnitOfWork, character_id: UUID
) -> InventoryView:
    """Build a complete inventory view for a character."""
    from app.services.gameplay import GameplayNotFoundError
    
    inventory = await get_inventory_or_error(uow, character_id)
    rows = await uow.inventory.list_entries(character_id)
    equipped = {
        row.inventory_item_id
        for row, _, _, _ in await uow.equipment.list_for_character(character_id)
    }
    rules = {item.id: item_rule_from_model(item) for _, item in rows}
    entries = [entry_from_model(entry) for entry, _ in rows]
    return InventoryView(
        inventory_id=inventory.id,
        slot_count=inventory.slot_count,
        used_slots=len(rows),
        total_weight=InventoryEngine.total_weight(entries, rules),
        max_weight=float(inventory.max_weight),
        items=[
            InventoryItemView(
                inventory_item_id=entry.id,
                item_id=item.id,
                name=item.name,
                item_type=item.item_type,
                rarity=item.rarity,
                weight=float(item.weight),
                value=item.base_value,
                quantity=entry.quantity,
                slot_index=entry.slot_index,
                is_quest_item=item.is_quest_item,
                is_droppable=item.is_droppable,
                is_equipped=entry.id in equipped,
            )
            for entry, item in rows
        ],
    )
