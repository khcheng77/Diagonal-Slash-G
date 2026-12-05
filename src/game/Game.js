import * as THREE from 'three';
import { config } from '../config.js';
import { GameLoop } from './GameLoop.js';
import { World } from './World.js';
import { Player } from '../entities/Player.js';
import { getMonsterGeometry } from '../entities/Monster.js';
import { MONSTER_TYPES } from '../entities/monsterModels.js';
import { AnimatedModel } from '../entities/AnimatedModel.js';
import { EncounterDirector } from './EncounterDirector.js';
import { CameraFollow } from '../systems/CameraFollow.js';
import { MonsterSpawner } from '../systems/MonsterSpawner.js';
import { SliceEffects } from '../systems/SliceEffects.js';
import { CombatSystem } from '../systems/CombatSystem.js';
import { HitStop } from '../systems/HitStop.js';
import { Progression } from '../systems/Progression.js';
import { LevelUpEffect } from '../systems/LevelUpEffect.js';
import { BuildingSystem } from '../systems/BuildingSystem.js';
import { ModelBuildingSystem } from '../systems/ModelBuildingSystem.js';
import { DustParticles } from '../systems/DustParticles.js';
import { createPhysics } from '../systems/Physics.js';
import { ChunkManager } from '../systems/ChunkManager.js';
import { Projectiles } from '../systems/Projectiles.js';
import { Sfx } from '../systems/Audio.js';
import { InputManager } from '../input/InputManager.js';
import { SlashInput } from '../input/SlashInput.js';
import { FpsCounter } from '../ui/FpsCounter.js';
import { SlashTrail } from '../ui/SlashTrail.js';
import { Hud } from '../ui/Hud.js';
import { Banner } from '../ui/Banner.js';
import { BossBar } from '../ui/BossBar.js';
import { PauseMenu } from '../ui/PauseMenu.js';
import { ShopMenu } from '../ui/ShopMenu.js';
import { GoldPopups } from '../ui/GoldPopups.js';
import { Compass } from '../ui/Compass.js';
import { PartyPanel } from '../ui/PartyPanel.js';
import { Economy } from '../systems/Economy.js';
import { ShopSystem } from '../systems/ShopSystem.js';
import { CompanionSystem } from '../systems/CompanionSystem.js';
import { GuildSystem } from '../systems/GuildSystem.js';
import { CitySystem } from '../systems/CitySystem.js';
import { TownsfolkSystem } from '../systems/TownsfolkSystem.js';
import { WantedSystem } from '../systems/WantedSystem.js';
import { WeaponSystem } from '../systems/WeaponSystem.js';
import { GunInput } from '../input/GunInput.js';
import { WeaponBar } from '../ui/WeaponBar.js';
import { IllegalShop } from './IllegalShop.js';
import { PetSystem } from '../systems/PetSystem.js';
import { BountySystem } from '../systems/BountySystem.js';
import { BountyBoard } from './BountyBoard.js';
import { BountyTracker } from '../ui/BountyTracker.js';
import { VehicleSystem } from '../systems/VehicleSystem.js';
import { KnockdownEffects } from '../systems/KnockdownEffects.js';
import { CarButton } from '../ui/CarButton.js';
import { TrainingSystem } from '../systems/TrainingSystem.js';
import { TrainingPanel } from '../ui/TrainingPanel.js';
import createMeteorVFX, { DOOMSDAY_METEOR } from '../vfx/doomsdayMeteor.js';
import { addCrater, protect } from './craters.js';
import { heightAt } from './terrain.js';
import { ChapelSystem } from '../systems/ChapelSystem.js';
import { ScreenFade } from '../ui/ScreenFade.js';
import { Minimap } from '../ui/Minimap.js';
import { WaterwaySystem } from '../systems/WaterwaySystem.js';
import { resolveWater, inWater, crossesWater } from './waterways.js';
import { WallSystem } from '../systems/WallSystem.js';
import { loadProgress, saveProgress, clearProgress, loadSettings, saveSettings } from '../systems/SaveSystem.js';

const NO_MOVE = { x: 0, z: 0 };

