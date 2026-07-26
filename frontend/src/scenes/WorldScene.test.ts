/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/unbound-method */
import { describe, it, expect, vi, beforeEach } from "vitest";
import WorldScene from "./WorldScene";

describe("WorldScene", () => {
  let scene: any;

  beforeEach(() => {
    scene = new WorldScene();
    scene.load = { image: vi.fn(), spritesheet: vi.fn() };
    scene.textures = { exists: vi.fn(() => false) };
    scene.add = {
      zone: vi.fn(() => ({})),
      tileSprite: vi.fn(function (this: any) {
        return {
          setOrigin: vi.fn(function (this: any) {
            return this;
          }),
          setTileScale: vi.fn(function (this: any) {
            return this;
          }),
          setTint: vi.fn(function (this: any) {
            return this;
          }),
          setDepth: vi.fn(function (this: any) {
            return this;
          }),
        };
      }),
      graphics: vi.fn(() => ({
        fillGradientStyle: vi.fn(),
        fillStyle: vi.fn(),
        fillRect: vi.fn(),
      })),
      sprite: vi.fn(function (this: any) {
        return {
          setScale: vi.fn(function (this: any) {
            return this;
          }),
          setCollideWorldBounds: vi.fn(function (this: any) {
            return this;
          }),
          setTint: vi.fn(function (this: any) {
            return this;
          }),
          setDepth: vi.fn(function (this: any) {
            return this;
          }),
          setPosition: vi.fn(function (this: any) {
            return this;
          }),
          body: {
            velocity: {
              clone: vi.fn(() => ({
                normalize: vi.fn(() => ({ scale: vi.fn() })),
              })),
              normalize: vi.fn(() => ({ scale: vi.fn() })),
            },
            setVelocity: vi.fn(),
            setVelocityX: vi.fn(),
            setVelocityY: vi.fn(),
          },
          setFlipX: vi.fn(),
          play: vi.fn(),
          anims: { stop: vi.fn(), currentAnim: null },
          setFrame: vi.fn(),
          x: 0,
          y: 0,
        };
      }),
      text: vi.fn(function (this: any) {
        return {
          setOrigin: vi.fn(function (this: any) {
            return this;
          }),
          setScrollFactor: vi.fn(function (this: any) {
            return this;
          }),
          setVisible: vi.fn(function (this: any) {
            return this;
          }),
          setDepth: vi.fn(function (this: any) {
            return this;
          }),
          setText: vi.fn(function (this: any) {
            return this;
          }),
        };
      }),
      group: vi.fn(() => ({
        add: vi.fn(),
        clear: vi.fn(),
        getChildren: vi.fn(() => []),
      })),
    };
    scene.physics = {
      world: { setBounds: vi.fn() },
      add: {
        staticGroup: vi.fn(() => ({
          add: vi.fn(),
          clear: vi.fn(),
        })),
        existing: vi.fn(),
        collider: vi.fn(() => ({ destroy: vi.fn() })),
        sprite: vi.fn(function (this: any) {
          return {
            setScale: vi.fn(function (this: any) {
              return this;
            }),
            setCollideWorldBounds: vi.fn(function (this: any) {
              return this;
            }),
            setTint: vi.fn(function (this: any) {
              return this;
            }),
            setDepth: vi.fn(function (this: any) {
              return this;
            }),
            setPosition: vi.fn(function (this: any) {
              return this;
            }),
            body: {
              velocity: {
                clone: vi.fn(() => ({
                  normalize: vi.fn(() => ({ scale: vi.fn() })),
                })),
                normalize: vi.fn(() => ({ scale: vi.fn() })),
              },
              setVelocity: vi.fn(),
              setVelocityX: vi.fn(),
              setVelocityY: vi.fn(),
            },
            setFlipX: vi.fn(),
            play: vi.fn(),
            anims: { stop: vi.fn(), currentAnim: null },
            setFrame: vi.fn(),
            x: 0,
            y: 0,
          };
        }),
      },
    };
    scene.input = {
      keyboard: {
        createCursorKeys: vi.fn(() => ({
          left: { isDown: false },
          right: { isDown: false },
          up: { isDown: false },
          down: { isDown: false },
          space: { isDown: false },
          shift: { isDown: false },
        })),
        addKeys: vi.fn(() => ({
          W: { isDown: false },
          A: { isDown: false },
          S: { isDown: false },
          D: { isDown: false },
          E: { isDown: false },
        })),
        JustDown: vi.fn(() => false),
        on: vi.fn(),
        off: vi.fn(),
      },
    };
    scene.cameras = {
      main: {
        width: 800,
        height: 600,
        flash: vi.fn(),
        setBounds: vi.fn(),
        startFollow: vi.fn(),
      },
    };
    scene.anims = {
      exists: vi.fn(() => false),
      create: vi.fn(),
      generateFrameNumbers: vi.fn(() => [0, 1, 2, 3]),
    };
    scene.tweens = { add: vi.fn() };
    scene.game = { events: { emit: vi.fn() } };
    scene.events = { once: vi.fn(), on: vi.fn(), off: vi.fn() };

    // Mock registry
    const registryCallbacks: any = {};
    scene.registry = {
      events: {
        on: vi.fn((event, callback, context) => {
          registryCallbacks[event] = callback.bind(context);
        }),
        off: vi.fn(),
      },
      get: vi.fn(),
      _trigger: (event: string) => {
        if (registryCallbacks[event]) registryCallbacks[event]();
      },
    };
  });

  it("preloads and creates assets", () => {
    scene.preload();
    expect(scene.load.image).toHaveBeenCalled();
    expect(scene.load.spritesheet).toHaveBeenCalled();

    scene.create();
    expect(scene.physics.world.setBounds).toHaveBeenCalled();
    expect(scene.add.tileSprite).toHaveBeenCalled();
    expect(scene.physics.add.sprite).toHaveBeenCalled();

    // Test branch where location is null
    scene.registry.get.mockReturnValue(null);
    scene.registry._trigger("changedata-locationName");

    // Test branch where location is provided
    scene.registry.get.mockReturnValue("Aster Vale");
    scene.registry._trigger("changedata-locationName");
    expect(scene.locationText.setText).toHaveBeenCalledWith("Valeris City");
  });

  it("does not reload existing textures", () => {
    scene.textures.exists.mockReturnValue(true);

    scene.preload();

    expect(scene.load.image).not.toHaveBeenCalled();
    expect(scene.load.spritesheet).not.toHaveBeenCalled();
  });

  it("handles movement and updates", () => {
    scene.create();
    scene.update();
    expect(scene.player.body.setVelocity).toHaveBeenCalledWith(0);
    expect(scene.player.body.velocity.normalize).toHaveBeenCalled();
  });

  it("refreshes markers when data changes", () => {
    scene.create();
    scene.registry.get.mockImplementation((key: string) => {
      if (key === "npcs") return [{ id: "1", name: "NPC 1" }];
      if (key === "encounters") return [{ id: "1", name: "Enc 1" }];
      if (key === "reachableLocations") return [{ id: "1", name: "Loc 1" }];
      return [];
    });
    scene.registry._trigger("changedata-npcs");
    scene.registry._trigger("changedata-encounters");
    scene.registry._trigger("changedata-reachableLocations");
    expect(scene.markers.add).toHaveBeenCalled();
  });

  it("handles interactions with markers", () => {
    scene.create();
    const mockMarker = {
      texture: { key: "player" },
      x: 100,
      y: 100,
      markerType: "NPC",
      markerData: { name: "TestNPC" },
    };
    scene.markers.getChildren.mockReturnValue([mockMarker]);
    scene.player.x = 105;
    scene.player.y = 105;

    scene.update();
    scene.interactWithClosest();
    expect(scene.interactionHint.setVisible).toHaveBeenCalledWith(true);
    expect(scene.game.events.emit).toHaveBeenCalledWith(
      "phaser-interact",
      expect.anything(),
    );
  });

  it("handles travel and encounter interactions", () => {
    scene.create();
    const markers = [
      {
        texture: { key: "player" },
        x: 100,
        y: 100,
        markerType: "TRAVEL",
        markerData: { name: "TestLoc" },
      },
      {
        texture: { key: "player" },
        x: 200,
        y: 200,
        markerType: "ENCOUNTER",
        markerData: { name: "TestEnc" },
      },
    ];
    scene.markers.getChildren.mockReturnValue(markers);

    // Travel
    scene.player.x = 101;
    scene.player.y = 101;
    scene.update();
    scene.interactWithClosest();
    expect(scene.game.events.emit).toHaveBeenCalledWith(
      "phaser-travel",
      expect.anything(),
    );

    // Encounter
    scene.player.x = 201;
    scene.player.y = 201;
    scene.update();
    scene.interactWithClosest();
    expect(scene.game.events.emit).toHaveBeenCalledWith(
      "phaser-encounter",
      expect.anything(),
    );
  });

  it("switches authored map profiles and marker placements", () => {
    scene.create();
    const values: Record<string, unknown> = {
      presentationLocation: "BLACKSMITH",
      locationName: "Valeris City",
      npcs: [],
      encounters: [],
      reachableLocations: [],
    };
    scene.registry.get.mockImplementation((key: string) => values[key]);

    scene.registry._trigger("changedata-presentationLocation");
    expect(scene.locationText.setText).toHaveBeenCalledWith(
      "Blacksmith Interior",
    );

    values.presentationLocation = "INN";
    scene.registry._trigger("changedata-presentationLocation");
    expect(scene.locationText.setText).toHaveBeenCalledWith("Inn Interior");

    values.presentationLocation = null;
    values.locationName = "Sylvan Branch";
    scene.registry._trigger("changedata-locationName");
    expect(scene.locationText.setText).toHaveBeenCalledWith("Sylvan Branch");

    values.locationName = "Greenwood Verge";
    scene.registry._trigger("changedata-locationName");
    expect(scene.locationText.setText).toHaveBeenCalledWith("Greenwood Verge");

    values.locationName = "Valeris Outskirts";
    scene.registry._trigger("changedata-locationName");
    expect(scene.locationText.setText).toHaveBeenCalledWith(
      "Valeris Outskirts",
    );

    expect(scene.markerPosition("NPC", "Blacksmith Hagar", 0)).toEqual({
      x: 450,
      y: 455,
    });
    expect(scene.markerPosition("NPC", "Innkeeper Elena", 0)).toEqual({
      x: 780,
      y: 720,
    });
    expect(scene.markerPosition("NPC", "Scout Kael", 0)).toEqual({
      x: 1010,
      y: 520,
    });
    expect(scene.markerPosition("TRAVEL", "Sylvan Branch", 0)).toEqual({
      x: 1420,
      y: 610,
    });
  });
});
