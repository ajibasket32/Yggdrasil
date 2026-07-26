import { Scene } from "phaser";
import type { Npc, Location, EncounterDefinition } from "../types/gameplay";
import tilesUrl from "../assets/tilesets/world.png";
import playerUrl from "../assets/characters/RPG_assets.png";
import travelArrowUrl from "../assets/ui/rpg/arrowBeige_right.png";

const PLAYER_IDLE_FRAME = 10;
// Atlas frame 8 is empty; the walk cycle uses the three drawn frames.
const PLAYER_WALK_FRAMES = [9, 10, 11, 10];
const NPC_FRAME = 13;
const CREATURE_FRAME = 37;
const PLAYER_SPEED = 200;
const INTERACTION_RADIUS = 72;

export type PresentationLocation = "BLACKSMITH" | "INN" | null;

type MarkerType = "NPC" | "ENCOUNTER" | "TRAVEL";

interface MapProfile {
  key: string;
  title: string;
  width: number;
  height: number;
  colors: {
    ground: number;
    path: number;
    trim: number;
    water?: number;
    shadow: number;
  };
  spawn: { x: number; y: number };
  musicKey: "city" | "interior" | "outskirts" | "forest";
  combatBackgroundKey: "city_gate" | "forest";
  /** Solid rectangles [x, y, w, h] the player collides with. */
  obstacles: [number, number, number, number][];
}

const treeBoxes = (
  trees: [number, number][],
): [number, number, number, number][] =>
  trees.map(([x, y]) => [x - 30, y - 40, 60, 80]);

interface MarkerPosition {
  x: number;
  y: number;
}

declare global {
  interface Window {
    __YGGDRASIL_AUDIT__?: {
      world?: {
        playerX: number;
        playerY: number;
        moving: boolean;
        animation: string | null;
        location: string;
        musicKey: string;
        combatBackgroundKey: string;
        nearbyPrompt: string | null;
      };
      combat?: unknown;
      audio?: {
        bgmKey: string;
        muted: boolean;
        volume: number;
        ready: boolean;
        paused: boolean | null;
      };
    };
  }
}

const MAPS = {
  city: {
    key: "city",
    title: "Valeris City",
    width: 1600,
    height: 960,
    colors: {
      ground: 0x4f8f5a,
      path: 0xbfa36c,
      trim: 0x6b4f2a,
      water: 0x3b82a0,
      shadow: 0x24351f,
    },
    spawn: { x: 780, y: 560 },
    musicKey: "city",
    combatBackgroundKey: "city_gate",
    obstacles: [
      [1040, 80, 360, 220],
      [980, 250, 230, 190],
      [360, 240, 260, 180],
      [675, 120, 250, 150],
      [720, 690, 180, 210],
      ...treeBoxes([
        [160, 190],
        [250, 260],
        [1450, 450],
        [1300, 760],
        [210, 720],
      ]),
    ],
  },
  outskirts: {
    key: "outskirts",
    title: "Valeris Outskirts",
    width: 1700,
    height: 1000,
    colors: {
      ground: 0x6fa35a,
      path: 0x9a7443,
      trim: 0x5a4426,
      shadow: 0x314821,
    },
    spawn: { x: 260, y: 520 },
    musicKey: "outskirts",
    combatBackgroundKey: "forest",
    obstacles: [
      [560, 260, 120, 90],
      [950, 680, 120, 90],
      ...treeBoxes([
        [1180, 230],
        [1320, 310],
        [1470, 480],
        [1280, 735],
        [1510, 810],
      ]),
    ],
  },
  greenwood: {
    key: "greenwood",
    title: "Greenwood Verge",
    width: 1700,
    height: 1000,
    colors: {
      ground: 0x386b3c,
      path: 0x7b5f32,
      trim: 0x23351f,
      shadow: 0x162416,
    },
    spawn: { x: 300, y: 560 },
    musicKey: "forest",
    combatBackgroundKey: "forest",
    obstacles: treeBoxes([
      [130, 180],
      [230, 320],
      [330, 760],
      [710, 210],
      [780, 770],
      [1090, 370],
      [1330, 260],
      [1490, 430],
      [1560, 760],
    ]),
  },
  sylvan: {
    key: "sylvan",
    title: "Sylvan Branch",
    width: 1700,
    height: 1000,
    colors: {
      ground: 0x224d35,
      path: 0x5f4d34,
      trim: 0x14261c,
      water: 0x1e4f5a,
      shadow: 0x0d1b13,
    },
    spawn: { x: 280, y: 640 },
    musicKey: "forest",
    combatBackgroundKey: "forest",
    obstacles: [
      [1130, 120, 190, 760],
      ...treeBoxes([
        [130, 180],
        [230, 320],
        [330, 760],
        [710, 210],
        [780, 770],
        [1090, 370],
        [1330, 260],
        [1490, 430],
        [1560, 760],
      ]),
    ],
  },
  blacksmith: {
    key: "blacksmith",
    title: "Blacksmith Interior",
    width: 1366,
    height: 768,
    colors: {
      ground: 0x5a4636,
      path: 0x7c5c3a,
      trim: 0x2f241c,
      shadow: 0x1b1410,
    },
    spawn: { x: 680, y: 520 },
    musicKey: "interior",
    combatBackgroundKey: "city_gate",
    obstacles: [
      [250, 230, 260, 210],
      [600, 350, 340, 120],
      [980, 390, 120, 170],
    ],
  },
  inn: {
    key: "inn",
    title: "Inn Interior",
    width: 1366,
    height: 768,
    colors: {
      ground: 0x574a3f,
      path: 0x8a6544,
      trim: 0x2f261f,
      shadow: 0x19130f,
    },
    spawn: { x: 700, y: 540 },
    musicKey: "interior",
    combatBackgroundKey: "city_gate",
    obstacles: [
      [240, 210, 250, 90],
      [240, 340, 250, 90],
      [900, 210, 250, 90],
      [900, 340, 250, 90],
      [540, 230, 250, 150],
      [1010, 510, 110, 110],
    ],
  },
} satisfies Record<string, MapProfile>;