/** 遊戲主體：建立渲染器、場景、實體與系統，並串起遊戲迴圈。 */
export class Game {
  /**
   * @param {HTMLElement} container
   * @param {{village?: object|null, monsters?: Map|null, characters?: Map|null}} [assets] 預先載入的模型資產；缺少時改用內建方塊模型
   */
  constructor(container, assets = {}) {
    const r = config.render;
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({ antialias: r.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, r.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.localClippingEnabled = true; // 切成兩半用
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(r.fov, window.innerWidth / window.innerHeight, r.near, r.far);

    this.world = new World(this.scene);
    this.chunks = new ChunkManager(this.scene);
    this.waterways = new WaterwaySystem(this.scene); // 河流、道路、橋
    this.player = new Player();
    const playerModel = assets.characters?.get(config.characterModels.player.file);
    if (playerModel) this.player.useModel(playerModel);
    this.scene.add(this.player.object);

    this.cameraFollow = new CameraFollow(this.camera);
    this.hitStop = new HitStop();
    this.progression = new Progression();
    this.levelUpFx = new LevelUpEffect(this.scene);
    this.spawner = new MonsterSpawner(this.scene, this.progression, assets.monsters ?? null);
    this.dust = new DustParticles(this.scene);
    this.buildings = assets.village
      ? new ModelBuildingSystem(this.scene, this.dust, assets.village)
      : new BuildingSystem(this.scene, this.dust);
    // 生成點：不在建築、樹、河裡，也不能隔著河（cx, cz 是參考點：玩家或 Boss）
    this.spawner.isBlocked = (x, z, cx, cz) =>
      this.buildings.isBlocked(x, z) ||
      this.chunks.isBlocked(x, z) ||
      inWater(x, z, 1) ||
      this.walls.inside(x, z) !== null || // 不在村莊牆內生成
      (cx !== undefined && (crossesWater(cx, cz, x, z) || this.walls.blocks(cx, cz, x, z, 'monster')));
    this._tooLowTimer = 0;
    this.slices = new SliceEffects(this.scene);
    // 村莊的圍欄／城牆：牆內安全，砍出缺口後怪物才進得來
    this.walls = new WallSystem(this.scene, { slices: this.slices, dust: this.dust });
    this.walls.onRepair = (seg) => this.buildings.onRepair?.(seg);
    this.spawner.route = (monster, target) =>
      this.walls.waypoint(monster.position.x, monster.position.z, target.position.x, target.position.z);
    this.projectiles = new Projectiles(this.scene);
    this.sfx = new Sfx();
    this.director = new EncounterDirector(this);
    this.buildings.onImpact = () => this.sfx.play('impact');
    // 建築被村民修好：玩家在附近才播放音效
    this.buildings.onRepair = (pos) => {
      if (Math.hypot(pos.x - this.player.position.x, pos.z - this.player.position.z) < config.building.repairSoundDistance) this.sfx.play('repair');
    };

    const surface = this.renderer.domElement;
    this.input = new InputManager(surface);
    this.slashInput = new SlashInput(surface);

    this.combat = new CombatSystem({
      camera: this.camera,
      slashInput: this.slashInput,
      spawner: this.spawner,
      slices: this.slices,
      player: this.player,
      progression: this.progression,
      buildings: this.buildings,
      projectiles: this.projectiles,
      chunks: this.chunks,
      walls: this.walls,
      onWallCut: (seg) => this.onWallCut(seg),
      onTreeCut: (entry, plane, matrix) => this.onTreeCut(entry, plane, matrix),
      onSwing: () => {
        this.sfx.play('swing');
        this.player.playAttack();
      },
      onHit: (killed, monster) => this.onSlashHit(killed, monster),
      onKill: (monster) => this.onKill(monster),
      onDeflect: (pos) => this.onDeflect(pos),
      onBuildingCut: (group) => this.onBuildingCut(group),
      onBuildingTooLow: () => this.onBuildingTooLow(),
    });

    this.fps = new FpsCounter();
    this.hud = new Hud();
    this.banner = new Banner();
    this.bossBar = new BossBar();

    // 金幣、商店、同伴
    this.economy = new Economy();
    this.goldPopups = new GoldPopups();
    this.compass = new Compass([
      { key: 'shop', color: config.shop.markerColor },
      { key: 'city', color: config.city.compassColor },
      { key: 'chapel', color: config.chapel.compassColor },
    ]);
    this.companions = new CompanionSystem({
      scene: this.scene,
      player: this.player,
      spawner: this.spawner,
      combat: this.combat,
      progression: this.progression,
      dust: this.dust,
      sfx: this.sfx,
      onDowned: (m) => this.banner.show(`${m.def.name} 倒下了！`, ['回商店可以復活'], 'red'),
      models: assets.characters ?? null,
    });
    this.companions.wallBlocks = (ax, az, bx, bz, who) => this.walls.blocks(ax, az, bx, bz, who);
    this.projectiles.blocked = (a, b) => this.walls.blocks(a.x, a.z, b.x, b.z, 'attack'); // 箭射不進牆內
    this.party = new PartyPanel();
    this.minimap = new Minimap();
    this.combat.damageMultiplier = () => this.companions.playerDamageMultiplier();
    this.combat.onAllyHit = (killed) => this.sfx.play(killed ? 'slice' : 'hit');
    this.shops = new ShopSystem(this.scene, (shop) => this.openShop(shop));
    this.chapels = new ChapelSystem(this.scene); // 教堂周邊回血
    // 倒下後在起始村莊的冒險者公會醒來
    this.guild = new GuildSystem(this.scene);
    this.city = new CitySystem(this.scene); // 城牆內的範圍、城門、市政府
    this._createTownsfolk(assets.characters ?? null); // 市民、警察與通緝
    this._createWeapons(); // 槍械（在非法商店買）
    this._createPets(assets.monsters ?? null); // 魔物寶寶（在非法商店買）
    this._createVehicles(); // 車子、警車（7a）
    // 訓練場（7b）
    this.training = new TrainingSystem({ scene: this.scene, spawner: this.spawner, progression: this.progression });
    this.trainingPanel = new TrainingPanel(() => this.stopTraining());
    // 核彈：公共建築周圍的地面不會被炸掉
    for (const r of this.buildings.protectedRects?.() ?? []) protect(r);
    this.nukes = [];
    this.weapons.onNuke = (x, z, r) => this.launchNuke(x, z, r);
    this.respawnPoints = this._findRespawnPoints(); // 每個村莊一個醒來的地方
    this.fade = new ScreenFade();
    /** @type {{phase: 'out'|'hold'|'in', t: number, hadBoss: boolean}|null} 倒下的演出 */
    this.death = null;
    this.shopMenu = new ShopMenu({
      onBuy: (id, action) => this.shop.buy(id, action),
      onTab: (tab) => this.shop.setTab(tab),
      onClose: () => this.closeShop(),
    });
    // 市政府懸賞（6e）
    this.bounties = new BountySystem(this.progression);
    this.bountyTracker = new BountyTracker();
    this.boardMenu = new ShopMenu({
      onBuy: (id, action) => this.board.act(id, action),
      onTab: () => {},
      onClose: () => this.closeBoard(),
    }, '離開市政府');
    this.board = new BountyBoard({
      menu: this.boardMenu,
      bounties: this.bounties,
      economy: this.economy,
      onClaim: (b) => this.claimBounty(b),
      feedback: { sfx: this.sfx, save: () => this.saveNow() },
    });
    this.shop = new IllegalShop({
      menu: this.shopMenu,
      economy: this.economy,
      weapons: this.weapons,
      pets: this.pets,
      companions: this.companions,
      describeCompanion: (kind, level) => this.describeCompanion(kind, level),
      describeWeapon: (key) => this.describeWeapon(key),
      feedback: { sfx: this.sfx, banner: this.banner, save: () => this.saveNow() },
    });

    // 存檔與暫停
    this.playTime = 0;
    this._autosaveTimer = config.save.autosaveInterval;
    this.paused = false;
    this.settings = loadSettings();
    this.pauseMenu = new PauseMenu({
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onSettingsChange: (settings) => this.applySettings(settings, true),
      onRestart: () => this.restart(),
    });
    this.applySettings(this.settings, false);
    this._bindPauseEvents();
    this.trail = new SlashTrail(this.slashInput, this.progression);

    this._moveWorld = { x: 0, z: 0 };
    this._focus = new THREE.Vector3();

    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: (alpha, frameDt) => this.render(alpha, frameDt),
    });

    window.addEventListener('resize', () => this.onResize());
  }

  start() {
    const loaded = this._loadProgress();
    this.chunks.update(this.player.position.x, this.player.position.z, true);
    if (loaded) {
      // 讀檔位置可能剛好在樹或建築裡：推出來
      this.chunks.resolveCircle(this.player.position, config.village.collisionRadius);
      this.buildings.resolveCircle(this.player.position, config.village.collisionRadius);
      resolveWater(this.player.position, this.player.position.clone(), config.village.collisionRadius); // 舊存檔可能在河裡
      this.player.prevPosition.copy(this.player.position);
    }
    this.player.render(1);
    this.cameraFollow.snap(this.player.object.position);
    this._warmupShaders();
    // 遠景投影：為每個村莊拍一張投影圖（方塊建築版沒有這個功能）
    this.buildings.createImpostors?.(this.renderer);
    this._village = this.buildings.villageAt?.(this.player.position) ?? null;
    this.dust.resize(this.renderer, this.camera);
    this.spawner.spawnInitial(this.player);
    this.loop.start();

    // 物理引擎非同步載入；載入前建築照常顯示與擋路，只是還不能切
    createPhysics()
      .then((physics) => {
        this.physics = physics;
        this.buildings.attachPhysics(physics);
      })
      .catch((err) => console.error('Rapier 載入失敗：', err));

    if (loaded) this.banner.show('歡迎回來', [`Lv ${this.progression.level} ・ 擊殺 ${this.combat.kills}`]);
  }

  // ---------- 存檔 ----------

  /** 讀取進度並套用；回傳是否有存檔 */
  _loadProgress() {
    const p = loadProgress();
    if (!p) return false;
    const prog = this.progression;
    prog.level = p.level;
    prog.xp = prog.isMaxLevel ? 0 : Math.min(p.xp, prog.xpToNext() - 1);
    prog.totalXp = p.totalXp;
    this.combat.kills = p.kills;
    this.playTime = p.playTime;
    this.player.position.set(p.x, 0, p.z);
    this.player.prevPosition.copy(this.player.position);
    this.economy.gold = p.gold;
    this.economy.debt = p.debt ?? 0;
    this.companions.restore(p.companions, p.downed);
    this.weapons.restore(p.weapons, p.weapon);
    this.pets.restore(p.pets, p.pet);
    this.bounties.restore(p.bounties);
    return true;
  }

