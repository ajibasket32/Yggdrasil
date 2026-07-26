import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import ErrorBoundary from "./components/ErrorBoundary";
import CombatPanel from "./components/CombatPanel";
import NarrativeBox from "./components/NarrativeBox";
import WorldPanel from "./components/WorldPanel";
import ShopOverlay from "./components/ShopOverlay";
import GameCanvas from "./components/GameCanvas";
import type { PresentationLocation } from "./scenes/WorldScene";
import titleBgmUrl from "./assets/audio/title.wav";
import cityBgmUrl from "./assets/audio/city.wav";
import interiorBgmUrl from "./assets/audio/interior.wav";
import outskirtsBgmUrl from "./assets/audio/outskirts.wav";
import forestBgmUrl from "./assets/audio/forest.wav";
import battleBgmUrl from "./assets/audio/battle.wav";
import { gameApi, getPlayerId } from "./services/gameApi";
import type {
  CharacterDefinitions,
  CharacterSummary,
  CharacterSheet,
  CombatActionType,
  CombatState,
  CreateCharacterInput,
  Equipment,
  EncounterDefinition,
  Dungeon,
  Faction,
  Inventory,
  JournalEntry,
  Location,
  Narrative,
  Npc,
  Quest,
  DialogueTopic,
  Shop,
  ShopItem,
  InnRestResult,
  SaveSummary,
} from "./types/gameplay";

const statLabels = {
  strength: "Strength",
  dexterity: "Dexterity",
  agility: "Agility",
  vitality: "Vitality",
  intelligence: "Intelligence",
  wisdom: "Wisdom",
  charisma: "Charisma",
} as const;

const formValue = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

const combatStorageKey = (characterId: string) =>
  `yggdrasil-active-combat:${characterId}`;

const combatSeed = (): number => {
  if (typeof crypto.getRandomValues === "function") {
    const values = crypto.getRandomValues(new Uint32Array(1));
    return (values[0] ?? 0) & 0x7fffffff;
  }
  return Date.now() & 0x7fffffff;
};

const audioUrls = {
  title: titleBgmUrl,
  city: cityBgmUrl,
  interior: interiorBgmUrl,
  outskirts: outskirtsBgmUrl,
  forest: forestBgmUrl,
  battle: battleBgmUrl,
} as const;

type BgmKey = keyof typeof audioUrls;

const bgmKeyForLocation = (
  locationName: string | undefined,
  presentationLocation: PresentationLocation,
): BgmKey => {
  if (presentationLocation !== null) return "interior";
  const normalized = (locationName ?? "").toLowerCase();
  if (normalized.includes("sylvan") || normalized.includes("greenwood")) {
    return "forest";
  }
  if (normalized.includes("outskirts")) return "outskirts";
  return "city";
};

const FINAL_QUEST_TITLE = "The Sylvan Guardian";
const INTRO_TEXT =
  "Valeris City stirs at dawn. Rumors speak of a Guardian awakened deep in " +
  "the Sylvan Branch. Speak with Blacksmith Hagar to find honest work, " +
  "follow the road through the Outskirts to Greenwood Verge, and grow " +
  "strong enough to face what waits beneath the boughs.";

const presentationForNpc = (npc: Npc): PresentationLocation => {
  const name = npc.name.toLowerCase();
  const occupation = npc.occupation.toLowerCase();
  if (name.includes("hagar") || occupation.includes("blacksmith")) {
    return "BLACKSMITH";
  }
  if (name.includes("elena") || npc.role === "INNKEEPER") return "INN";
  return null;
};

