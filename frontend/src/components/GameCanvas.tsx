import { useEffect, useRef } from "react";
import { Game, AUTO, Scale } from "phaser";
import WorldScene from "../scenes/WorldScene";
import CombatScene from "../scenes/CombatScene";
import type { PresentationLocation } from "../scenes/WorldScene";
import type {
  CombatState,
  Npc,
  Location,
  EncounterDefinition,
} from "../types/gameplay";

interface GameCanvasProps {
  mode: "EXPLORATION" | "COMBAT";
  locationName?: string;
  combatState?: CombatState | null;
  npcs?: Npc[];
  reachableLocations?: Location[];
  encounters?: EncounterDefinition[];
  presentationLocation?: PresentationLocation;
  onTravel?: (location: Location) => void;
  onInteract?: (npc: Npc) => void;
  onEncounter?: (encounter: EncounterDefinition) => void;
}

const GameCanvas = ({
  mode,
  locationName,
  combatState,
  npcs,
  reachableLocations,
  encounters,
  presentationLocation,
  onTravel,
  onInteract,
  onEncounter,
}: GameCanvasProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);

  const applyMode = () => {
    const game = gameRef.current;
    if (!game || !game.isBooted) return;

    if (locationName) {
      game.registry.set("locationName", locationName);
    }
    if (combatState) {
      game.registry.set("combatState", combatState);
    }
    if (npcs) {
      game.registry.set("npcs", npcs);
    }
    if (reachableLocations) {
      game.registry.set("reachableLocations", reachableLocations);
    }
    if (encounters) {
      game.registry.set("encounters", encounters);
    }
    game.registry.set("presentationLocation", presentationLocation);

    const active = mode === "COMBAT" ? "CombatScene" : "WorldScene";
    const inactive = mode === "COMBAT" ? "WorldScene" : "CombatScene";
    if (game.scene.isActive(inactive)) {
      game.scene.stop(inactive);
    }
    if (!game.scene.isActive(active)) {
      game.scene.start(active);
    }
  };
  const applyModeRef = useRef(applyMode);
  applyModeRef.current = applyMode;

  useEffect(() => {
    if (!containerRef.current) return;

    const config = {
      type: AUTO,
      width: window.innerWidth,
      height: window.innerHeight,
      parent: containerRef.current,
      scale: {
        mode: Scale.RESIZE,
        autoCenter: Scale.CENTER_BOTH,
      },
      scene: [WorldScene, CombatScene],
      backgroundColor: "#0a0c10",
      physics: {
        default: "arcade",
        arcade: {
          gravity: { x: 0, y: 0 },
          debug: false,
        },
      },
    };

    const game = new Game(config);
    gameRef.current = game;
    if (window.location.search.includes("audit=1")) {
      (window as { __YGGDRASIL_GAME__?: Game }).__YGGDRASIL_GAME__ = game;
    }
    game.events.once("ready", () => {
      applyModeRef.current();
    });

    return () => {
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const game = gameRef.current;
    if (!game) return;

    // Listen for events from Phaser
    const handleTravel = (loc: Location) => onTravel?.(loc);
    const handleInteract = (npc: Npc) => onInteract?.(npc);
    const handleEncounter = (enc: EncounterDefinition) => onEncounter?.(enc);

    game.events.on("phaser-travel", handleTravel);
    game.events.on("phaser-interact", handleInteract);
    game.events.on("phaser-encounter", handleEncounter);

    return () => {
      game.events.off("phaser-travel", handleTravel);
      game.events.off("phaser-interact", handleInteract);
      game.events.off("phaser-encounter", handleEncounter);
    };
  }, [onTravel, onInteract, onEncounter]);

  useEffect(() => {
    applyModeRef.current();
  }, [
    mode,
    locationName,
    combatState,
    npcs,
    reachableLocations,
    encounters,
    presentationLocation,
  ]);

  return <div ref={containerRef} className="game-canvas-container" />;
};

export default GameCanvas;