  saveNow() {
    if (this._skipSaveOnExit) return; // 重新開始時：清除進度後不要再被存回去
    const prog = this.progression;
    // 倒下中（還沒在公會醒來）就存公會門口，重新載入時不會停在戰場上
    const pos = this.player.dead && this.death ? this.death.respawn : this.player.position;
    saveProgress({
      level: prog.level,
      xp: prog.xp,
      totalXp: prog.totalXp,
      kills: this.combat.kills,
      playTime: this.playTime,
      gold: this.economy.gold,
      debt: this.economy.debt,
      companions: this.companions.levels,
      downed: this.companions.downedKinds,
      ...this.weapons.serialize(), // weapons、weapon（選填）
      ...this.pets.serialize(), // pets、pet（選填）
      bounties: this.bounties.serialize(), // 選填
      x: pos.x,
      z: pos.z,
    });
    this._autosaveTimer = config.save.autosaveInterval;
  }

  /** 清除進度後重新載入頁面（地圖、建築、怪物全部回到初始狀態） */
  restart() {
    clearProgress();
    this._skipSaveOnExit = true;
    window.location.reload();
  }

  // ---------- 設定與暫停 ----------

  applySettings(settings, persist) {
    this.settings = { ...settings };
    this.sfx.setVolume(settings.volume, settings.muted, settings.musicVolume);
    this.fps.setVisible(settings.showFps);
    this.pauseMenu.setSettings(settings);
    if (persist) saveSettings(this.settings);
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.loop.stop();
    this.saveNow();
    this.sfx.setDucked(true);
    this.pauseMenu.open({ level: this.progression.level, kills: this.combat.kills, playTime: this.playTime });
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.pauseMenu.close();
    this.sfx.setDucked(!!this.death); // 倒下演出中保持壓低
    this.input.keyboard.down.clear(); // 暫停期間放開的按鍵不要卡住
    this.loop.start();
  }

  // ---------- 商店 ----------

  openShop(shop) {
    if (this.paused) return;
    this.paused = true;
    this.loop.stop();
    this.saveNow();
    this.sfx.play('shop');
    this.shop.open(shop);
  }

  closeShop() {
    if (!this.shopMenu.isOpen) return;
    this.shopMenu.close();
    this.paused = false;
    this.input.keyboard.down.clear();
    this.gunInput.clear(); // 關選單的那一下不要變成開槍
    this.loop.start();
  }

  // ---------- 市政府懸賞 ----------

  openBoard() {
    if (this.paused) return;
    this.paused = true;
    this.loop.stop();
    this.saveNow();
    this.sfx.play('shop');
    this.board.open();
  }

  closeBoard() {
    if (!this.boardMenu.isOpen) return;
    this.boardMenu.close();
    this.paused = false;
    this.input.keyboard.down.clear();
    this.gunInput.clear();
    this.loop.start();
  }

  /** 領賞：金幣＋經驗（可能升級） */
  claimBounty(b) {
    this.economy.add(b.gold);
    this.sfx.play('victory');
    this.banner.show('懸賞完成！', [`${this.bounties.title(b)}`, `+${b.gold} 金幣、+${b.xp} 經驗`]);
    const gained = this.progression.addXp(b.xp);
    if (gained > 0) this.onLevelUp(gained);
  }

  /** 商店裡的武器說明（目前等級的傷害） */
  describeWeapon(key) {
    const d = config.weapons.types[key];
    if (d.nuke) return `落點周圍約 ${config.nuke.minRadius}～${config.nuke.maxRadius}m（依畫面大小，約 1.3 個畫面寬）全部炸平，留下大坑；同時只能有一顆`;
    const dmg = this.progression.gunDamage(d.damage).toFixed(1);
    const per = d.pellets > 1 ? `每顆 ${dmg} × ${d.pellets}` : `傷害 ${dmg}`;
    const blast = d.blastRadius ? `，爆炸範圍 ${d.blastRadius}m` : '';
    return `${per}${blast}，射程 ${d.range}m，每秒 ${(1 / d.cooldown).toFixed(1)} 發`;
  }

  /** 商店裡顯示的能力說明（某職業在某等級） */
  describeCompanion(kind, level) {
    const c = config.companions;
    const def = c.types[kind];
    const mult = 1 + c.levelBonus * (level - 1);
    const dmg = (this.progression.slashStats().damage * (def.damageRatio ?? 0) * mult).toFixed(1);
    switch (kind) {
      case 'wizard':
        return `生命 ${Math.round(def.maxHp * mult)}，火球傷害 ${dmg}（爆炸範圍 ${def.blastRadius}m）`;
      case 'priest':
        return `生命 ${Math.round(def.maxHp * mult)}，你與同伴每秒回血 ${(def.regenPerSecond * mult).toFixed(1)}，每 ${def.healInterval} 秒治療 ${Math.round(def.healFraction * mult * 100)}%`;
      case 'hero':
        return `生命 ${Math.round(def.maxHp * mult)}，攻擊力 ${dmg}，你的斬擊傷害 +${Math.round(def.auraDamage * mult * 100)}%`;
      default:
        return `生命 ${Math.round(def.maxHp * mult)}，攻擊力 ${dmg}`;
    }
  }