const App = () => {
  const playerId = useMemo(getPlayerId, []);
  const [definitions, setDefinitions] = useState<CharacterDefinitions | null>(
    null,
  );
  const [existingCharacters, setExistingCharacters] = useState<
    CharacterSummary[]
  >([]);
  const [saves, setSaves] = useState<SaveSummary[]>([]);
  const [character, setCharacter] = useState<CharacterSheet | null>(null);
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [encounters, setEncounters] = useState<EncounterDefinition[]>([]);
  const [combat, setCombat] = useState<CombatState | null>(null);
  const [quests, setQuests] = useState<Quest[]>([]);
  const [npcs, setNpcs] = useState<Npc[]>([]);
  const [factions, setFactions] = useState<Faction[]>([]);
  const [dungeons, setDungeons] = useState<Dungeon[]>([]);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [interactionText, setInteractionText] = useState<string | null>(null);
  const [narrative, setNarrative] = useState<Narrative | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentShop, setCurrentShop] = useState<Shop | null>(null);
  const [lastPurchase, setLastPurchase] = useState<string | null>(null);
  const [activeNpc, setActiveNpc] = useState<Npc | null>(null);
  const [presentationLocation, setPresentationLocation] =
    useState<PresentationLocation>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [muted, setMuted] = useState(
    () => window.localStorage.getItem("yggdrasil-muted") === "true",
  );
  const [volume, setVolume] = useState(() => {
    const stored = Number(window.localStorage.getItem("yggdrasil-volume"));
    return Number.isFinite(stored) ? stored : 0.35;
  });
  const audioRef = useRef<HTMLAudioElement | null>(null);

  type MenuView =
    | "NONE"
    | "CHARACTER"
    | "WORLD_PANEL"
    | "ENCOUNTERS"
    | "TRAVEL"
    | "ENDING";
  const [menuView, setMenuView] = useState<MenuView>("NONE");

  const returnToExploration = useCallback(() => {
    setMenuView("NONE");
    setActiveNpc(null);
    setPresentationLocation(null);
  }, []);

  const inspectCharacter = useCallback(
    async (characterId: string) => {
      const [
        sheet,
        nextInventory,
        nextEquipment,
        nextLocations,
        nextEncounters,
        nextQuests,
        nextNpcs,
        nextFactions,
        nextDungeons,
        nextJournal,
      ] = await Promise.all([
        gameApi.character(playerId, characterId),
        gameApi.inventory(playerId, characterId),
        gameApi.equipment(playerId, characterId),
        gameApi.locations(playerId, characterId),
        gameApi.encounters(playerId, characterId),
        gameApi.quests(playerId, characterId),
        gameApi.npcs(playerId, characterId),
        gameApi.factions(playerId, characterId),
        gameApi.dungeons(playerId, characterId),
        gameApi.journal(playerId, characterId),
      ]);
      setCharacter(sheet);
      setInventory(nextInventory);
      setEquipment(nextEquipment);
      setLocations(nextLocations);
      setEncounters(nextEncounters);
      setQuests(nextQuests);
      setNpcs(nextNpcs);
      setFactions(nextFactions);
      setDungeons(nextDungeons);
      setJournal(nextJournal);
      const activeCombatId = window.localStorage.getItem(
        combatStorageKey(characterId),
      );
      if (activeCombatId !== null) {
        try {
          setCombat(await gameApi.combat(playerId, activeCombatId));
        } catch {
          window.localStorage.removeItem(combatStorageKey(characterId));
        }
      }
    },
    [playerId],
  );

  const refreshTitleData = useCallback(async () => {
    const [nextDefinitions, characters, nextSaves] = await Promise.all([
      gameApi.definitions(),
      gameApi.characters(playerId),
      Promise.resolve(gameApi.saves(playerId)).catch(
        () => [] as SaveSummary[],
      ),
    ]);
    setDefinitions(nextDefinitions);
    setExistingCharacters(characters);
    setSaves(nextSaves ?? []);
  }, [playerId]);

  useEffect(() => {
    const load = async () => {
      try {
        await refreshTitleData();
      } catch (caught) {
        setError(
          caught instanceof Error ? caught.message : "Unable to load game data",
        );
      } finally {
        setBusy(false);
      }
    };
    void load();
  }, [refreshTitleData]);

  useEffect(() => {
    if (audioReady) return;
    const enableAudio = () => setAudioReady(true);
    window.addEventListener("pointerdown", enableAudio, { once: true });
    window.addEventListener("keydown", enableAudio, { once: true });
    return () => {
      window.removeEventListener("pointerdown", enableAudio);
      window.removeEventListener("keydown", enableAudio);
    };
  }, [audioReady]);

  const bgmKey: BgmKey =
    combat !== null
      ? "battle"
      : character === null
        ? "title"
        : bgmKeyForLocation(
            character.current_location.name,
            presentationLocation,
          );

  useEffect(() => {
    window.localStorage.setItem("yggdrasil-muted", String(muted));
    window.localStorage.setItem("yggdrasil-volume", String(volume));
  }, [muted, volume]);

  useEffect(() => {
    if (!audioReady || muted) {
      audioRef.current?.pause();
      return;
    }

    const nextUrl = audioUrls[bgmKey];
    if (audioRef.current?.src !== new URL(nextUrl, window.location.href).href) {
      audioRef.current?.pause();
      audioRef.current = new Audio(nextUrl);
      audioRef.current.loop = true;
    }
    audioRef.current.volume = volume;
    void audioRef.current.play().catch(() => undefined);
  }, [audioReady, bgmKey, muted, volume]);

  useEffect(() => {
    if (!window.location.search.includes("audit=1")) return;
    window.__YGGDRASIL_AUDIT__ = {
      ...(window.__YGGDRASIL_AUDIT__ ?? {}),
      audio: {
        bgmKey,
        muted,
        volume,
        ready: audioReady,
        paused: audioRef.current?.paused ?? null,
      },
    };
  }, [audioReady, bgmKey, muted, volume]);

  const createCharacter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input: CreateCharacterInput = {
      name: formValue(data, "name"),
      race_id: formValue(data, "race"),
      gender: formValue(data, "gender"),
      alignment: formValue(
        data,
        "alignment",
      ) as CreateCharacterInput["alignment"],
      starting_job_id: formValue(data, "job"),
    };
    setBusy(true);
    setError(null);
    try {
      const created = await gameApi.createCharacter(
        playerId,
        input,
        crypto.randomUUID(),
      );
      await inspectCharacter(created.id);
      returnToExploration();
      setInteractionText(INTRO_TEXT);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Character creation failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const travel = async (destination: Location, characterId: string) => {
    setBusy(true);
    setError(null);
    try {
      await gameApi.travel(
        playerId,
        characterId,
        destination.id,
        crypto.randomUUID(),
      );
      setActiveNpc(null);
      setPresentationLocation(null);
      await inspectCharacter(characterId);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Travel failed");
    } finally {
      setBusy(false);
    }
  };

  const startCombat = async (encounter: EncounterDefinition) => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      const started = await gameApi.startCombat(
        playerId,
        character.id,
        encounter.id,
        combatSeed(),
        crypto.randomUUID(),
      );
      window.localStorage.setItem(
        combatStorageKey(character.id),
        started.combat_id,
      );
      setCombat(started);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Combat failed");
    } finally {
      setBusy(false);
    }
  };

  const combatAction = async (
    action: CombatActionType,
    skillId?: string,
    inventoryItemId?: string,
  ) => {
    if (combat === null) return;
    setBusy(true);
    setError(null);
    try {
      setCombat(
        await gameApi.combatAction(
          playerId,
          combat.combat_id,
          action,
          crypto.randomUUID(),
          skillId,
          inventoryItemId,
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Combat action failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const fleeCombat = async () => {
    if (combat === null) return;
    setBusy(true);
    setError(null);
    try {
      setCombat(
        await gameApi.fleeCombat(
          playerId,
          combat.combat_id,
          crypto.randomUUID(),
        ),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Escape failed");
    } finally {
      setBusy(false);
    }
  };

  const leaveCombat = async () => {
    if (character === null) return;
    window.localStorage.removeItem(combatStorageKey(character.id));
    setCombat(null);
    setActiveNpc(null);
    setPresentationLocation(null);
    setBusy(true);
    try {
      await inspectCharacter(character.id);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to refresh character",
      );
    } finally {
      setBusy(false);
    }
  };

  const questAction = async (
    quest: Quest,
    action: "accept" | "submit" | "fail" | "archive",
  ) => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      await gameApi.questMutation(
        playerId,
        character.id,
        quest.id,
        action,
        crypto.randomUUID(),
      );
      await inspectCharacter(character.id);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Quest action failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const npcAction = async (npc: Npc, action: "GREET" | "OFFER_HELP") => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await gameApi.interact(
        playerId,
        character.id,
        npc.id,
        action,
        crypto.randomUUID(),
      );
      setInteractionText(result.result_text);
      await inspectCharacter(character.id);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "NPC interaction failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const joinFaction = async (faction: Faction) => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      await gameApi.joinFaction(
        playerId,
        character.id,
        faction.id,
        crypto.randomUUID(),
      );
      await inspectCharacter(character.id);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Faction join failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const dialogue = async (npc: Npc, topic: DialogueTopic) => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      setNarrative(
        await gameApi.dialogue(
          playerId,
          character.id,
          npc.id,
          topic,
          crypto.randomUUID(),
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Dialogue unavailable",
      );
    } finally {
      setBusy(false);
    }
  };

  const questFraming = async (quest: Quest) => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      setNarrative(
        await gameApi.questFraming(
          playerId,
          character.id,
          quest.id,
          crypto.randomUUID(),
        ),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Story unavailable");
    } finally {
      setBusy(false);
    }
  };

  const describeLocation = async () => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      setNarrative(
        await gameApi.locationDescription(
          playerId,
          character.id,
          character.current_location.id,
          crypto.randomUUID(),
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Description unavailable",
      );
    } finally {
      setBusy(false);
    }
  };

  const dungeonAction = async (dungeon: Dungeon, action: "enter" | "clear") => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      await gameApi.dungeonMutation(
        playerId,
        character.id,
        dungeon.id,
        action,
        crypto.randomUUID(),
      );
      await inspectCharacter(character.id);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Dungeon action failed",
      );
    } finally {
      setBusy(false);
    }
  };

  const openShop = useCallback(
    async (shopId: string) => {
      setBusy(true);
      setError(null);
      try {
        const shopData: Shop = await gameApi.shop(playerId, shopId);
        setCurrentShop(shopData);
      } catch (caught) {
        setError(
          caught instanceof Error ? caught.message : "Unable to open shop",
        );
      } finally {
        setBusy(false);
      }
    },
    [playerId],
  );

  const purchaseItem = useCallback(
    async (item: ShopItem) => {
      if (character === null || currentShop === null) return;
      setBusy(true);
      setError(null);
      setLastPurchase(null);
      try {
        await gameApi.purchase(
          playerId,
          character.id,
          currentShop.id,
          item.item_id,
          crypto.randomUUID(),
        );
        setLastPurchase(item.name);
        await inspectCharacter(character.id);
        setTimeout(() => setLastPurchase(null), 3000);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Purchase failed");
      } finally {
        setBusy(false);
      }
    },
    [character, currentShop, inspectCharacter, playerId],
  );

  const innRest = useCallback(
    async (npcId: string) => {
      if (character === null) return;
      setBusy(true);
      setError(null);
      try {
        const restResult: InnRestResult = await gameApi.rest(
          playerId,
          character.id,
          npcId,
          crypto.randomUUID(),
        );
        setInteractionText(
          `Rested at the Inn. Restored ${restResult.hp_restored} HP and ${restResult.mp_restored} MP.`,
        );
        await inspectCharacter(character.id);
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Inn rest failed");
      } finally {
        setBusy(false);
      }
    },
    [character, inspectCharacter, playerId],
  );

  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  const saveGame = async () => {
    if (character === null) return;
    setActiveNpc(null);
    setPresentationLocation(null);
    setBusy(true);
    setError(null);
    setSaveSuccess(false);
    try {
      await gameApi.createSave(playerId, character.id, crypto.randomUUID());
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const consumeItem = async (inventoryItemId: string) => {
    if (character === null) return;
    setBusy(true);
    setError(null);
    try {
      const result = await gameApi.useItem(
        playerId,
        character.id,
        inventoryItemId,
        crypto.randomUUID(),
      );
      setInteractionText(
        `Recovered ${result.hp_restored} HP and ${result.mp_restored} MP.`,
      );
      await inspectCharacter(character.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Item use failed");
    } finally {
      setBusy(false);
    }
  };

  const loadSave = async (save: SaveSummary) => {
    setBusy(true);
    setError(null);
    try {
      await gameApi.loadSave(playerId, save.save_id, crypto.randomUUID());
      await inspectCharacter(save.character_id);
      returnToExploration();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Load failed");
    } finally {
      setBusy(false);
    }
  };

  const deleteCharacter = async () => {
    if (character === null) return;
    setBusy(true);
    try {
      await gameApi.deleteCharacter(playerId, character.id, crypto.randomUUID());
      window.localStorage.removeItem(combatStorageKey(character.id));
      setCharacter(null);
      setCombat(null);
      setMenuView("NONE");
      await refreshTitleData().catch(() => undefined);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Deletion failed");
    } finally {
      setBusy(false);
    }
  };

  const triggerEnding = () => {
    if (
      confirm(
        "Are you sure you want to conclude your journey? This will end the MVP.",
      )
    ) {
      setMenuView("ENDING");
    }
  };

  if (busy && definitions === null) {
    return <main className="centered">Loading the character archive...</main>;
  }

  return (
    <main className={character !== null ? "jrpg-layout" : ""}>
      <ErrorBoundary>
        {character === null && definitions !== null && menuView === "NONE" && (
          <div className="title-screen">
            <div className="title-logo">Yggdrasil Chronicles</div>
            <p
              className="eyebrow"
              style={{ color: "#fff", marginBottom: "2rem" }}
            >
              v1.5 Publish Cut
            </p>
            <div className="title-menu">
              {existingCharacters.length > 0 ? (
                <button
                  className="kenney-button"
                  onClick={() =>
                    existingCharacters[0] &&
                    void inspectCharacter(existingCharacters[0]?.id)
                  }
                >
                  Continue: {existingCharacters[0]?.name}
                </button>
              ) : (
                <div className="muted" style={{ marginBottom: "1rem" }}>
                  No existing chronicles found.
                </div>
              )}
              <button
                className="kenney-button"
                onClick={() => setMenuView("CHARACTER")}
              >
                New Game
              </button>
              {saves.length > 0 && (
                <div className="title-saves">
                  <p className="eyebrow" style={{ color: "#fff" }}>
                    Load Chronicle
                  </p>
                  {saves.slice(0, 5).map((save) => {
                    const owner = existingCharacters.find(
                      (summary) => summary.id === save.character_id,
                    );
                    return (
                      <button
                        key={save.save_id}
                        className="kenney-button secondary"
                        disabled={busy}
                        onClick={() => void loadSave(save)}
                      >
                        {save.save_name}
                        {owner ? ` — ${owner.name}` : ""} ·{" "}
                        {new Date(save.created_at).toLocaleString()}
                      </button>
                    );
                  })}
                </div>
              )}
              <div
                className="muted"
                style={{ marginTop: "2rem", fontSize: "0.8rem" }}
              >
                Controls: WASD/Arrows to move, E to interact
              </div>
            </div>
          </div>
        )}

        {error !== null && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {character !== null && (
          <GameCanvas
            mode={combat !== null ? "COMBAT" : "EXPLORATION"}
            combatState={combat}
            locationName={character.current_location.name}
            presentationLocation={presentationLocation}
            npcs={npcs}
            reachableLocations={locations.filter((l) => l.reachable)}
            encounters={encounters}
            onTravel={(loc) => void travel(loc, character.id)}
            onInteract={(npc) => {
              setActiveNpc(npc);
              setPresentationLocation(presentationForNpc(npc));
              setMenuView("WORLD_PANEL");
              void dialogue(npc, "GREETING");
            }}
            onEncounter={(enc) => void startCombat(enc)}
          />
        )}

        {combat !== null && character !== null && (
          <div className="jrpg-ui-layer">
            <div className="bottom-panel">
              <CombatPanel
                combat={combat}
                skills={character.skills}
                inventory={inventory}
                busy={busy}
                onAction={(action, skillId, inventoryItemId) => {
                  void combatAction(action, skillId, inventoryItemId);
                }}
                onFlee={() => void fleeCombat()}
                onReturn={() => void leaveCombat()}
              />
            </div>
          </div>
        )}

        {character === null &&
        definitions !== null &&
        menuView === "CHARACTER" ? (
          <section className="creation-layout jrpg-panel">
            <div className="intro-panel" style={{ background: "transparent" }}>
              <p className="eyebrow">New Game</p>
              <h2>Create your character</h2>
              <div className="portrait-preview">
                <span className="portrait-sprite" role="img" aria-label="Portrait" />
              </div>
              <p>
                Race, job, statistics, starting skills, inventory, and location
                are resolved by the game engine and persisted together.
              </p>
            </div>
            <form
              className="creation-form kenney-panel"
              onSubmit={(event) => {
                void createCharacter(event);
              }}
            >
              <label>
                Character name
                <input
                  name="name"
                  minLength={2}
                  maxLength={32}
                  pattern="[A-Za-z][A-Za-z '\-]*"
                  required
                  placeholder="Aster Vale"
                />
              </label>
              <label>
                Race
                <select name="race" required>
                  {definitions.races.map((race) => (
                    <option key={race.id} value={race.id}>
                      {race.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Starting job
                <select name="job" required>
                  {definitions.starting_jobs.map((job) => (
                    <option key={job.id} value={job.id}>
                      {job.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Gender
                <input name="gender" defaultValue="Unspecified" required />
              </label>
              <label>
                Alignment
                <select name="alignment" defaultValue="NEUTRAL">
                  <option value="GOOD">Good</option>
                  <option value="NEUTRAL">Neutral</option>
                  <option value="EVIL">Evil</option>
                </select>
              </label>
              <div style={{ display: "flex", gap: "1rem" }}>
                <button
                  type="button"
                  className="kenney-button secondary"
                  onClick={() => setMenuView("NONE")}
                >
                  Back
                </button>
                <button className="kenney-button" type="submit" disabled={busy}>
                  Create character
                </button>
              </div>
            </form>
          </section>
        ) : character !== null && combat === null ? (
          <>
            <div className="jrpg-ui-layer">
              <div className="hud-overlay jrpg-panel">
                <div className="character-status-compact">
                  <div className="portrait-mini">
                    <span className="portrait-sprite" role="img" aria-label="Portrait" />
                  </div>
                  <div style={{ flexGrow: 1 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: "0.5rem",
                      }}
                    >
                      <strong style={{ fontSize: "1.2rem", color: "#fef08a" }}>
                        {character.name}
                      </strong>
                      <span className="muted">
                        Lv {character.level} {character.current_job.name}
                      </span>
                    </div>

                    <div className="resource-bar-container">
                      <span className="resource-bar-label">HP</span>
                      <div className="resource-bar">
                        <div
                          className="resource-fill hp"
                          style={{
                            width: `${(character.current_hp / character.derived_stats.max_hp) * 100}%`,
                          }}
                        ></div>
                        <span className="resource-text">
                          {character.current_hp}/
                          {character.derived_stats.max_hp}
                        </span>
                      </div>
                    </div>

                    <div className="resource-bar-container">
                      <span className="resource-bar-label">MP</span>
                      <div className="resource-bar">
                        <div
                          className="resource-fill mp"
                          style={{
                            width: `${(character.current_mp / character.derived_stats.max_mp) * 100}%`,
                          }}
                        ></div>
                        <span className="resource-text">
                          {character.current_mp}/
                          {character.derived_stats.max_mp}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    marginTop: "1rem",
                    borderTop: "1px solid #4a6fa5",
                    paddingTop: "0.5rem",
                    fontSize: "0.9rem",
                    color: "#89b4fa",
                  }}
                >
                  📍 {character.current_location.name}
                </div>
                <div className="audio-controls" aria-label="Audio controls">
                  <button
                    type="button"
                    onClick={() => setMuted((value) => !value)}
                  >
                    {muted ? "Unmute" : "Mute"}
                  </button>
                  <input
                    aria-label="Music volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={volume}
                    onChange={(event) => setVolume(Number(event.target.value))}
                  />
                  <span>{bgmKey}</span>
                </div>
              </div>

              {menuView === "NONE" &&
                (interactionText !== null || narrative !== null) && (
                  <div className="narrative-container">
                    <div className="jrpg-panel" style={{ flexGrow: 1 }}>
                      {interactionText && (
                        <div className="narrative-text typing-effect">
                          {interactionText}
                        </div>
                      )}
                      {narrative && (
                        <NarrativeBox
                          narrative={narrative}
                          onClose={() => setNarrative(null)}
                        />
                      )}
                      {interactionText && !narrative && (
                        <div style={{ textAlign: "right", marginTop: "1rem" }}>
                          <button onClick={() => setInteractionText(null)}>
                            Close ▼
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

              <div
                className="action-bar jrpg-panel"
                style={{ padding: "1rem" }}
              >
                <button
                  onClick={() => {
                    setActiveNpc(null);
                    setPresentationLocation(null);
                    setMenuView("TRAVEL");
                  }}
                >
                  Travel
                </button>
                <button
                  onClick={() => {
                    setActiveNpc(null);
                    setPresentationLocation(null);
                    setMenuView("ENCOUNTERS");
                  }}
                >
                  Encounters
                </button>
                <button
                  onClick={() => {
                    setActiveNpc(null);
                    setPresentationLocation(null);
                    setMenuView("WORLD_PANEL");
                  }}
                >
                  Quests
                </button>
                <button
                  onClick={() => {
                    setActiveNpc(null);
                    setPresentationLocation(null);
                    setMenuView("CHARACTER");
                  }}
                >
                  Status
                </button>
                <button onClick={() => void saveGame()}>
                  {saveSuccess ? "✓ Saved" : "Save Chronicle"}
                </button>
                <button onClick={triggerEnding} style={{ color: "#f87171" }}>
                  Conclude
                </button>
              </div>

              {menuView !== "NONE" && (
                <div
                  className="menu-modal-backdrop"
                  onClick={() => menuView !== "ENDING" && returnToExploration()}
                >
                  <div
                    className="menu-modal-content"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {menuView !== "ENDING" && (
                      <button
                        className="menu-close-btn"
                        onClick={returnToExploration}
                      >
                        ×
                      </button>
                    )}

                    {menuView === "CHARACTER" && (
                      <div className="archive">
                        <section className="panel">
                          <h3>Attributes</h3>
                          <div className="stat-grid">
                            {Object.entries(statLabels).map(([key, label]) => (
                              <div key={key}>
                                <span>{label}</span>
                                <strong>
                                  {
                                    character.stats[
                                      key as keyof typeof character.stats
                                    ]
                                  }
                                </strong>
                              </div>
                            ))}
                          </div>
                        </section>
                        <section className="panel split-panel">
                          <div>
                            <h3>Job progress</h3>
                            {character.jobs.map((job) => (
                              <p key={job.job.id}>
                                <strong>{job.job.name}</strong> · Job level{" "}
                                {job.job_level}
                                {job.active ? " · Active" : ""}
                              </p>
                            ))}
                          </div>
                          <div>
                            <h3>Skills</h3>
                            {character.skills.map((skill) => (
                              <p key={skill.id}>
                                <strong>{skill.name}</strong> · Rank{" "}
                                {skill.skill_level}
                              </p>
                            ))}
                          </div>
                        </section>
                        <section className="panel split-panel">
                          <div>
                            <h3>Inventory</h3>
                            <p className="muted">
                              {inventory?.used_slots ?? 0}/
                              {inventory?.slot_count ?? 0} slots ·{" "}
                              {inventory?.total_weight ?? 0}/
                              {inventory?.max_weight ?? 0} weight
                            </p>
                            <ul>
                              {inventory?.items.map((item) => (
                                <li key={item.inventory_item_id}>
                                  <strong>{item.name}</strong> × {item.quantity}
                                  {item.is_quest_item ? " · Protected" : ""}
                                  {item.item_type === "CONSUMABLE" &&
                                    !item.is_quest_item && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        style={{ marginLeft: "0.5rem" }}
                                        onClick={() => {
                                          void consumeItem(item.inventory_item_id);
                                          setMenuView("NONE");
                                        }}
                                      >
                                        Use
                                      </button>
                                    )}
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h3>Equipment</h3>
                            <ul>
                              {equipment?.slots.map((slot) => (
                                <li key={slot.slot_id}>
                                  <span>{slot.name}</span> ·{" "}
                                  {slot.item?.name ?? "Empty"}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </section>
                      </div>
                    )}

                    {menuView === "WORLD_PANEL" && (
                      <WorldPanel
                        quests={quests}
                        npcs={activeNpc === null ? npcs : [activeNpc]}
                        factions={factions}
                        dungeons={dungeons}
                        journal={journal}
                        busy={busy}
                        interactionText={interactionText}
                        narrative={narrative}
                        onQuestAction={(quest, action) =>
                          void questAction(quest, action)
                        }
                        onNpcAction={(npc, action) => {
                          setActiveNpc(npc);
                          setPresentationLocation(presentationForNpc(npc));
                          void npcAction(npc, action);
                        }}
                        onDialogue={(npc, topic) => {
                          setActiveNpc(npc);
                          setPresentationLocation(presentationForNpc(npc));
                          void dialogue(npc, topic);
                          setMenuView("NONE");
                        }}
                        onQuestFraming={(quest) => {
                          void questFraming(quest);
                          setMenuView("NONE");
                        }}
                        onCloseNarrative={() => setNarrative(null)}
                        onJoinFaction={(faction) => void joinFaction(faction)}
                        onDungeonAction={(dungeon, action) =>
                          void dungeonAction(dungeon, action)
                        }
                        characterGold={character.gold}
                        onShopOpen={(shopId) => {
                          void openShop(shopId);
                          setMenuView("NONE");
                        }}
                        onInnRest={(npcId) => {
                          void innRest(npcId);
                          setMenuView("NONE");
                        }}
                      />
                    )}

                    {menuView === "ENCOUNTERS" && (
                      <section className="panel">
                        <h3>Encounters</h3>
                        {encounters.length === 0 ? (
                          <p className="muted">
                            No combat encounters at this location.
                          </p>
                        ) : (
                          <div className="encounter-grid">
                            {encounters.map((encounter) => (
                              <article key={encounter.id}>
                                <p className="eyebrow">
                                  {encounter.difficulty}
                                </p>
                                <h4>{encounter.name}</h4>
                                <p>
                                  Level {encounter.monster_level}{" "}
                                  {encounter.monster_name}
                                </p>
                                <p className="muted">
                                  {encounter.reward_experience} XP /{" "}
                                  {encounter.reward_gold} gold
                                </p>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    void startCombat(encounter);
                                    setMenuView("NONE");
                                  }}
                                >
                                  Begin combat
                                </button>
                              </article>
                            ))}
                          </div>
                        )}
                      </section>
                    )}

                    {menuView === "TRAVEL" && (
                      <section className="panel">
                        <div className="section-heading">
                          <h3>Known world</h3>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              void describeLocation();
                              setMenuView("NONE");
                            }}
                          >
                            Observe surroundings
                          </button>
                        </div>
                        <div className="location-grid">
                          {locations
                            .filter(
                              (location) =>
                                location.discovered || location.reachable,
                            )
                            .map((location) => (
                              <article key={location.id}>
                                <p className="eyebrow">
                                  Danger {location.danger_level}
                                </p>
                                <h4>{location.name}</h4>
                                <p>{location.description}</p>
                                {location.reachable &&
                                  location.id !==
                                    character.current_location.id && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        void travel(location, character.id);
                                        setMenuView("NONE");
                                      }}
                                    >
                                      Travel here
                                    </button>
                                  )}
                                {location.id ===
                                  character.current_location.id && (
                                  <span className="current">
                                    Current location
                                  </span>
                                )}
                              </article>
                            ))}
                        </div>
                      </section>
                    )}

                    {menuView === "ENDING" && (
                      <div style={{ textAlign: "center", padding: "2rem" }}>
                        <h2 style={{ fontSize: "3rem", marginBottom: "1rem" }}>
                          {quests.some(
                            (quest) =>
                              quest.title === FINAL_QUEST_TITLE &&
                              quest.status === "COMPLETED",
                          )
                            ? "The Guardian Falls"
                            : "The Road Rests"}
                        </h2>
                        <p style={{ fontSize: "1.1rem", marginBottom: "1.5rem" }}>
                          {quests.some(
                            (quest) =>
                              quest.title === FINAL_QUEST_TITLE &&
                              quest.status === "COMPLETED",
                          )
                            ? `The Sylvan Guardian is defeated, and the roads of ` +
                              `Valeria are safe again. Songs will remember ` +
                              `${character.name} the ${character.current_job.name}.`
                            : `${character.name} the ${character.current_job.name} ` +
                              `sets down their pack for now. The Guardian still ` +
                              `waits in the Sylvan Branch, should they return.`}
                        </p>
                        <div
                          className="stat-grid"
                          style={{
                            maxWidth: "420px",
                            margin: "0 auto 2rem",
                          }}
                        >
                          <div>
                            <span>Level</span>
                            <strong>{character.level}</strong>
                          </div>
                          <div>
                            <span>Gold</span>
                            <strong>{character.gold}</strong>
                          </div>
                          <div>
                            <span>Quests completed</span>
                            <strong>
                              {
                                quests.filter(
                                  (quest) => quest.status === "COMPLETED",
                                ).length
                              }
                            </strong>
                          </div>
                          <div>
                            <span>Chronicle entries</span>
                            <strong>{journal.length}</strong>
                          </div>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "center",
                            gap: "1rem",
                          }}
                        >
                          <button onClick={() => setMenuView("NONE")}>
                            Return to Game
                          </button>
                          <button
                            onClick={() => void deleteCharacter()}
                            style={{ borderColor: "#f87171", color: "#f87171" }}
                          >
                            Finalize & Delete Save
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            {currentShop && (
              <ShopOverlay
                shop={currentShop}
                characterGold={character.gold}
                busy={busy}
                onPurchase={(item) => void purchaseItem(item)}
                onClose={() => {
                  setCurrentShop(null);
                  setError(null);
                  setLastPurchase(null);
                }}
                lastPurchase={lastPurchase}
                error={error}
              />
            )}
          </>
        ) : null}
      </ErrorBoundary>
    </main>
  );
};

export default App;
