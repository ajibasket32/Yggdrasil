"""Helper utilities for character sheet building in gameplay services."""

from uuid import UUID

from app.engines.character import CharacterEngine, ProgressionEngine
from app.models.gameplay import Character
from app.repositories.gameplay import GameUnitOfWork
from app.schemas.gameplay import (
    CharacterSheet,
    CharacterSummary,
    JobProgressView,
    JobView,
    RaceView,
    SkillView,
    StatBlock,
)


async def build_character_summary(uow: GameUnitOfWork, character: Character) -> CharacterSummary:
    """Build a character summary view."""
    from app.services.gameplay import DefinitionNotFoundError
    from .idempotency import location_view
    
    race = await uow.definitions.get_race(character.race_id)
    job = await uow.definitions.get_job(character.active_job_id)
    location = await uow.definitions.get_location(character.current_location_id)
    if race is None or job is None or location is None:
        raise DefinitionNotFoundError("Character definition reference is missing")
    return CharacterSummary(
        id=character.id,
        name=character.name,
        race=RaceView.model_validate(race),
        level=character.level,
        current_job=JobView.model_validate(job),
        current_location=location_view(location, True, True),
        created_at=character.created_at,
    )


async def build_character_sheet(uow: GameUnitOfWork, character: Character) -> CharacterSheet:
    """Build a full character sheet with all details."""
    from app.schemas.gameplay import DerivedStatBlock
    from .idempotency import stats_from_character
    
    summary = await build_character_summary(uow, character)
    jobs = await uow.characters.list_jobs(character.id)
    skills = await uow.characters.list_skills(character.id)
    equipment = await uow.equipment.list_for_character(character.id)
    bonuses: dict[str, int] = {}
    for _, _, _, item in equipment:
        for name, value in item.base_stats.items():
            bonuses[name] = bonuses.get(name, 0) + int(value)
    derived = CharacterEngine.derive(stats_from_character(character), bonuses)
    return CharacterSheet(
        **summary.model_dump(),
        gender=character.gender,
        alignment=character.alignment,
        experience=character.experience,
        experience_to_next=ProgressionEngine.experience_to_next(character.level),
        skill_points=character.skill_points,
        stats=StatBlock(**stats_from_character(character).as_dict()),
        derived_stats=DerivedStatBlock(**derived.__dict__),
        current_hp=character.current_hp,
        current_mp=character.current_mp,
        current_stamina=character.current_stamina,
        gold=character.gold,
        fame=character.fame,
        karma=character.karma,
        jobs=[
            JobProgressView(
                job=JobView.model_validate(job),
                job_level=character_job.job_level,
                experience=character_job.experience,
                experience_to_next=ProgressionEngine.job_experience_to_next(
                    character_job.job_level
                ),
                active=job.id == character.active_job_id,
            )
            for character_job, job in jobs
        ],
        skills=[
            SkillView.model_validate(skill).model_copy(
                update={"skill_level": character_skill.skill_level}
            )
            for character_skill, skill in skills
        ],
    )