export default class WorldScene extends Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
  };
  private locationText!: Phaser.GameObjects.Text;
  private interactionHint!: Phaser.GameObjects.Text;
  private markers: Phaser.GameObjects.Group | null = null;
  private mapLayer: Phaser.GameObjects.Group | null = null;
  private obstacleGroup: Phaser.Physics.Arcade.StaticGroup | null = null;
  private obstacleCollider: Phaser.Physics.Arcade.Collider | null = null;
  private mapWidth = MAPS.city.width;
  private mapHeight = MAPS.city.height;
  private auditEnabled = false;
  private currentProfile: MapProfile = MAPS.city;
  private nearbyPrompt: string | null = null;
  private closestMarker: Phaser.GameObjects.Sprite | null = null;

  constructor() {
    super("WorldScene");
  }

  preload() {
    if (!this.textures.exists("tiles")) {
      this.load.image("tiles", tilesUrl);
    }
    if (!this.textures.exists("travel-arrow")) {
      this.load.image("travel-arrow", travelArrowUrl);
    }
    if (!this.textures.exists("player")) {
      this.load.spritesheet("player", playerUrl, {
        frameWidth: 16,
        frameHeight: 16,
      });
    }
  }

  create() {
    this.auditEnabled = window.location.search.includes("audit=1");
    this.closestMarker = null;
    this.mapLayer = this.add.group();
    this.markers = this.add.group();

    this.currentProfile = this.resolveProfile();
    this.applyWorldBounds();
    this.createBackground();

    this.player = this.physics.add.sprite(
      this.currentProfile.spawn.x,
      this.currentProfile.spawn.y,
      "player",
      PLAYER_IDLE_FRAME,
    );
    this.player.setScale(3);
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(this.player.y);
    this.createAnimations();
    this.buildObstacles();

    this.cursors = this.input.keyboard!.createCursorKeys();
    this.wasd = this.input.keyboard!.addKeys("W,A,S,D,E") as any;
    // Interact on the keydown event itself: polling JustDown misses the
    // near-instant keydown/keyup pairs some browsers deliver.
    this.input.keyboard!.on("keydown-E", this.interactWithClosest, this);

    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

    this.locationText = this.add
      .text(10, 10, this.currentProfile.title, {
        fontFamily: "'Press Start 2P', monospace",
        fontSize: "18px",
        color: "#fef08a",
        stroke: "#000",
        strokeThickness: 4,
      })
      .setScrollFactor(0)
      .setDepth(5000);

    this.interactionHint = this.add
      .text(683, 690, "", {
        fontFamily: "'Press Start 2P', monospace",
        fontSize: "14px",
        color: "#ffffff",
        stroke: "#000",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setVisible(false)
      .setDepth(5000);

    this.registry.events.on(
      "changedata-locationName",
      this.updateLocation,
      this,
    );
    this.registry.events.on(
      "changedata-presentationLocation",
      this.updateLocation,
      this,
    );
    this.registry.events.on("changedata-npcs", this.refreshMarkers, this);
    this.registry.events.on("changedata-encounters", this.refreshMarkers, this);
    this.registry.events.on(
      "changedata-reachableLocations",
      this.refreshMarkers,
      this,
    );
    // The registry outlives this scene; drop listeners when the scene stops
    // or they fire against destroyed game objects.
    this.events.once("shutdown", () => {
      // Scene shutdown destroys these objects; drop the stale references so
      // the next create() doesn't touch destroyed groups/colliders.
      this.obstacleGroup = null;
      this.obstacleCollider = null;
      this.markers = null;
      this.mapLayer = null;
      this.closestMarker = null;
      this.registry.events.off(
        "changedata-locationName",
        this.updateLocation,
        this,
      );
      this.registry.events.off(
        "changedata-presentationLocation",
        this.updateLocation,
        this,
      );
      this.registry.events.off("changedata-npcs", this.refreshMarkers, this);
      this.registry.events.off(
        "changedata-encounters",
        this.refreshMarkers,
        this,
      );
      this.registry.events.off(
        "changedata-reachableLocations",
        this.refreshMarkers,
        this,
      );
    });

    this.updateLocation();
    this.refreshMarkers();
    this.updateAuditState(false);

    this.cameras.main.flash(500);
  }

  private resolveProfile(): MapProfile {
    const focus = this.registry.get(
      "presentationLocation",
    ) as PresentationLocation;
    if (focus === "BLACKSMITH") return MAPS.blacksmith;
    if (focus === "INN") return MAPS.inn;

    const locationName = ((this.registry.get("locationName") as string) ?? "")
      .toLowerCase()
      .trim();
    if (locationName.includes("sylvan")) return MAPS.sylvan;
    if (locationName.includes("greenwood")) return MAPS.greenwood;
    if (locationName.includes("outskirts")) return MAPS.outskirts;
    return MAPS.city;
  }

  private updateLocation() {
    const nextProfile = this.resolveProfile();
    const changed = nextProfile.key !== this.currentProfile.key;
    this.currentProfile = nextProfile;

    if (changed) {
      this.applyWorldBounds();
      this.createBackground();
      if (this.player) {
        this.player.setPosition(nextProfile.spawn.x, nextProfile.spawn.y);
      }
      this.buildObstacles();
      this.refreshMarkers();
    }

    if (this.locationText) {
      this.locationText.setText(nextProfile.title);
    }
  }

  private buildObstacles() {
    this.obstacleCollider?.destroy();
    this.obstacleGroup?.clear(true, true);
    this.obstacleGroup = this.physics.add.staticGroup();
    for (const [x, y, w, h] of this.currentProfile.obstacles) {
      const zone = this.add.zone(x + w / 2, y + h / 2, w, h);
      this.physics.add.existing(zone, true);
      this.obstacleGroup.add(zone);
    }
    if (this.player) {
      this.obstacleCollider = this.physics.add.collider(
        this.player,
        this.obstacleGroup,
      );
    }
  }

  private applyWorldBounds() {
    this.mapWidth = this.currentProfile.width;
    this.mapHeight = this.currentProfile.height;
    this.physics.world.setBounds(0, 0, this.mapWidth, this.mapHeight);
    this.cameras.main.setBounds(0, 0, this.mapWidth, this.mapHeight);
  }

  private createBackground() {
    this.mapLayer?.clear(true, true);
    const profile = this.currentProfile;

    const base = this.add.tileSprite(
      0,
      0,
      this.mapWidth,
      this.mapHeight,
      "tiles",
    );
    base.setOrigin(0, 0);
    base.setTileScale(3);
    base.setTint(profile.colors.ground);
    base.setDepth(-100);
    this.mapLayer?.add(base);

    const graphics = this.add.graphics();
    graphics.fillStyle(profile.colors.ground, 0.92);
    graphics.fillRect(0, 0, this.mapWidth, this.mapHeight);
    this.mapLayer?.add(graphics);

    if (profile.key === "blacksmith") {
      this.drawBlacksmith(graphics);
    } else if (profile.key === "inn") {
      this.drawInn(graphics);
    } else if (profile.key === "city") {
      this.drawCity(graphics);
    } else if (profile.key === "outskirts") {
      this.drawOutskirts(graphics);
    } else {
      this.drawForest(graphics, profile.key === "sylvan");
    }
  }

  private drawCity(graphics: Phaser.GameObjects.Graphics) {
    const { path, trim, shadow, water } = this.currentProfile.colors;
    this.rect(graphics, 0, 470, 1600, 120, path);
    this.rect(graphics, 720, 0, 140, 960, path);
    this.rect(graphics, 595, 360, 390, 250, 0x8c7650);
    this.rect(graphics, 560, 325, 460, 50, trim);
    this.rect(graphics, 1040, 80, 360, 220, water ?? 0x315f78);
    this.rect(graphics, 980, 250, 230, 190, 0x3f3022);
    this.rect(graphics, 1015, 280, 170, 125, 0x6c4027);
    this.rect(graphics, 360, 240, 260, 180, 0x664126);
    this.rect(graphics, 395, 275, 190, 110, 0x9b6b37);
    this.rect(graphics, 675, 120, 250, 150, 0x5d4961);
    this.rect(graphics, 710, 155, 180, 95, 0x9271a4);
    this.rect(graphics, 720, 690, 180, 210, shadow);
    this.rect(graphics, 760, 710, 100, 150, 0x72543c);
    this.drawTrees(graphics, [
      [160, 190],
      [250, 260],
      [1450, 450],
      [1300, 760],
      [210, 720],
    ]);
  }

  private drawBlacksmith(graphics: Phaser.GameObjects.Graphics) {
    const { path, trim, shadow } = this.currentProfile.colors;
    this.rect(graphics, 120, 120, 1120, 560, trim);
    this.rect(graphics, 160, 160, 1040, 480, 0x6b523c);
    this.rect(graphics, 250, 230, 260, 210, 0x2c221b);
    this.rect(graphics, 295, 270, 170, 115, 0xd97732);
    this.rect(graphics, 590, 250, 500, 80, path);
    this.rect(graphics, 600, 350, 340, 120, shadow);
    this.rect(graphics, 980, 390, 120, 170, 0x8a5c32);
    this.rect(graphics, 260, 510, 310, 70, 0x92704c);
    this.rect(graphics, 720, 555, 180, 70, 0x2b211a);
  }

  private drawInn(graphics: Phaser.GameObjects.Graphics) {
    const { path, trim, shadow } = this.currentProfile.colors;
    this.rect(graphics, 120, 120, 1120, 560, trim);
    this.rect(graphics, 160, 160, 1040, 480, 0x715a45);
    this.rect(graphics, 240, 210, 250, 90, 0x9b7651);
    this.rect(graphics, 240, 340, 250, 90, 0x9b7651);
    this.rect(graphics, 900, 210, 250, 90, 0x9b7651);
    this.rect(graphics, 900, 340, 250, 90, 0x9b7651);
    this.rect(graphics, 540, 230, 250, 150, path);
    this.rect(graphics, 600, 440, 240, 90, shadow);
    this.rect(graphics, 610, 565, 180, 60, 0x2b211a);
    this.rect(graphics, 1010, 510, 110, 110, 0xb4532b);
  }

  private drawOutskirts(graphics: Phaser.GameObjects.Graphics) {
    const { path, trim, shadow } = this.currentProfile.colors;
    this.rect(graphics, 0, 475, 1700, 110, path);
    this.rect(graphics, 180, 330, 140, 300, 0x5f6f3a);
    this.rect(graphics, 240, 360, 1150, 45, trim);
    this.rect(graphics, 240, 650, 950, 45, trim);
    this.rect(graphics, 120, 360, 190, 280, shadow);
    this.rect(graphics, 560, 260, 120, 90, 0x8a7a56);
    this.rect(graphics, 950, 680, 120, 90, 0x8a7a56);
    this.drawTrees(graphics, [
      [1180, 230],
      [1320, 310],
      [1470, 480],
      [1280, 735],
      [1510, 810],
    ]);
  }

  private drawForest(graphics: Phaser.GameObjects.Graphics, dense: boolean) {
    const { path, trim, shadow, water } = this.currentProfile.colors;
    this.rect(graphics, 0, 540, 1700, 95, path);
    this.rect(graphics, 420, 370, 180, 360, path);
    this.rect(graphics, 880, 250, 170, 470, path);
    if (water) this.rect(graphics, 1130, 120, 190, 760, water);
    this.rect(graphics, 650, 455, 130, 75, trim);
    this.rect(graphics, 1370, 590, 160, 130, trim);
    this.drawTrees(graphics, [
      [130, 180],
      [230, 320],
      [330, 760],
      [710, 210],
      [780, 770],
      [1090, 370],
      [1330, 260],
      [1490, 430],
      [1560, 760],
    ]);
    if (dense) {
      this.rect(graphics, 0, 0, 1700, 95, shadow);
      this.rect(graphics, 0, 905, 1700, 95, shadow);
      this.rect(graphics, 0, 0, 95, 1000, shadow);
      this.rect(graphics, 1605, 0, 95, 1000, shadow);
    }
  }

  private drawTrees(
    graphics: Phaser.GameObjects.Graphics,
    trees: [number, number][],
  ) {
    trees.forEach(([x, y]) => {
      this.rect(graphics, x - 18, y + 28, 36, 45, 0x4a2f1f);
      this.rect(graphics, x - 48, y - 30, 96, 80, 0x1f5c33);
      this.rect(graphics, x - 30, y - 58, 60, 60, 0x2f7d43);
    });
  }

  private rect(
    graphics: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
  ) {
    graphics.fillStyle(color, 1);
    graphics.fillRect(x, y, width, height);
  }

  private createAnimations() {
    if (!this.anims.exists("player-walk")) {
      this.anims.create({
        key: "player-walk",
        frames: this.anims.generateFrameNumbers("player", {
          frames: PLAYER_WALK_FRAMES,
        }),
        frameRate: 8,
        repeat: -1,
      });
    }
  }

  private refreshMarkers() {
    if (!this.markers) return;
    this.markers.clear(true, true);

    const npcs = (this.registry.get("npcs") as Npc[]) || [];
    const encounters =
      (this.registry.get("encounters") as EncounterDefinition[]) || [];
    const travel =
      (this.registry.get("reachableLocations") as Location[]) || [];

    npcs.forEach((npc, index) => {
      this.addMarker(npc, "NPC", this.markerPosition("NPC", npc.name, index));
    });

    encounters.forEach((encounter, index) => {
      this.addMarker(
        encounter,
        "ENCOUNTER",
        this.markerPosition("ENCOUNTER", encounter.name, index),
      );
    });

    travel.forEach((location, index) => {
      this.addMarker(
        location,
        "TRAVEL",
        this.markerPosition("TRAVEL", location.name, index),
      );
    });
  }

  private markerPosition(
    type: MarkerType,
    name: string,
    index: number,
  ): MarkerPosition {
    const key = this.currentProfile.key;
    const lowerName = name.toLowerCase();

    if (key === "blacksmith" || key === "inn") {
      const anchor = key === "blacksmith" ? { x: 450, y: 500 } : { x: 700, y: 430 };
      if (type === "NPC") return { x: anchor.x + index * 150, y: anchor.y };
      if (type === "TRAVEL") return { x: 300 + index * 160, y: 620 };
      return { x: 300 + index * 140, y: 700 };
    }
    if (type === "NPC" && lowerName.includes("hagar"))
      return { x: 450, y: 455 };
    if (type === "NPC" && lowerName.includes("elena"))
      return { x: 780, y: 720 };
    if (type === "NPC" && lowerName.includes("kael"))
      return { x: 1010, y: 520 };
    if (type === "NPC" && lowerName.includes("silas"))
      return { x: 680, y: 430 };
    if (type === "ENCOUNTER") {
      const base = key === "city" ? 1270 : key === "sylvan" ? 930 : 1275;
      return { x: base + index * 140, y: 560 };
    }
    if (type === "TRAVEL" && lowerName.includes("outskirts")) {
      return { x: 820, y: 840 };
    }
    if (type === "TRAVEL" && lowerName.includes("greenwood")) {
      return { x: 1410, y: 530 };
    }
    if (type === "TRAVEL" && lowerName.includes("sylvan")) {
      return { x: 1420, y: 610 };
    }
    if (type === "TRAVEL" && lowerName.includes("valeris")) {
      return { x: 180, y: 520 };
    }

    return { x: 320 + index * 180, y: type === "NPC" ? 430 : 620 };
  }

  private addMarker(data: any, type: MarkerType, position: MarkerPosition) {
    let sprite: Phaser.GameObjects.Sprite;
    if (type === "NPC") {
      sprite = this.add.sprite(position.x, position.y, "player", NPC_FRAME);
      sprite.setScale(2.5);
    } else if (type === "ENCOUNTER") {
      sprite = this.add.sprite(
        position.x,
        position.y,
        "player",
        CREATURE_FRAME,
      );
      sprite.setScale(2.5);
      sprite.setTint(0xf87171);
    } else {
      sprite = this.add.sprite(position.x, position.y, "travel-arrow");
      sprite.setScale(1.4);
      sprite.setTint(0xfef08a);
    }
    sprite.setDepth(position.y + 10);
    (sprite as any).markerData = data;
    (sprite as any).markerType = type;
    this.markers?.add(sprite);

    const label = this.add
      .text(position.x, position.y - 42, data.name || (data as Location).name, {
        fontFamily: "monospace",
        fontSize: "13px",
        color: "#ffffff",
        stroke: "#000",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(position.y + 11);
    this.markers?.add(label);
  }

  update() {
    if (!this.player || !this.player.body) return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;

    body.setVelocity(0);

    if (this.cursors.left.isDown || this.wasd.A.isDown) {
      body.setVelocityX(-PLAYER_SPEED);
      this.player.setFlipX(true);
    } else if (this.cursors.right.isDown || this.wasd.D.isDown) {
      body.setVelocityX(PLAYER_SPEED);
      this.player.setFlipX(false);
    }

    if (this.cursors.up.isDown || this.wasd.W.isDown) {
      body.setVelocityY(-PLAYER_SPEED);
    } else if (this.cursors.down.isDown || this.wasd.S.isDown) {
      body.setVelocityY(PLAYER_SPEED);
    }

    body.velocity.normalize().scale(PLAYER_SPEED);
    const moving = body.velocity.x !== 0 || body.velocity.y !== 0;
    if (moving) {
      this.player.play("player-walk", true);
    } else {
      this.player.anims.stop();
      this.player.setFrame(PLAYER_IDLE_FRAME);
    }
    this.player.setDepth(this.player.y);

    this.checkInteractions();
    this.updateAuditState(moving);
  }

  private updateAuditState(moving: boolean) {
    if (!this.auditEnabled || !this.player) return;
    window.__YGGDRASIL_AUDIT__ = {
      ...(window.__YGGDRASIL_AUDIT__ ?? {}),
      world: {
        playerX: this.player.x,
        playerY: this.player.y,
        moving,
        animation: this.player.anims.currentAnim?.key ?? null,
        location: this.currentProfile.title,
        musicKey: this.currentProfile.musicKey,
        combatBackgroundKey: this.currentProfile.combatBackgroundKey,
        nearbyPrompt: this.nearbyPrompt,
      },
    };
  }

  private checkInteractions() {
    let closestMarker: any = null;
    let minDistance = INTERACTION_RADIUS;

    this.markers?.getChildren().forEach((child: any) => {
      if (child.markerType !== undefined) {
        const dist = Phaser.Math.Distance.Between(
          this.player.x,
          this.player.y,
          child.x,
          child.y,
        );
        if (dist < minDistance) {
          closestMarker = child;
          minDistance = dist;
        }
      }
    });

    this.closestMarker = closestMarker;
    if (closestMarker) {
      const type = closestMarker.markerType as MarkerType;
      const data = closestMarker.markerData;
      const verb =
        type === "NPC" ? "Talk" : type === "ENCOUNTER" ? "Fight" : "Travel";
      const hint = `E ${verb}: ${data.name}`;
      this.nearbyPrompt = hint;
      this.interactionHint.setText(hint).setVisible(true);
    } else {
      this.nearbyPrompt = null;
      this.interactionHint.setVisible(false);
    }
  }

  private interactWithClosest() {
    const marker = this.closestMarker as any;
    if (!marker) return;
    this.handleInteraction(marker.markerType as MarkerType, marker.markerData);
  }

  private handleInteraction(type: MarkerType, data: any) {
    if (type === "NPC") {
      this.game.events.emit("phaser-interact", data);
    } else if (type === "ENCOUNTER") {
      this.game.events.emit("phaser-encounter", data);
    } else {
      this.game.events.emit("phaser-travel", data);
    }
  }
}