  _bindPauseEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' && e.code !== 'KeyP') return;
      if (this.shopMenu?.isOpen) this.closeShop();
      else if (this.boardMenu?.isOpen) this.closeBoard();
      else if (this.paused) this.resume();
      else this.pause();
    });
    // 切到別的分頁或 App：自動暫停並存檔
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    window.addEventListener('pagehide', () => this.saveNow());
  }

  /** 先編譯之後才會用到的 shader（切片、受擊閃白、蓄力、警示圈），避免第一次出現時卡頓。 */
  _warmupShaders() {
    MONSTER_TYPES.forEach((t) => getMonsterGeometry(t)); // 先建好各種類的幾何體
    const geo = getMonsterGeometry('goblin');
    const slice = this.slices.createWarmupMesh(geo);
    const warm = [slice, ...this.spawner.allMaterials.map((m) => new THREE.Mesh(geo, m))];
    warm.forEach((m) => this.scene.add(m));
    warm.forEach((m) => m.traverse?.((o) => (o.frustumCulled = false)));
    // 動畫怪物：一般材質與切片材質（都帶骨架）
    const models = this.spawner.models;
    if (models) {
      const anim = new AnimatedModel(models.values().next().value);
      anim.root.position.set(0, -50, 0);
      warm.push(anim.root, this.slices.createAnimatedWarmup(anim));
    }
    const buildingWarm = this.buildings.createWarmupObjects?.() ?? [];
    buildingWarm.forEach((o) => this.scene.add(o));
    const telegraph = this.spawner.telegraph;
    telegraph.visible = true;
    this.renderer.compile(this.scene, this.camera);
    telegraph.visible = false;
    warm.forEach((m) => this.scene.remove(m));
    buildingWarm.forEach((o) => {
      this.scene.remove(o);
      o.userData.materials.forEach((m) => m.dispose());
    });
    slice.material.dispose();
  }

  /** 固定步長邏輯更新。 */
  update(dt) {
    this.playTime += dt;
    this._autosaveTimer -= dt;
    if (this._autosaveTimer <= 0) this.saveNow();
    if (this.hitStop.consume(dt)) return;

    this._tooLowTimer = Math.max(0, this._tooLowTimer - dt);
    const dying = this._updateDeath(dt);
    const move = dying ? NO_MOVE : this.cameraFollow.screenToWorldDir(this.input.getMove(), this._moveWorld);
    if (!this.vehicles.driving) {
      this.player.fixedUpdate(dt, move);
      this.buildings.resolveCircle(this.player.position, config.village.collisionRadius);
      this.chunks.resolveCircle(this.player.position, config.village.collisionRadius);
      resolveWater(this.player.position, this.player.prevPosition, config.village.collisionRadius); // 河水過不去，只能走橋
      this.walls.resolve(this.player.position, this.player.prevPosition, config.village.collisionRadius, 'ally'); // 城門可以通過
    }
    // 車子：開車時玩家跟著車走（搖桿／WASD 控制車子）
    this.vehicles.fixedUpdate(dt, move);
    this.vehicles.syncPlayer();

    const events = this.spawner.fixedUpdate(dt, this.player, this.companions.alive);
    for (const m of this.spawner.monsters) {
      this.buildings.resolveCircle(m.position, config.monster.radius * m.size);
      this.chunks.resolveCircle(m.position, config.monster.radius * m.size);
      resolveWater(m.position, m.prevPosition, config.monster.radius * m.size);
      this.walls.resolve(m.position, m.prevPosition, config.monster.radius * m.size, 'monster'); // 怪物只能從缺口進出
    }
    this.director.handleEvents(events);
    // 弓手的箭：打玩家、同伴、市民、警察；警察的飛刀：打魔物（通緝中也打玩家）
    this.projectiles.fixedUpdate(
      dt,
      (team) =>
        team === 'monster'
          ? [this.player, ...this.companions.alive, ...this.townsfolk.people]
          : [...(this.wanted.active ? [this.player] : []), ...this.spawner.monsters.filter((m) => m.alive && !m.rising && !m.robot)],
      (target, damage, from, team) => {
        if (team === 'police' && this.spawner.monsters.includes(target)) this.policeHitMonster(target, from);
        else if (damage > 0) this.director.hurt(target, damage, from.x, from.z); // 丟向魔物的飛刀（0 傷害）飛過頭不會打傷你
      },
    );
    this.director.fixedUpdate(dt);
    this._updateTownsfolk(dt);
    this.weapons.fixedUpdate(dt);
    this._updateNukes(dt);
    this._updateTraining(dt);
    this.pets.fixedUpdate(dt);
    if (this.player.hp <= 0 && !this.death) this.onPlayerDeath();

    if (!this.vehicles.driving) {
      // 開車經過不會打開商店或懸賞公告
      this.shops.fixedUpdate(dt, this.player);
      if (this.city.atHallDoor(this.player.position) && !this.death) this.openBoard(); // 市政府門口：懸賞公告
    }
    // 目前所在的區（小地圖標示）；走進／走出城時顯示橫幅
    this._village = this.buildings.villageAt?.(this.player.position) ?? null;
    const cityEvent = this.city.update(this.player.position);
    if (cityEvent === 'enter') this.banner.show(this.city.name, config.city.enterBanner);
    else if (cityEvent === 'leave') this.banner.show(`離開${this.city.name}`, ['城外有魔物出沒'], 'red');
    this.companions.fixedUpdate(dt, (pos, r, prev) => {
      this.buildings.resolveCircle(pos, r);
      this.chunks.resolveCircle(pos, r);
      if (prev) {
        resolveWater(pos, prev, r);
        this.walls.resolve(pos, prev, r, 'ally');
      }
    });
    this.chapels.fixedUpdate(dt, this.player, this.companions.alive);
    this.slices.fixedUpdate(dt);
    this.buildings.fixedUpdate(dt);
    this.walls.fixedUpdate(dt);
  }

  // ---------- 市民、警察與通緝 ----------

  _createTownsfolk(models) {
    this.wanted = new WantedSystem();
    const t = new TownsfolkSystem({ scene: this.scene, city: this.city, progression: this.progression, wanted: this.wanted, models });
    t.isBlocked = (x, z) => this.buildings.isBlocked(x, z);
    t.resolve = (p) => {
      const r = p.role === 'police' ? config.townsfolk.police.radius : config.townsfolk.citizens.radius;
      this.buildings.resolveCircle(p.position, r);
      this.chunks.resolveCircle(p.position, r);
      resolveWater(p.position, p.prevPosition, r);
      this.walls.resolve(p.position, p.prevPosition, r, 'ally'); // 和玩家一樣走城門
    };
    t.wallBlocks = (ax, az, bx, bz, who) => this.walls.blocks(ax, az, bx, bz, who);
    t.hurtPlayer = (damage, x, z) => this.director.hurt(this.player, damage, x, z);
    t.shoot = (from, to, damage) => {
      this.projectiles.fire(from, to, damage, 'police'); // 飛刀：打得到魔物
      this.sfx.play('bow');
    };
    // 魔物與市民／警察互打
    t.monsters = () => this.spawner.monsters;
    t.hitMonster = (m, from) => this.policeHitMonster(m, from);
    t.wallBlocksAttack = (ax, az, bx, bz) => this.walls.blocks(ax, az, bx, bz, 'attack');
    this.spawner.townsfolkTargets = () => t.people;
    this.townsfolk = t;
    this.combat.townsfolk = t;
    this.combat.onTownsfolkHit = (person, killed) => this.onTownsfolkHit(person, killed);
    this.combat.onTownsfolkKill = (person, plane) => this.onTownsfolkKill(person, plane);
  }

  _createWeapons() {
    this.gunInput = new GunInput(this.renderer.domElement);
    this.weapons = new WeaponSystem({
      scene: this.scene,
      camera: this.camera,
      player: this.player,
      progression: this.progression,
      combat: this.combat,
      spawner: this.spawner,
      townsfolk: this.townsfolk,
      walls: this.walls,
      buildings: this.buildings,
      chunks: this.chunks,
      dust: this.dust,
      sfx: this.sfx,
      cameraFollow: this.cameraFollow,
    });
    // 在城裡開槍、爆炸：附近的市民嚇跑（打到人才算犯罪）
    this.weapons.onShot = (x, z) => {
      if (this.city.inside(x, z) && this.townsfolk.panic(x, z, config.weapons.panicRadius) > 0) this.sfx.play('scream');
    };
    this.weapons.onEmpty = (msg) => {
      if (this.playTime - (this._emptyNoticeAt ?? -Infinity) < 4) return;
      this._emptyNoticeAt = this.playTime;
      this.banner.show(msg, ['去非法商店買子彈，或換回劍'], 'red');
    };
    this.weaponBar = new WeaponBar({
      onCycle: (dir) => !this.paused && this.weapons.cycle(dir),
      onSelect: (key) => !this.paused && this.weapons.select(key),
    });
  }

  _createPets(models) {
    this.pets = new PetSystem({
      scene: this.scene,
      player: this.player,
      spawner: this.spawner,
      combat: this.combat,
      progression: this.progression,
      dust: this.dust,
      sfx: this.sfx,
      models,
    });
    this.pets.resolve = (pos, prev, r) => {
      this.buildings.resolveCircle(pos, r);
      this.chunks.resolveCircle(pos, r);
      resolveWater(pos, prev, r);
      this.walls.resolve(pos, prev, r, 'ally');
    };
    this.pets.wallBlocks = (ax, az, bx, bz, who) => this.walls.blocks(ax, az, bx, bz, who);
    this.pets.onGrow = (species, stage) => {
      this.banner.show(`${config.pets.species[species].name}長大了！`, [`成長為「${stage.name}」：體型變大、攻擊力 ×${stage.power}`]);
      this.sfx.play('levelup');
      this.saveNow();
    };
  }

  _createVehicles() {
    this.knockdowns = new KnockdownEffects(this.scene);
    const v = new VehicleSystem({
      scene: this.scene,
      player: this.player,
      spawner: this.spawner,
      townsfolk: this.townsfolk,
      city: this.city,
      wanted: this.wanted,
      sfx: this.sfx,
    });
    v.resolveCircle = (pos, r) => {
      this.buildings.resolveCircle(pos, r);
      this.chunks.resolveCircle(pos, r);
    };
    v.resolveWater = (pos, prev, r) => resolveWater(pos, prev, r);
    v.resolveWall = (pos, prev, r) => this.walls.resolve(pos, prev, r, 'ally'); // 車子也走城門
    v.isBlocked = (x, z) => this.buildings.isBlocked(x, z) || this.chunks.isBlocked(x, z);
    v.onRunOver = (target, vel, car) => this.onRunOver(target, vel, car);
    v.onRamPlayer = (damage, x, z) => this.director.hurtPlayer(damage, x, z, 8);
    v.onCrash = (speed) => {
      if (this.playTime - (this._crashAt ?? -1) < 0.4) return;
      this._crashAt = this.playTime;
      this.sfx.play('crash');
      this.cameraFollow.addTrauma(Math.min(0.6, speed / 30));
    };
    // 報廢：冒煙；司機下車（警察照樣追你、路人逃跑）
    v.onSmoke = (x, y, z) => this.dust.burst(x, y, z, 0.4, 3, 0.35);
    v.onWreck = (car, driver) => {
      this.dust.burst(car.position.x, car.position.y + 1, car.position.z, 1.2, 24, 1.2);
      const near = Math.hypot(car.position.x - this.player.position.x, car.position.z - this.player.position.z) < 50;
      if (near) this.sfx.play('crash');
      if (driver !== 'npc' && driver !== 'police') return;
      const side = config.vehicles.car.width / 2 + 1;
      const x = car.position.x - Math.cos(car.heading) * side;
      const z = car.position.z + Math.sin(car.heading) * side;
      if (this.buildings.isBlocked(x, z) || this.chunks.isBlocked(x, z)) return;
      this.townsfolk.spawnAt(driver === 'police' ? 'police' : 'citizen', x, z, { fleeFrom: car.position });
    };
    v.onDeployPolice = (x, z, n) => {
      for (let i = 0; i < n; i++) this.townsfolk.spawnAt('police', x + (i ? 1.6 : -1.6), z + 1.2);
      this.sfx.play('door');
    };
    this.vehicles = v;
    this.carButton = new CarButton(() => this.toggleCar());
  }

  // ---------- 核彈 ----------

  /** 發射：隕石特效從天而降，爆炸那一刻才炸出坑洞。同時只能有一顆（回傳 false） */
  launchNuke(x, z, radius) {
    if (this.nukes.length > 0) return false;
    const n = config.nuke;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    const size = Math.min(2, Math.max(0.25, radius * n.effectSizePerRadius));
    // 特效的動態光源關掉：場景多了光源，所有材質都要重新編譯，會卡很久
    const fx = createMeteorVFX({ size, speed: n.speed }, { quality: coarse ? n.mobileQuality : n.quality, enableDynamicLights: false });
    fx.group.position.set(x, heightAt(x, z), z);
    this.scene.add(fx.group);
    this.nukes.push({ fx, x, z, radius, t: 0, detonated: false });
    // 人類看到核彈來了：落點附近的市民、警察往外逃
    this.townsfolk.evacuate(x, z, n.evacuateRange);
    this.sfx.play('scream');
    this.banner.show('☢️ 核彈來了！', ['落點附近的東西都會被炸平'], 'red');
    return true;
  }

  /** 每步：等到特效的爆炸時間 */
  _updateNukes(dt) {
    const at = DOOMSDAY_METEOR.detonation / config.nuke.speed;
    for (const nk of this.nukes) {
      nk.t += dt;
      if (!nk.detonated && nk.t >= at) {
        nk.detonated = true;
        this._detonate(nk);
      }
    }
  }

  /**
   * 爆炸：留下坑洞（地形、道路重新貼地），半徑內的魔物（含 Boss；照樣給經驗金幣）、市民與警察（不算犯罪）、
   * 樹、石頭、房屋（公共建築除外）、別人的車全部消失。一直到重新載入都不會恢復
   */
  _detonate({ x, z, radius }) {
    const n = config.nuke;
    addCrater(x, z, radius);
    this.chunks.rebuildArea(x, z, radius * (1 + n.rimWidth) + 2);
    this.waterways.rebuildRoads();
    const houses = this.buildings.destroyInRadius?.(x, z, radius) ?? 0;
    const inside = (p) => Math.hypot(p.x - x, p.z - z) < radius;
    let monsters = 0;
    for (const m of [...this.spawner.monsters]) {
      if (!m.alive || !inside(m.position)) continue;
      this.dust.burst(m.position.x, m.position.y + 0.5, m.position.z, 0.8, 8, 1);
      this.combat.killOutright(m);
      monsters++;
    }
    // 沒逃出去的人：被炸飛倒地。和槍、火箭筒一樣算犯罪（打倒市民、警察會被通緝）
    let people = 0;
    let starsUp = false;
    for (const t of [...this.townsfolk.people]) {
      if (!inside(t.position)) continue;
      const dx = t.position.x - x;
      const dz = t.position.z - z;
      const len = Math.hypot(dx, dz) || 1;
      this.knockdowns.add(t.mesh, new THREE.Vector3((dx / len) * n.blastLaunch, 0, (dz / len) * n.blastLaunch), t.anim?.entry.clips.get(config.characterModels.clips.death) ?? null);
      this.townsfolk.remove(t);
      if (this.wanted.crime(t.role === 'police' ? 'killPolice' : 'killCitizen')) starsUp = true;
      people++;
    }
    this.townsfolk.clearEvacuation();
    if (starsUp) this.sfx.play('whistle');
    for (const c of [...this.vehicles.cars]) if (c !== this.vehicles.driving && !c.playerOwned && inside(c.position)) this.vehicles.remove(c);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = x + Math.cos(a) * radius * 0.6;
      const pz = z + Math.sin(a) * radius * 0.6;
      this.dust.burst(px, heightAt(px, pz) + 1, pz, radius * 0.3, 30, 2);
    }
    this.cameraFollow.addTrauma(n.trauma);
    this.sfx.play('nuke');
    this.banner.show('☢️ 核彈爆炸！', [`炸掉 ${houses} 棟房子、${monsters} 隻魔物、${people} 個人`, '坑洞會一直留到重新載入頁面'], 'red');
  }

  /** 訓練場：走進去開始、走出去結束 */
  _updateTraining(dt) {
    const e = this.training.update(dt, this.player);
    if (e === 'start') {
      this.banner.show('訓練開始！', ['哥布林機器人會一波一波出現：打你不會痛，也沒有經驗和金幣', '按「結束訓練」或走出訓練場就結束']);
      this.sfx.play('whistle');
    } else if (e === 'stop') this._trainingSummary();
  }

  stopTraining() {
    if (!this.training.active) return;
    this.training.stop(true);
    this._trainingSummary();
  }

  _trainingSummary() {
    this.banner.show('訓練結束', [`撐了 ${this.training.wave} 波、打倒 ${this.training.defeated} 隻機器人`]);
    this.sfx.play('victory');
  }

  /** 不管狀態直接下車（倒下時） */
  toggleCarForce() {
    const pos = this.vehicles.exit();
    if (pos) this.player.placeAt(pos.x, pos.z, this.player.yaw);
    this.player.object.visible = true;
  }

  /** 上車（搶車不算犯罪：原本的司機被趕下來逃跑）／下車 */
  toggleCar() {
    if (this.paused || this.death || this.player.dead) return;
    const v = this.vehicles;
    if (v.driving) {
      const pos = v.exit();
      this.player.placeAt(pos.x, pos.z, this.player.yaw);
      this.player.prevPosition.copy(this.player.position);
      this.player.velocity.set(0, 0, 0);
      this.player.object.visible = true;
      this.sfx.play('door');
      return;
    }
    const car = v.nearestCar();
    if (!car) return;
    const evicted = v.enter(car);
    if (evicted) {
      // 原本的司機被趕下車：路人尖叫逃跑；警察下車（通緝中就追你）
      const side = config.vehicles.car.width / 2 + 1;
      const x = car.position.x - Math.cos(car.heading) * side;
      const z = car.position.z + Math.sin(car.heading) * side;
      this.townsfolk.spawnAt(evicted === 'police' ? 'police' : 'citizen', x, z, { fleeFrom: car.position });
      if (evicted === 'npc') this.sfx.play('scream');
    }
    this.player.object.visible = false;
    this.player.aimTimer = 0;
    this.sfx.play('carStart');
    if (!this._carHintShown) {
      this._carHintShown = true;
      this.banner.show('開車中', ['推搖桿／WASD 的方向就是車子要開的方向', '撞到魔物或人會把他們撞倒；按 F 或按鈕下車']);
    }
  }

  /** 開車撞到：怪物、市民、警察直接倒地（Boss 只受傷、車子停下）。撞到人和砍到人一樣算犯罪 */
  onRunOver(target, vel, car) {
    if (target.townsfolk) {
      this.onTownsfolkHit(target, true);
      this.onTownsfolkKill(target, null, vel);
    } else if (target.isBoss) {
      if (this.playTime - (target._impactAt ?? -Infinity) < config.vehicles.bossImpactCooldown) return;
      target._impactAt = this.playTime;
      const n = new THREE.Vector3(Math.random() - 0.5, 0.8, Math.random() - 0.5).normalize();
      this.combat.damageMonster(target, this.progression.slashStats().damage * config.vehicles.bossImpactDamage, car.position, n);
      car.speed = -car.speed * 0.2; // 撞上大傢伙：彈回來
      this.sfx.play('crash');
      this.cameraFollow.addTrauma(0.5);
      return;
    } else {
      this.knockdowns.add(target.mesh, vel, null);
      this.combat.killOutright(target);
    }
    this.sfx.play('thud');
    this.cameraFollow.addTrauma(0.15);
  }

  /** 警察打魔物：傷害 = 你的斬擊傷害 × brawl.policeDamageRatio；打倒的不給你經驗金幣 */
  policeHitMonster(monster, from) {
    if (!monster.alive || monster.robot) return;
    const dmg = this.progression.slashStats().damage * config.brawl.policeDamageRatio;
    const n = new THREE.Vector3(Math.random() - 0.5, 0.8, Math.random() - 0.5).normalize();
    this.combat.damageMonster(monster, dmg, from, n, { reward: false });
  }

  /**
   * 魔物打市民、警察（EncounterDirector.hurt 分派過來）：傷害依魔物強度；倒下播倒地動作（不算你的犯罪、不掉金幣）。
   * 沒倒下的市民逃跑
   */
  hurtTownsfolk(person, fromX, fromZ) {
    if (!person.alive) return false;
    const dmg = this.progression.difficulty().monsterHp * config.brawl.monsterHitFactor;
    const killed = person.hit(dmg, fromX, fromZ);
    if (killed) {
      const dx = person.position.x - fromX;
      const dz = person.position.z - fromZ;
      const len = Math.hypot(dx, dz) || 1;
      this.townsfolk.remove(person);
      this.knockdowns.add(person.mesh, new THREE.Vector3((dx / len) * 5, 0, (dz / len) * 5), person.anim?.entry.clips.get(config.characterModels.clips.death) ?? null);
    }
    if (this.townsfolk.panic(person.position.x, person.position.z) > 0 || killed) this.sfx.play('scream');
    return true;
  }

  /** 砍到市民或警察：通緝、附近的市民逃跑 */
  onTownsfolkHit(person, killed) {
    const kind = person.role === 'police' ? (killed ? 'killPolice' : 'hitPolice') : killed ? 'killCitizen' : 'hitCitizen';
    const first = !this.wanted.active;
    if (this.wanted.crime(kind)) {
      this.sfx.play('whistle');
      if (first) this.banner.show('被通緝了！', ['警察出動追捕', '躲開警察的視線，通緝就會慢慢降低'], 'red');
    }
    if (this.townsfolk.panic(person.position.x, person.position.z) > 0) this.sfx.play('scream');
  }

  /** 市民或警察被砍倒：切成兩半、掉金幣（不給經驗） */
  onTownsfolkKill(person, plane, impact = null) {
    if (impact) {
      // 被車撞倒：播放倒地動作、飛出去
      this.knockdowns.add(person.mesh, impact, person.anim?.entry.clips.get(config.characterModels.clips.death) ?? null);
    } else if (plane) {
      if (person.anim) this.slices.sliceAnimated(person.anim, person.velocity, plane, person.tint);
      else this.slices.slice(person.body, plane, person.velocity, person.tint);
    }
    this.townsfolk.remove(person);
    const tc = config.townsfolk;
    const [lo, hi] = tc.citizens.goldDrop;
    const gold = person.role === 'police' ? tc.police.goldDrop : lo + Math.floor(Math.random() * (hi - lo + 1));
    if (gold > 0) {
      this.economy.add(gold);
      this.goldPopups.show(person.position.clone().setY(person.position.y + 1.9), gold);
    }
  }

  /** 每步：市民與警察、通緝星數 */
  _updateTownsfolk(dt) {
    const seen = this.townsfolk.fixedUpdate(dt, this.player) || this.vehicles.policeSees(); // 警察或警車看得到你
    const p = this.player.position;
    const change = this.wanted.update(dt, seen && !this.player.dead, this.city.inside(p.x, p.z));
    if (change === 'cleared') {
      this.banner.show('通緝解除', ['警察不再追你了']);
      this.sfx.play('revive');
    }
  }

  onSlashHit(killed, monster) {
    this.hitStop.trigger();
    if (killed) this.cameraFollow.addTrauma(config.feedback.killTrauma);
    this.sfx.play(killed ? 'slice' : 'hit');
    if (!killed && monster?.isBoss) this.cameraFollow.addTrauma(0.15);
  }

  onDeflect(pos) {
    this.sfx.play('deflect');
    this.dust.burst(pos.x, pos.y, pos.z, 0.2, 6, 0.4);
  }

  /** 砍倒一棵樹：從地圖移除，換成樹樁＋倒下的半截 */
  onTreeCut(entry, plane, matrix) {
    const t = config.trees;
    if (!this.chunks.removeTree(entry)) return;
    const geometry = this.chunks.treeGeometry(entry.kind);
    this.slices.sliceTree(geometry, matrix, plane, this.player.position, (tip) => {
      this.dust.burst(tip.x, tip.y + 0.2, tip.z, 1.2, t.landParticles, 0.9);
      this.sfx.play('timber');
    });
    const { x, y, z } = entry.item;
    this.dust.burst(x, y + 1, z, 0.4, t.chipParticles, 0.5);
    this.hitStop.trigger(t.hitStop);
    this.cameraFollow.addTrauma(t.trauma);
    this.sfx.play('chop');
  }

  /** 砍斷一段圍欄／城牆：要付修繕費 */
  onWallCut(seg) {
    const t = config.trees;
    this.hitStop.trigger(t.hitStop);
    this.cameraFollow.addTrauma(t.trauma);
    this.sfx.play('chop');
    if (seg) this._chargeRepair(seg.ring.kind, new THREE.Vector3(seg.x, seg.y + seg.ring.cfg.height + 0.5, seg.z));
  }

  /**
   * 修繕費：當場扣金幣（浮出紅色的 -N），不夠就記成欠款。
   * 第一次付、或欠款增加時用橫幅提示（有冷卻，連砍時不會一直跳）
   */
  _chargeRepair(kind, pos) {
    const e = this.economy;
    const cost = e.repairCost(kind, this.progression.level);
    if (cost <= 0) return;
    const { owed } = e.charge(cost);
    this.goldPopups.show(pos, -cost);
    const now = this.playTime;
    const quiet = now - (this._repairNoticeAt ?? -Infinity) < config.economy.repairNoticeCooldown;
    if (owed > 0 && !quiet) {
      this._repairNoticeAt = now;
      this.banner.show(`欠下修繕費 ${e.debt} 金幣`, ['之後賺到的金幣會先拿去還'], 'red');
    } else if (!this._repairNoticed) {
      this._repairNoticeAt = now;
      this.banner.show(`修繕費 -${cost} 金幣`, ['砍壞城裡的房屋或城牆要付錢給居民修理']);
    }
    this._repairNoticed = true;
  }

  onBuildingCut(group) {
    if (group) {
      const c = group.bounds.getCenter(new THREE.Vector3());
      c.y = group.bounds.max.y + 0.8;
      this._chargeRepair('building', c);
    }
    const b = config.building;
    this.hitStop.trigger(b.hitStop);
    this.cameraFollow.addTrauma(b.trauma);
    this.sfx.play('crumble');
  }

  onBuildingTooLow() {
    this.sfx.play('dull');
    if (this._tooLowTimer > 0) return;
    this._tooLowTimer = config.building.tooLowCooldown;
    this.banner.show('砍不動！', [`Lv ${config.building.cutMinLevel} 才能斬斷建築`], 'red');
  }

  onKill(monster) {
    if (monster.noReward) return; // 警察打倒的：不給經驗、金幣、懸賞、寶寶成長
    // 訓練場的機器人：只計數，沒有經驗、金幣、懸賞、寶寶成長
    if (monster.robot) return this.training.onRobotKilled();
    this.pets.onKill(monster); // 寶寶附近的擊殺：助攻成長值
    for (const b of this.bounties.onKill(monster)) {
      this.banner.show('懸賞達成！', [this.bounties.title(b), '回市政府領賞']);
      this.sfx.play('levelup');
    }
    if (monster.isBoss) this.director.onBossKilled(monster);
    const gold = this.economy.goldFor(monster, this.progression.level);
    if (gold > 0) {
      this.economy.add(gold);
      this.goldPopups.show(monster.position.clone().setY(monster.position.y + 1.8 * monster.size), gold);
    }
    const gained = this.progression.addXp(monster.xp);
    if (gained > 0) this.onLevelUp(gained);
    if (gained > 0 || monster.isBoss) this.saveNow();
  }

  onLevelUp(gained) {
    const prog = this.progression;
    const p = config.progression;
    const player = this.player;
    player.hp = Math.min(player.maxHp, player.hp + player.maxHp * p.healOnLevelUp);
    this.spawner.shockwave(player.position.x, player.position.z, p.shockwaveRadius, p.shockwaveSpeed);
    this.levelUpFx.play();
    this.cameraFollow.addTrauma(p.trauma);
    this.hud.pulseLevel();
    this.companions.healAll();
    this.sfx.play('levelup');
    this.director.onLevelUp(prog.level);

    // 列出這次升級帶來的斬擊成長
    const before = prog.slashStats(prog.level - gained);
    const after = prog.slashStats(prog.level);
    const lines = [];
    const lenPct = Math.round((after.maxLength / before.maxLength - 1) * 100);
    if (lenPct > 0) lines.push(`斬擊長度 +${lenPct}%`);
    if (after.padding > before.padding) lines.push(`判定粗細 +${after.padding - before.padding}px`);
    if (after.damage > before.damage) lines.push(`傷害 ${fmt(before.damage)} → ${fmt(after.damage)}`);
    if (after.maxTargets > before.maxTargets) lines.push(`連砍 ${before.maxTargets} → ${after.maxTargets} 隻`);
    const diff = prog.difficulty();
    if (prog.level === config.elite.minLevel) lines.push('⚠ 精英怪開始出現');
    else if (diff.eliteChance > 0) lines.push(`精英怪機率 ${Math.round(diff.eliteChance * 100)}%`);
    this.banner.show(`LEVEL UP!  Lv ${prog.level}`, lines);
  }

  /**
   * 每個村莊的醒來地點：有冒險者公會的村莊在公會門口；
   * 其他村莊從村中心往外一圈一圈找空地（不在房子上、在牆內、離商店門口夠遠）
   */
  _findRespawnPoints() {
    const r = config.respawn;
    const doors = this.shops.shops.map((s) => s.door);
    const ok = (x, z, maxR, v) =>
      !this.buildings.isBlocked(x, z, r.clearance) &&
      !inWater(x, z, r.clearance) &&
      Math.hypot(x - v.x, z - v.z) < maxR &&
      doors.every((d) => Math.hypot(x - d.x, z - d.z) > config.shop.triggerRadius + r.shopClearance);
    return config.villageModels.villages.map((v) => {
      if (v.name === this.guild.villageName) {
        return { village: v.name, x: this.guild.respawn.x, z: this.guild.respawn.z, facing: this.guild.facing, place: '冒險者公會' };
      }
      const maxR = v.radius - r.clearance;
      for (let rad = 0; rad < maxR; rad += r.searchStep) {
        const n = rad === 0 ? 1 : r.searchAngles;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const x = v.x + Math.cos(a) * rad;
          const z = v.z + Math.sin(a) * rad;
          if (ok(x, z, maxR, v)) return { village: v.name, x, z, facing: Math.PI, place: null };
        }
      }
      return { village: v.name, x: v.x, z: v.z, facing: Math.PI, place: null };
    });
  }

  /** 離某點最近的村莊的醒來地點 */
  _nearestRespawn(pos) {
    let best = this.respawnPoints[0];
    let bestD = Infinity;
    for (const p of this.respawnPoints) {
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** 倒下：播放倒地動作、畫面漸暗，之後在最近的村莊醒來（等級、經驗、金幣都保留）。 */
  onPlayerDeath() {
    if (this.vehicles.driving) this.toggleCarForce(); // 倒下時先下車
    // 通緝中倒下 = 被逮捕：醒來時付罰款、通緝解除
    this.death = { phase: 'out', t: 0, hadBoss: !!this.spawner.boss, respawn: this._nearestRespawn(this.player.position), busted: this.wanted.active };
    this.player.dead = true;
    this.player.velocity.set(0, 0, 0);
    this.sfx.play('down');
    this.sfx.setDucked(true);
  }

  /** 推進倒下的演出；回傳玩家是否還不能操作 */
  _updateDeath(dt) {
    const d = this.death;
    if (!d) return false;
    const r = config.respawn;
    d.t += dt;
    if (d.phase === 'out' && d.t >= r.fadeOut) {
      this._respawnAt(d.respawn, d.hadBoss);
      if (d.busted) {
        d.fine = this.wanted.bust();
        const pos = this.player.position.clone().setY(this.player.position.y + 2);
        this.economy.charge(d.fine);
        this.goldPopups.show(pos, -d.fine);
      }
      d.phase = 'hold';
      d.t = 0;
    } else if (d.phase === 'hold' && d.t >= r.hold) {
      d.phase = 'in';
      d.t = 0;
      const where = d.respawn.place ? `${d.respawn.village}的${d.respawn.place}` : d.respawn.village;
      if (d.fine !== undefined) {
        this.banner.show('被逮捕了！', [`罰款 ${d.fine} 金幣`, '通緝已解除'], 'red');
        this.sfx.play('busted');
      } else this.banner.show(`在${where}醒來了`, ['等級、經驗與金幣都保留']);
    } else if (d.phase === 'in' && d.t >= r.fadeIn) {
      this.death = null;
      this.sfx.setDucked(this.paused);
      return false;
    }
    return d.phase !== 'in';
  }

  /** 畫面全黑時：回滿血、移到村莊的醒來地點、清場（同伴也一起回來） */
  _respawnAt(point, hadBoss) {
    const player = this.player;
    player.reset();
    player.placeAt(point.x, point.z, point.facing);
    this.buildings.resolveCircle(player.position, config.village.collisionRadius);
    player.prevPosition.copy(player.position);
    this.spawner.clear();
    this.spawner.spawnTimer = config.respawn.safeTime;
    this.projectiles.items.forEach((it) => (it.alive = false));
    this.director.onPlayerDeath(hadBoss);
    this.companions.regroup();
    this.townsfolk.clear(); // 醒來的地方重新生成市民（警察也撤走）
    this.vehicles.clear();
    this.knockdowns.clear();
    if (this.training.active) this.training.stop();
    this.weapons.clear();
    this.pets.setActive(this.pets.active); // 寶寶也一起回來
    this.chunks.update(player.position.x, player.position.z, true);
    player.render(1);
    this.cameraFollow.snap(player.object.position);
    this.saveNow();
  }

  /** 倒下演出的畫面亮度（0 = 正常、1 = 全黑）與文字 */
  _renderFade() {
    const d = this.death;
    if (!d) return this.fade.set(0);
    const r = config.respawn;
    const ease = (t) => t * t * (3 - 2 * t);
    const text = d.busted ? '被逮捕了…' : '你倒下了…';
    if (d.phase === 'out') {
      const t = Math.min(d.t / r.fadeOut, 1);
      this.fade.set(ease(t), t > 0.5 ? text : '');
    } else if (d.phase === 'hold') this.fade.set(1, text);
    else this.fade.set(1 - ease(Math.min(d.t / r.fadeIn, 1)));
  }

  /** 每幀渲染（含插值）。 */
  render(alpha, frameDt) {
    const boss = this.spawner.boss ?? this.spawner.engagedAreaBoss(this.player);
    this.sfx.setMusic(boss ? 'boss' : 'main');
    this.player.render(alpha);
    this.player.animate(this.hitStop.remaining > 0 ? 0 : frameDt);
    this.spawner.render(alpha, this.hitStop.remaining > 0 ? 0 : frameDt);
    this.slices.render(alpha);
    this.buildings.render(alpha);
    this.projectiles.render(alpha);
    this.companions.render(alpha, this.hitStop.remaining > 0 ? 0 : frameDt);
    this.townsfolk.render(alpha, this.hitStop.remaining > 0 ? 0 : frameDt);
    this.weapons.render(alpha, frameDt);
    // 核彈特效：播完就釋放
    for (const nk of [...this.nukes]) {
      nk.fx.update(frameDt);
      if (nk.fx.finished) {
        nk.fx.dispose();
        this.nukes.splice(this.nukes.indexOf(nk), 1);
      }
    }
    this.vehicles.render(alpha, frameDt);
    this.knockdowns.update(this.hitStop.remaining > 0 ? 0 : frameDt);
    this.trainingPanel.update(this.training);
    this.carButton.update(this.death ? null : this.vehicles.driving ? 'exit' : this.vehicles.nearestCar() ? 'enter' : null);
    this.pets.render(alpha, this.hitStop.remaining > 0 ? 0 : frameDt);
    this.shops.render(frameDt);
    this.chapels.render(frameDt);
    this.waterways.update(frameDt);
    this.walls.update(frameDt, [this.player, ...this.companions.alive]); // 開關城門
    this._focus.copy(this.player.object.position);
    this.chunks.update(this._focus.x, this._focus.z);
    this.levelUpFx.update(frameDt, this._focus);
    this.dust.update(this.hitStop.remaining > 0 ? 0 : frameDt);
    this.cameraFollow.update(this._focus, frameDt);
    this.world.follow(this.camera, this._focus);
    this.buildings.updateView?.(this._focus);
    this.camera.updateMatrixWorld();
    this.spawner.markOnScreen(this.camera); // 弓手只在畫面內射箭
    this.townsfolk.markOnScreen(this.camera); // 飛刀警察也一樣

    this.renderer.render(this.scene, this.camera);

    // 判定使用這一幀已更新的矩陣；擊殺產生的切片下一幀出現（倒下中不能斬擊）
    if (this.death || this.vehicles.driving) {
      // 倒下中、開車中：不能斬擊、開槍
      this.slashInput.consumeSegments();
      this.gunInput.consumeTaps();
    } else {
      this.combat.update();
      this.weapons.handleInput(this.gunInput, performance.now() / 1000); // 點擊開槍（同樣用這一幀的矩陣）
    }
    this._renderFade();
    this.trail.render();

    this.goldPopups.update(frameDt, this.camera);
    const shop = this.shops.nearest(this.player.position);
    this.compass.update('shop', shop && { ...shop, label: config.shop.label });
    this.compass.update('city', this.city.guide(this.player.position));
    const chapel = this.chapels.nearest(this.player.position);
    this.compass.update('chapel', chapel && !this.chapels.playerInside ? { ...chapel, label: '教堂' } : null);
    this.party.update([...this.companions.members.values()]);
    this.minimap.update(frameDt, this.player.position, this.player.yaw, this._village, this.spawner.lairs);
    this.fps.tick(frameDt, this.renderer);
    const prog = this.progression;
    this.hud.update({
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      level: prog.level,
      xp: prog.xp,
      xpToNext: prog.xpToNext(),
      maxLevel: prog.isMaxLevel,
      kills: this.combat.kills,
      gold: this.economy.gold,
      debt: this.economy.debt,
      healing: this.chapels.healing,
      hurt: this.player.flashTimer > 0,
      wanted: { stars: this.wanted.stars, max: config.wanted.maxStars, seen: this.wanted.seen, flash: this.wanted.flash > 0 },
    });
    this.bossBar.update(boss ? { name: boss.def.name, hp: boss.hp, maxHp: boss.maxHp } : null);
    this.bountyTracker.update(this.bounties.active.map((b) => ({ title: this.bounties.title(b), progress: this.bounties.progressText(b), done: this.bounties.done(b) })));
    this.weaponBar.update({ current: this.weapons.current, ammo: this.weapons.ammo(), ownsGun: Object.keys(this.weapons.owned).length > 1 });
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, config.render.maxPixelRatio));
    this.renderer.setSize(w, h);
    this.dust.resize(this.renderer, this.camera);
  }
}

function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '');
}
