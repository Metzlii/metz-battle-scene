// ==UserScript==
// @name         Metz Battle Scene
// @namespace    metzlii
// @version      1.0.4
// @description  Turns the battle window into one scene: your party on the left, the monsters on the right, everyone's own avatar and name color, and the numbers in two neat columns. Links with Metz Dungeon Stats for the damage meter.
// @author       Metzli
// @license      MIT
// @homepageURL  https://github.com/Metzlii/metz-battle-scene
// @supportURL   https://github.com/Metzlii/metz-battle-scene/issues
// @match        https://www.milkywayidle.com/*
// @match        https://milkywayidle.com/*
// @match        https://www.milkywayidlecn.com/*
// @match        https://milkywayidlecn.com/*
// @match        https://test.milkywayidle.com/*
// @run-at       document-start
// @grant        unsafeWindow
// @noframes
// ==/UserScript==
// 1.0.4 (2027-01-01): The time in combat is back, next to the party DPS (with Metz Dungeon Stats).
// 1.0.3 (2026-12-31): An enemy that attacks the player with Provoke up shows Provoke for the 6 s its armor and resistances are down.
// 1.0.2 (2026-12-31): The background follows the fight on screen. A solo planet queued in front of the party no longer decides it.
// 1.0.1 (2026-12-31): Mana Spring and Shield Bash show their buff on your side, not as a debuff on the monsters.
// 1.0 (2026-12-30): first release.

/*
 * Reads the game's own battle messages and draws them. It sends nothing to the game, and it changes nothing in it: the
 * game's cards stay on the page, hidden, and a click on a monster clicks the game's own card.
 *
 *   socket    new_battle and battle_updated (battles), init_character_data and actions_updated (which zone)
 *   battle    who acted, who was hit, for how much
 *   scene     plates (the numbers), actors (the characters), effects (two canvases), backdrop
 *   meter     Metz Dungeon Stats' totals when it is installed (window.__mds.scene), else a simple count of its own
 */
(function () {
    "use strict";
    const W = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    const D = document,
        KEY = "metz-battle-scene";
    const warn = (...a) => console.warn("[Metz Battle Scene]", ...a);

    // ---------------------------------------------------------------------------------------------------------------
    // Settings, kept in this browser
    // ---------------------------------------------------------------------------------------------------------------
    const DEFAULTS = {
        on: true,
        motion: "full",
        backdrop: "zone",
        total: true,
        cards: true,
        names: true,
        hpbar: true,
        mpbar: true,
        hp: true,
        mp: true,
        cast: true,
        dmg: true,
        heal: true,
        dps: true,
        buffs: false,
        emblem: true,
        frame: true,
    };
    const cfg = { ...DEFAULTS };
    try {
        Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || "{}"));
    } catch (_e) {
        /* the defaults */
    }
    try {
        if (!localStorage.getItem(KEY) && matchMedia("(prefers-reduced-motion: reduce)").matches) cfg.motion = "off";
    } catch (_e) {
        /* fine */
    }
    const save = () => {
        try {
            localStorage.setItem(KEY, JSON.stringify(cfg));
        } catch (_e) {
            /* fine */
        }
    };

    // ---------------------------------------------------------------------------------------------------------------
    // The game's data (from its client data of 2026-12-13)
    // ability: [target, effect, damage type, combat style, longest buff or debuff in s, its names]
    //   target: s self, a all allies, l the ally lowest on HP, d a dead ally, e one enemy, E every enemy
    // ---------------------------------------------------------------------------------------------------------------
    const ABILITY = {
        aqua_arrow: ["e", "damage", "water", "ranged", 0, []],
        berserk: ["s", "buff", "", "", 20, ["berserk"]],
        cleave: ["E", "damage", "physical", "slash", 0, []],
        crippling_slash: ["E", "damage", "physical", "slash", 12, ["crippling_slash"]],
        critical_aura: ["a", "buff", "", "", 120, ["critical_aura_rate", "critical_aura_damage"]],
        dragonbreath: ["e", "damage", "dragonbreath", "dragonbreath", 0, []],
        elemental_affinity: [
            "s",
            "buff",
            "",
            "",
            20,
            [
                "elemental_affinity_water_amplify",
                "elemental_affinity_nature_amplify",
                "elemental_affinity_fire_amplify",
            ],
        ],
        elusiveness: ["s", "buff", "", "", 20, ["elusiveness"]],
        entangle: ["e", "damage", "nature", "magic", 0, []],
        fierce_aura: ["a", "buff", "", "", 120, ["fierce_aura"]],
        fireball: ["e", "damage", "fire", "magic", 0, []],
        firestorm: ["E", "damage", "fire", "magic", 6, []],
        flame_arrow: ["e", "damage", "fire", "ranged", 0, []],
        flame_blast: ["E", "damage", "fire", "magic", 0, []],
        fracturing_impact: ["E", "damage", "physical", "smash", 12, ["fracturing_impact"]],
        frenzy: ["s", "buff", "", "", 20, ["frenzy"]],
        frost_surge: ["E", "damage", "water", "magic", 9, ["frost_surge"]],
        guardian_aura: [
            "a",
            "buff",
            "",
            "",
            120,
            [
                "guardian_aura_healing_amplify",
                "guardian_aura_evasion",
                "guardian_aura_armor",
                "guardian_aura_water_resistance",
                "guardian_aura_nature_resistance",
                "guardian_aura_fire_resistance",
            ],
        ],
        heal: ["s", "heal", "", "magic", 0, []],
        ice_spear: ["e", "damage", "water", "magic", 8, ["ice_spear"]],
        impale: ["e", "damage", "physical", "stab", 0, []],
        insanity: ["s", "buff", "", "", 12, ["insanity_damage", "insanity_attack_speed", "insanity_cast_speed"]],
        invincible: [
            "s",
            "buff",
            "",
            "",
            12,
            [
                "invincible_armor",
                "invincible_water_resistance",
                "invincible_nature_resistance",
                "invincible_fire_resistance",
                "invincible_tenacity",
            ],
        ],
        life_drain: ["e", "damage", "nature", "magic", 0, []],
        maim: ["e", "damage", "physical", "slash", 12, ["maim"]],
        mana_spring: ["E", "damage", "water", "magic", 10, ["mana_spring"]],
        meteor_shower: ["E", "damage", "physical", "ranged", 0, []],
        minor_heal: ["s", "heal", "", "magic", 0, []],
        mystic_aura: [
            "a",
            "buff",
            "",
            "",
            120,
            ["mystic_aura_water_amplify", "mystic_aura_nature_amplify", "mystic_aura_fire_amplify"],
        ],
        natures_veil: ["E", "damage", "nature", "magic", 0, []],
        penetrating_shot: ["e", "damage", "physical", "ranged", 0, []],
        penetrating_strike: ["e", "damage", "physical", "stab", 0, []],
        pestilent_shot: [
            "e",
            "damage",
            "physical",
            "ranged",
            12,
            [
                "pestilent_shot_armor",
                "pestilent_shot_water_resistance",
                "pestilent_shot_nature_resistance",
                "pestilent_shot_fire_resistance",
            ],
        ],
        poke: ["e", "damage", "physical", "stab", 0, []],
        precision: ["s", "buff", "", "", 20, ["precision"]],
        promote: ["s", "promote", "", "", 0, []],
        provoke: ["s", "buff", "", "", 65, ["provoke", "provoke_expose"]],
        puncture: ["e", "damage", "physical", "stab", 12, ["puncture"]],
        quick_aid: ["l", "heal", "", "magic", 0, []],
        quick_shot: ["e", "damage", "physical", "ranged", 0, []],
        rain_of_arrows: ["E", "damage", "physical", "ranged", 0, []],
        rejuvenate: ["a", "heal", "", "magic", 0, []],
        retribution: ["s", "buff", "", "", 30, ["retribution"]],
        revive: ["d", "revive", "", "magic", 0, []],
        scratch: ["e", "damage", "physical", "slash", 0, []],
        shield_bash: [
            "e",
            "damage",
            "physical",
            "smash",
            10,
            [
                "shield_bash_armor",
                "shield_bash_water_resistance",
                "shield_bash_nature_resistance",
                "shield_bash_fire_resistance",
            ],
        ],
        silencing_shot: ["e", "damage", "physical", "ranged", 0, []],
        smack: ["e", "damage", "physical", "smash", 0, []],
        smoke_burst: ["e", "damage", "fire", "magic", 8, ["smoke_burst_accuracy", "smoke_burst_evasion"]],
        speed_aura: ["a", "buff", "", "", 120, ["speed_aura_attack_speed", "speed_aura_cast_speed"]],
        spike_shell: ["s", "buff", "", "", 30, ["spike_shell_physical_thorns", "spike_shell_elemental_thorns"]],
        steady_shot: ["e", "damage", "physical", "ranged", 0, []],
        stunning_blow: ["e", "damage", "physical", "smash", 0, []],
        sweep: ["E", "damage", "physical", "smash", 0, []],
        taunt: ["s", "buff", "", "", 65, ["taunt"]],
        toughness: [
            "s",
            "buff",
            "",
            "",
            20,
            [
                "toughness_armor",
                "toughness_water_resistance",
                "toughness_nature_resistance",
                "toughness_fire_resistance",
            ],
        ],
        toxic_pollen: [
            "E",
            "damage",
            "nature",
            "magic",
            10,
            [
                "toxic_pollen_armor",
                "toxic_pollen_water_resistance",
                "toxic_pollen_nature_resistance",
                "toxic_pollen_fire_resistance",
            ],
        ],
        vampirism: ["s", "buff", "", "", 20, ["vampirism"]],
        water_strike: ["e", "damage", "water", "magic", 0, []],
    };
    // Two hit the enemy but put their buff on the caster's own side.
    const BUFF_TO = { mana_spring: "a", shield_bash: "s" };
    const ZONE_OF = {
        abyssal_imp: "infernal_abyss",
        alligator: "swamp_planet",
        aqua_planet: "aqua_planet",
        aquahorse: "aqua_planet",
        bear_with_it: "bear_with_it",
        black_bear: "bear_with_it",
        centaur_archer: "jungle_planet",
        chimerical_den: "chimerical_den",
        chronofrost_sorcerer: "sorcerers_tower",
        constellation_temple: "constellation_temple",
        crab: "aqua_planet",
        crystal_colossus: "golem_cave",
        demonic_overlord: "infernal_abyss",
        dragon_planet: "dragon_planet",
        dusk_revenant: "twilight_zone",
        elder_dragon: "dragon_planet",
        elementalist: "sorcerers_tower",
        enchanted_fortress: "enchanted_fortress",
        evergreen_dragon: "dragon_planet",
        eye: "planet_of_the_eyes",
        eyes: "planet_of_the_eyes",
        flame_sorcerer: "sorcerers_tower",
        fly: "smelly_planet",
        frog: "swamp_planet",
        frostfire_dragon: "dragon_planet",
        giant_shoebill: "swamp_planet",
        gobo_boomy: "gobo_planet",
        gobo_chieftain: "gobo_planet",
        gobo_planet: "gobo_planet",
        gobo_shooty: "gobo_planet",
        gobo_slashy: "gobo_planet",
        gobo_smashy: "gobo_planet",
        gobo_stabby: "gobo_planet",
        golem_cave: "golem_cave",
        granite_golem: "golem_cave",
        grizzly_bear: "bear_with_it",
        gummy_bear: "bear_with_it",
        ice_sorcerer: "sorcerers_tower",
        infernal_abyss: "infernal_abyss",
        infernal_warlock: "infernal_abyss",
        jungle_planet: "jungle_planet",
        jungle_sprite: "jungle_planet",
        luna_empress: "jungle_planet",
        magnetic_golem: "golem_cave",
        marine_huntress: "aqua_planet",
        myconid: "jungle_planet",
        nom_nom: "aqua_planet",
        novice_sorcerer: "sorcerers_tower",
        panda: "bear_with_it",
        pirate_cove: "pirate_cove",
        planet_of_the_eyes: "planet_of_the_eyes",
        polar_bear: "bear_with_it",
        porcupine: "smelly_planet",
        rat: "smelly_planet",
        red_panda: "bear_with_it",
        sea_snail: "aqua_planet",
        sinister_circus: "sinister_circus",
        skunk: "smelly_planet",
        sky_dragon: "dragon_planet",
        slimy: "smelly_planet",
        smelly_planet: "smelly_planet",
        snake: "swamp_planet",
        sorcerers_tower: "sorcerers_tower",
        soul_hunter: "infernal_abyss",
        stalactite_golem: "golem_cave",
        swamp_planet: "swamp_planet",
        swampy: "swamp_planet",
        the_watcher: "planet_of_the_eyes",
        treant: "jungle_planet",
        turtle: "aqua_planet",
        twilight_zone: "twilight_zone",
        vampire: "twilight_zone",
        veyes: "planet_of_the_eyes",
        werewolf: "twilight_zone",
        zombie: "twilight_zone",
    };
    const BIG = {
        acrobat: 1.25,
        anchor_shark: 1.29,
        brine_marksman: 1.28,
        butterjerry: 1,
        captain_fishhook: 1.44,
        chronofrost_sorcerer: 1,
        crystal_colossus: 1.01,
        cyclops: 1,
        demonic_overlord: 1.06,
        deranged_jester: 1.5,
        dodocamel: 1.18,
        draco: 1.5,
        dryad: 1,
        dusk_revenant: 1.04,
        elder_dragon: 1.5,
        enchanted_bishop: 1.27,
        enchanted_king: 1.44,
        enchanted_knight: 1.31,
        enchanted_pawn: 1.06,
        enchanted_queen: 1.44,
        enchanted_rook: 1.29,
        evergreen_dragon: 1.3,
        frost_sniper: 1,
        frostfire_dragon: 1.29,
        gemini: 1.44,
        giant_mantis: 1,
        giant_scorpion: 1,
        giant_shoebill: 1,
        gobo_chieftain: 1,
        griffin: 1.44,
        jackalope: 1.12,
        juggler: 1.29,
        leo: 1.46,
        luna_empress: 1,
        magician: 1.28,
        manticore: 1.31,
        marine_huntress: 1,
        mimic: 1,
        orion: 1.5,
        pegasus: 1.44,
        pyre_hunter: 1,
        rabid_rabbit: 1.04,
        red_panda: 1,
        salamander: 1,
        shadow_archer: 1,
        siren: 1,
        sky_dragon: 1.32,
        squawker: 1.07,
        taurus: 1.48,
        the_kraken: 1.49,
        the_watcher: 1,
        tidal_conjuror: 1.25,
        trial_badger: 1.5,
        trial_beetle: 1.5,
        trial_chameleon: 1.5,
        trial_dragonfly: 1.5,
        trial_firefly: 1.5,
        trial_hedgehog: 1.5,
        trial_jellyfish: 1.5,
        trial_wasp: 1.5,
        zombie_bear: 1.17,
    };

    // ---------------------------------------------------------------------------------------------------------------
    // Small helpers
    // ---------------------------------------------------------------------------------------------------------------
    const tail = h =>
        String(h || "")
            .split("/")
            .pop();
    const words = id =>
        tail(id)
            .split("_")
            .map(w => (/^(of|the|with)$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
            .join(" ")
            .replace(/^./, c => c.toUpperCase());
    const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
    const fmt = n => {
        n = num(n);
        return n >= 1e9
            ? (n / 1e9).toFixed(2) + "B"
            : n >= 1e6
              ? (n / 1e6).toFixed(2) + "M"
              : n >= 1e5
                ? Math.round(n / 1e3) + "k"
                : n >= 1e4
                  ? (n / 1e3).toFixed(1) + "k"
                  : Math.round(n).toLocaleString("en-US");
    };
    const el = (tag, cls, html) => {
        const e = D.createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
    };
    const setText = (e, t) => {
        if (e && e.textContent !== t) e.textContent = t;
    };
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const rnd = (a, b) => a + Math.random() * (b - a);
    const esc = s =>
        String(s).replace(
            /[&<>"']/g,
            c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
        );

    // ---------------------------------------------------------------------------------------------------------------
    // Socket: read only
    // ---------------------------------------------------------------------------------------------------------------
    const seen = new WeakSet(),
        attached = new WeakSet();
    const isGame = s => {
        try {
            return !!s && typeof s.url === "string" && /api(?:-test)?\.milkywayidle(?:cn)?\.com\/ws/.test(s.url);
        } catch (_e) {
            return false;
        }
    };
    const WANT = /^\s*\{\s*"type"\s*:\s*"(new_battle|battle_updated|init_character_data|actions_updated)"/;
    function onFrame(data) {
        if (typeof data !== "string" || !WANT.test(data.slice(0, 60))) return;
        try {
            onMessage(JSON.parse(data));
        } catch (error) {
            warn("message", error);
        }
    }
    const onEvent = e => {
        if (!e || seen.has(e)) return;
        seen.add(e);
        try {
            onFrame(e.data);
        } catch (_e) {
            /* quiet */
        }
    };
    function attach(ws) {
        if (attached.has(ws) || !isGame(ws)) return;
        attached.add(ws);
        ws.addEventListener("message", onEvent);
    }
    function hook() {
        try {
            const Original = W.WebSocket;
            W.WebSocket = new Proxy(Original, {
                construct(t, args, nt) {
                    const ws = Reflect.construct(t, args, nt);
                    try {
                        attach(ws);
                    } catch (_e) {
                        /* never in the way */
                    }
                    return ws;
                },
            });
        } catch (error) {
            warn("socket hook", error);
        }
        // The fallback for a socket made before this script ran.
        try {
            const proto = W.MessageEvent.prototype,
                desc = Object.getOwnPropertyDescriptor(proto, "data"),
                get = desc.get;
            Object.defineProperty(proto, "data", {
                ...desc,
                get: function () {
                    const v = get.call(this);
                    try {
                        if (!seen.has(this)) {
                            const s = this.currentTarget || this.target;
                            if (isGame(s)) {
                                seen.add(this);
                                attach(s);
                                onFrame(v);
                            }
                        }
                    } catch (_e) {
                        /* never in the way */
                    }
                    return v;
                },
            });
        } catch (error) {
            warn("message hook", error);
        }
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Which zone. The fight says whether it is a dungeon (waves count from 1) or a planet (always wave 0). The order of
    // the queue does not: a solo planet can stay queued in front of the party's action.
    // ---------------------------------------------------------------------------------------------------------------
    const actions = new Map();
    const DUNGEON = new Set([
        "chimerical_den",
        "sinister_circus",
        "enchanted_fortress",
        "pirate_cove",
        "constellation_temple",
    ]);
    let planet = null,
        dungeon = null; // the first of each in the queue; the last one known when it has left the queue
    function readActions(list, whole) {
        if (!Array.isArray(list)) return;
        if (whole) actions.clear();
        for (const a of list) {
            if (!a) continue;
            if (a.isDone) actions.delete(a.id);
            else actions.set(a.id, a);
        }
        const queued = [...actions.values()]
            .filter(a => /^\/actions\/combat\//.test(a.actionHrid))
            .sort((a, b) => num(a.ordinal) - num(b.ordinal))
            .map(a => tail(a.actionHrid));
        planet = queued.find(z => !DUNGEON.has(z)) || planet;
        dungeon = queued.find(z => DUNGEON.has(z)) || dungeon;
    }
    // A planet's monsters live on that planet only, so they name it. A dungeon borrows monsters from the planets, so
    // there the action does.
    const themeOf = () => {
        if (!B) return "plain";
        if (B.wave > 0) return ZONE_OF[dungeon] || "plain";
        return B.mobs.map(m => ZONE_OF[m.id]).find(Boolean) || ZONE_OF[planet] || "plain";
    };

    // ---------------------------------------------------------------------------------------------------------------
    // Battle
    // ---------------------------------------------------------------------------------------------------------------
    let B = null; // { id, wave, start, party: [unit], mobs: [unit] }
    let gen = 0,
        seq = 0; // gen: one per wave, so a late timer of the last wave does nothing
    const now = () => performance.now();
    const later = (ms, f) => {
        const g = gen;
        return setTimeout(() => {
            if (g === gen)
                try {
                    f();
                } catch (error) {
                    warn("effect", error);
                }
        }, ms);
    };

    function onMessage(m) {
        if (m.type === "init_character_data") {
            readActions(m.characterActions, true);
            return;
        }
        if (m.type === "actions_updated") {
            readActions(m.endCharacterActions, false);
            return;
        }
        if (m.type === "new_battle") {
            newBattle(m);
            return;
        }
        if (m.type === "battle_updated" && B) update(m);
    }

    const styleOf = u => {
        const s = (u.combatDetails || {}).combatStats || {};
        return { style: tail((s.combatStyleHrids || [])[0]), dtype: tail(s.damageType) };
    };
    function fill(u, x) {
        u.hp = num(x.currentHitpoints);
        u.max = num(x.maxHitpoints);
        u.mp = num(x.currentManapoints);
        u.mmax = num(x.maxManapoints);
        u.atk = num(x.attackAttemptCounter);
        u.hits = num(x.damageSplatCounter);
        u.prep = x.isPreparingAutoAttack ? null : tail(x.preparingAbilityHrid) || null;
        u.auto = !!x.isPreparingAutoAttack;
        u.int = num(x.attackOrCastInterval) / 1e6;
        u.stun = !!x.isStunned;
        u.blind = !!x.isBlinded;
        u.hush = !!x.isSilenced;
        u.left = !!x.leftCombat;
        u.respawn = Date.parse(x.respawnTime || "") || 0;
        Object.assign(u, styleOf(x));
        u.shown = u.hp;
        u.shownSeq = ++seq;
        u.dead = u.hp <= 0 || u.left;
    }
    const unit = (side, i, x) => {
        const c = x.character || {},
            u = {
                side,
                i,
                key: side === "party" ? "p" + (c.id != null ? c.id : x.name) : "m" + i,
                id: tail(x.hrid),
                name: x.name || c.name || words(x.hrid),
                color: tail(c.nameColorHrid),
                lane: 0,
                buffs: new Map(),
                up: new Map(),
                dealt: 0,
                taken: 0,
                healed: 0,
                best: 0,
                by: {},
            };
        fill(u, x);
        return u;
    };
    function newBattle(m) {
        const players = (m.players || []).filter(Boolean),
            mobs = (m.monsters || []).filter(Boolean);
        if (!players.length || !mobs.length) return;
        const same = B && B.id === m.battleId && B.wave === num(m.wave) && B.start === m.combatStartTime;
        if (same && B.party.length === players.length && B.mobs.length === mobs.length) {
            // The roster sent again: the same wave, so only the numbers.
            B.party.forEach((u, i) => fill(u, players[i]));
            B.mobs.forEach((u, i) => fill(u, mobs[i]));
            for (const u of units()) {
                bars(u);
                castBar(u);
                deadLook(u);
            }
            return;
        }
        const old = B,
            fresh = !old || old.start !== m.combatStartTime;
        if (fresh) own.reset();
        gen++;
        B = { id: m.battleId, wave: num(m.wave), start: m.combatStartTime, party: [], mobs: [] };
        B.party = players.map((x, i) => {
            const c = x.character || {},
                k = "p" + (c.id != null ? c.id : x.name),
                was = old && old.party.find(u => u.key === k);
            if (!was) return unit("party", i, x);
            was.i = i;
            was.color = tail(c.nameColorHrid);
            fill(was, x);
            return was;
        });
        B.mobs = mobs.map((x, i) => unit("mobs", i, x));
        B.party.forEach((u, i) => readBuffs(u, players[i].combatBuffMap));
        if (old) for (const u of [...old.party, ...old.mobs]) if (!B.party.includes(u)) scene.drop(u);
        scene.wave();
    }
    const units = () => (B ? [...B.party, ...B.mobs] : []);

    // Buffs. A wave's start names every buff on a player with its start and length; a cast after that adds its own.
    // How much of the time each was up is kept, so one that is nearly always on can be left out.
    const BUFF_OF = {};
    for (const [id, a] of Object.entries(ABILITY)) for (const b of a[5]) BUFF_OF[b] = id;
    function putBuff(u, id, until, from, bad, long = ABILITY[id][4]) {
        const t = Date.now(),
            had = u.buffs.get(id),
            r = u.up.get(id) || { first: from, on: 0, end: from };
        const a = Math.max(from, r.end);
        if (until > a) {
            r.on += until - a;
            r.end = until;
        }
        u.up.set(id, r);
        if (until > t && (!had || until > had.until)) u.buffs.set(id, { until, bad, long });
    }
    function readBuffs(u, map) {
        for (const b of Object.values(map || {})) {
            const id = BUFF_OF[tail(b.uniqueHrid)],
                s = Date.parse(b.startTime || ""),
                d = num(b.duration) / 1e6;
            if (id && d > 0 && s > 0) putBuff(u, id, s + d, s, false);
        }
    }
    function liveBuffs(u) {
        const t = Date.now(),
            out = [];
        for (const [id, b] of u.buffs) {
            if (b.until <= t) {
                u.buffs.delete(id);
                continue;
            }
            const r = u.up.get(id),
                span = t - r.first,
                on = r.on - Math.max(0, r.end - t);
            // Nearly always up: a minute or longer by its own length, or 90% of the last stretch of at least 45 s.
            out.push({ id, left: b.until - t, bad: b.bad, always: b.long >= 60 || (span > 45e3 && on / span >= 0.9) });
        }
        return out.sort((a, b) => a.always - b.always || ABILITY[a.id][4] - ABILITY[b.id][4]);
    }

    // One message: what each unit did and what happened to it. A rise of a unit's attack counter is that unit acting,
    // with the action it named BEFORE this message (what it names now is its next).
    function update(m) {
        const acts = { party: [], mobs: [] },
            loss = { party: [], mobs: [] },
            gain = { party: [], mobs: [] };
        for (const side of ["party", "mobs"])
            for (const [i, x] of Object.entries(m[side === "party" ? "pMap" : "mMap"] || {})) {
                const u = B[side][i];
                if (!u || !x) continue;
                const hits = num(x.dmgCounter != null ? x.dmgCounter : u.hits) - u.hits,
                    d = num(x.cHP != null ? x.cHP : u.hp) - u.hp;
                const acted = x.atkCounter != null && num(x.atkCounter) > u.atk;
                const was = { ab: u.prep, stun: u.stun };
                if (acted) acts[side].push({ u, ab: u.prep });
                u.hp += d;
                if (x.mHP != null) u.max = num(x.mHP);
                if (x.cMP != null) u.mp = num(x.cMP);
                if (x.mMP != null) u.mmax = num(x.mMP);
                if (x.atkCounter != null) u.atk = num(x.atkCounter);
                u.hits += hits;
                if (x.int != null) u.int = num(x.int) / 1e6;
                u.prep = tail(x.abilityHrid) || null;
                u.auto = !!x.isAutoAtk;
                u.stun = !!x.isStunned;
                u.blind = !!x.isBlinded;
                u.hush = !!x.isSilenced;
                u.left = !!x.leftCombat;
                if (x.respawnTime) u.respawn = Date.parse(x.respawnTime) || 0;
                const e = {
                    u,
                    n: Math.abs(d),
                    hp: u.hp,
                    seq: ++seq,
                    crit: x.critCounter != null && num(x.critCounter) === num(x.dmgCounter),
                };
                if (d > 0) gain[side].push(e);
                else if (hits > 0 || d < 0) loss[side].push(e);
                if (u.left && !u.dead) {
                    u.dead = true;
                    deadLook(u);
                }
                if (u.hp > 0 && u.dead && !u.left) {
                    u.dead = false;
                    later(60, () => deadLook(u));
                }
                if (acted || was.ab !== u.prep || was.stun !== u.stun || u.hp <= 0) castBar(u);
                bars(u);
            }
        share(acts.party, loss.mobs, gain.party);
        share(acts.mobs, loss.party, gain.mobs);
        for (const { u } of acts.mobs) expose(u, m, loss, acts.party);
    }
    // Provoke's other half: whoever attacks its holder, hit, miss or parried, loses armor and resistances for 6 s. The
    // game sends nothing for it. A parry takes nothing off the parrier: the attacker is hit and the parrier only listed.
    function expose(mob, m, loss, acting) {
        const t = Date.now(),
            parried = !loss.party.length && loss.mobs.some(e => e.u === mob) && !acting.length,
            hit = parried ? Object.keys(m.pMap || {}).map(i => B.party[i]) : loss.party.map(e => e.u);
        const holds = u => u && u.buffs.has("provoke") && u.buffs.get("provoke").until > t;
        if (mob.hp > 0 && hit.some(holds)) putBuff(mob, "provoke", t + 6000, t, true, 6);
    }
    // Who gets which hit when more than one acted in the message: one each to the single-target ones, the rest to the
    // one that hits everybody. Only the drawing and this script's own simple count hang on it.
    function share(acts, losses, gains) {
        const plan = acts.map(a => ({ ...a, info: ABILITY[a.ab] || null, loss: [], gain: [] })),
            left = losses.slice(),
            heals = gains.slice();
        const hitters = plan.filter(p => !p.info || p.info[1] === "damage");
        if (hitters.length === 1) hitters[0].loss = left.splice(0);
        else
            for (const p of hitters) {
                if (!left.length) break;
                if (!p.info || p.info[0] === "e") p.loss.push(left.shift());
            }
        const wide = hitters.find(p => p.info && p.info[0] === "E") || hitters[hitters.length - 1];
        if (left.length && wide) wide.loss.push(...left.splice(0));
        const healer = plan.find(p => p.info && /heal|revive/.test(p.info[1]));
        if (healer) healer.gain = heals.splice(0);
        for (const e of left) {
            own.took(e, e.u.lastBy, e.u.lastAb);
            land(e, null, 0);
        } // damage over time, thorns, a parry
        for (const e of heals) land(e, null, 0, true);
        for (const p of plan) {
            const u = p.u,
                t = Date.now(),
                id = p.ab,
                a = p.info;
            for (const e of p.loss) {
                own.took(e, u, id);
                e.u.lastBy = u;
                e.u.lastAb = id;
            }
            for (const e of p.gain) own.healed(e, u, id);
            const to = a && (BUFF_TO[id] || a[0]);
            if (a && a[4] && a[5].length)
                for (const x of to === "s"
                    ? [u]
                    : to === "a"
                      ? B[u.side].filter(v => !v.dead)
                      : p.loss.filter(e => e.n > 0).map(e => e.u))
                    putBuff(x, id, t + a[4] * 1000, t, a[1] === "damage" && x.side !== u.side);
            scene.act(p);
        }
    }

    // This script's own count, shown when Dungeon Stats is not there.
    const own = {
        t0: Date.now(),
        reset() {
            this.t0 = Date.now();
            if (B) for (const u of B.party) Object.assign(u, { dealt: 0, taken: 0, healed: 0, best: 0, by: {} });
        },
        row(u, id) {
            const k = id || "auto";
            return u.by[k] || (u.by[k] = { n: 0, d: 0, best: 0, h: 0 });
        },
        took(e, by, id) {
            if (e.u.side === "party") {
                e.u.taken += e.n;
                return;
            }
            if (!by || by.side !== "party") return;
            by.dealt += e.n;
            by.best = Math.max(by.best, e.n);
            const r = this.row(by, id);
            r.n++;
            r.d += e.n;
            r.best = Math.max(r.best, e.n);
        },
        healed(e, by, id) {
            if (by.side !== "party") return;
            by.healed += e.n;
            const r = this.row(by, id);
            r.n++;
            r.h += e.n;
            r.best = Math.max(r.best, e.n);
        },
    };
    const stats = () => {
        try {
            const s = W.__mds && W.__mds.scene;
            return s && s.v === 1 ? s : null;
        } catch (_e) {
            return null;
        }
    };
    // { secs, total, by: name -> { dealt, taken, healed } }
    function meter() {
        const s = stats();
        if (s) {
            try {
                const m = s.meter(!!hot);
                if (m) return { ...m, linked: true };
            } catch (error) {
                warn("Dungeon Stats meter", error);
            }
        }
        const by = {};
        let total = 0;
        for (const u of B ? B.party : []) {
            by[u.name] = u;
            total += u.dealt;
        }
        return { secs: Math.max(1, (Date.now() - own.t0) / 1000), total, by, linked: false };
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Page: the stage inside the game's battle area
    // ---------------------------------------------------------------------------------------------------------------
    const CSS = `
[data-mbs-on]>:not(#mbs){display:none!important}
[data-mbs-on]::after{display:none!important}
[data-mbs-on]{min-height:270px!important}
#mbs{--edge:1px 0 #0a0b12,-1px 0 #0a0b12,0 1px #0a0b12,0 -1px #0a0b12,0 0 3px #0a0b12;--hp:#269d86;--mp:#2f7fc0;--cast:#c57a09;--red:#d0333d;--dim:#bcc0d4;--pw:180px;position:relative;contain:layout paint style;flex:1 1 auto;align-self:stretch;min-width:0;min-height:0;border-radius:4px;overflow:hidden;background:#20212f;color:#e7e7ee;isolation:isolate;user-select:none;-webkit-user-select:none;text-align:left;font-size:13px;line-height:1.45;font-variant-numeric:tabular-nums}
#mbs *{box-sizing:border-box}
#mbs :focus-visible{outline:2px solid #77baec;outline-offset:1px}
#mbs .bg{position:absolute;inset:0;width:100%;height:100%;z-index:0}
#mbs .layer{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#mbs .actors{z-index:1}#mbs .over{z-index:2}#mbs .pills{z-index:4;overflow:hidden;contain:strict}
#mbs .unit{position:absolute;width:var(--s);height:var(--s);margin:calc(var(--s)*-.5) 0 0 calc(var(--s)*-.5);pointer-events:auto;transition:opacity .3s}
#mbs .unit{cursor:pointer}
#mbs .unit.down{opacity:.4;filter:grayscale(.8)}
#mbs .shadow{position:absolute;left:18%;right:18%;bottom:-3%;height:12%;border-radius:50%;background:rgba(10,11,18,.45)}
#mbs .body,#mbs .idle{position:absolute;inset:0;transform-origin:50% 95%}
#mbs .art>*{position:absolute!important;inset:0;width:100%!important;height:100%!important;margin:0;padding:0}
#mbs .art :is(svg,img){width:100%;height:100%;display:block}
#mbs:is(.lively,.full) .idle{animation:mbs-breathe 2.6s ease-in-out infinite alternate}
@keyframes mbs-breathe{from{transform:scaleY(1)}to{transform:scaleY(1.025)}}
/* the avatar background a player wears, as the emblem they stand on */
#mbs .emblem{position:absolute;left:-28%;right:-28%;bottom:-74%;aspect-ratio:1;transform:scaleY(.36);pointer-events:none}
#mbs .emblem>div{position:absolute;inset:0;border-radius:50%;background:rgba(20,22,44,.5);overflow:hidden}
#mbs .emblem svg{position:absolute;inset:2%;width:96%;height:96%}
#mbs:is(.lively,.full) .emblem>div{animation:mbs-turn 90s linear infinite}
@keyframes mbs-turn{to{transform:rotate(360deg)}}
#mbs.no-emblem .emblem,#mbs.no-frame .frame{display:none}
/* the numbers: one column a side */
#mbs .col{position:absolute;top:32px;bottom:8px;width:var(--pw);z-index:3;display:flex;flex-direction:column;justify-content:center;gap:var(--gap,8px)}
#mbs .col.party{left:8px}#mbs .col.mobs{right:8px}#mbs.slim :is(.col,.epan,.ext){display:none}#mbs.thin .dpsn i{display:none}
#mbs .plate{position:relative;flex:none;border:0;border-radius:4px;background:rgba(22,23,34,.9);color:inherit;font:inherit;padding:2px 6px 4px;display:flex;flex-direction:column;justify-content:center;gap:2px;text-align:left;width:100%;min-height:22px;margin:0;cursor:pointer}
#mbs .col.party .plate:is(:hover,:focus-visible){background:rgba(44,46,69,.96)}
#mbs .plate.out{opacity:.5}
#mbs .top{display:flex;align-items:center;gap:6px;height:19px;flex:none;font-size:14px;font-weight:600;line-height:19px}
#mbs .nm{position:relative;flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
/* A filter, as a text-shadow would paint over a gradient name. The custom names have a glow of their own, so they are left alone. */
#mbs .nm:not(:has([class*="CharacterName_custom_"])){filter:drop-shadow(0 0 1px #0a0b12) drop-shadow(0 0 1px #0a0b12)}
#mbs .nm :is([class*="CharacterName_characterName__"],[class*="CharacterName_name__"]){font-size:14px;font-weight:600;line-height:19px;max-width:100%}
#mbs .dpsn{position:relative;white-space:nowrap;text-shadow:var(--edge)}#mbs .dpsn i{font-style:normal;font-weight:400;color:var(--dim);font-size:11px;margin-left:2px}
#mbs .bar{position:relative;flex:none;height:14px;border-radius:2px;background:rgba(10,11,18,.75);overflow:hidden;font-size:12px;line-height:14px;font-weight:600;color:#fff;text-align:center}
#mbs .bar>b{position:absolute;inset:0;transform-origin:0 50%;transition:transform .25s ease-out}
#mbs .hp>b{background:var(--hp)}#mbs .mp>b{background:var(--mp)}#mbs .cast>b{background:var(--cast);transition:none;transform:scaleX(0)}
#mbs .bar span{position:relative;text-shadow:var(--edge);white-space:nowrap}
#mbs .cast{display:flex;gap:4px;padding:0 4px;text-align:left}#mbs .cast svg{position:relative;width:13px;height:13px;flex:none}
#mbs .cast.held>b{background:#686a78}
#mbs.no-hp .hp span,#mbs.no-mp .mp span,#mbs.no-cast .cast,#mbs.no-dps .dpsn,#mbs.no-buffs .buffs,#mbs.no-total .total,#mbs.no-hpbar.no-hp .hp,#mbs.no-mpbar.no-mp .mp,#mbs.no-hpbar .hp>b,#mbs.no-mpbar .mp>b,#mbs.no-mpbar .col.c2 .mp,#mbs.no-names .nm,#mbs.no-names .mobs .top,#mbs.no-names.no-dps .top,#mbs.no-names.no-hpbar.no-hp.no-cast .mobs .plate{display:none}
/* values without their bar are plain text */
#mbs.no-hpbar .hp,#mbs.no-mpbar .mp{background:none}
#mbs.no-names .dpsn{margin-left:auto}
/* text alone: one see-through panel a side, with the rows close together */
#mbs .col.list{display:grid;grid-template-columns:1fr auto auto auto;bottom:auto;padding:3px 0;width:auto;min-width:var(--pw);max-width:45%;border-radius:4px;background:rgba(22,23,34,.6)}#mbs .col.mobs.list,#mbs.no-dps .col.party.list{min-width:0}
#mbs .col.list .plate{display:grid;grid-template-columns:subgrid;grid-column:1/-1;align-items:center;gap:0;background:none;padding:1px 6px;min-height:0}
#mbs .col.list .top{display:contents}#mbs .col.list .nm{grid-area:1/1}#mbs .col.list .hp{grid-area:1/2}#mbs .col.list .mp{grid-area:1/3}#mbs .col.list .dpsn{grid-area:1/4;text-align:right}
#mbs .col.list .nm~.dpsn,#mbs .col.list .bar{padding-left:12px}#mbs .col.list .plate .bar{height:19px;line-height:19px;font-size:13px;text-align:right}#mbs .col.list .hp span{color:#8fe0cf}#mbs .col.list .mp span{color:#9cc9f0}#mbs .col.list .frame{display:none}
#mbs .col.party.list .plate:is(:hover,:focus-visible){background:rgba(84,88,130,.45)}#mbs[data-open] .col.party.list{background:none}
#mbs.no-hp .col .plate .hp,#mbs.no-mp .col .plate .mp{height:7px}
/* less room (the chat takes most of the window, or many units): the bars give way before the names do */
#mbs .col.c1 .top{height:16px;line-height:16px}#mbs .col.c1 .bar{height:13px;line-height:13px}#mbs .col.c1 .plate{padding:1px 6px 3px;gap:1px}
#mbs .col.c2 .plate .mp{height:4px}#mbs .col.c2 .mp span{display:none}
#mbs .col.c3 .cast{height:4px}#mbs .col.c3 .cast :is(span,svg){display:none}
#mbs .frame{position:absolute;inset:-4px;border:14px solid transparent;pointer-events:none}
#mbs .buffs{position:absolute;top:0;bottom:0;left:calc(100% + 5px);display:flex;flex-direction:column;justify-content:center;gap:2px}
#mbs .col.mobs .buffs{left:auto;right:calc(100% + 5px)}
/* the open meter takes their place; beside a list they lie in a row */
#mbs[data-open] .col.party .buffs{display:none}
#mbs .col.list .buffs{flex-direction:row;align-items:center;justify-content:flex-start}#mbs .col.mobs.list .buffs{flex-direction:row-reverse}
#mbs .buffs{cursor:default}#mbs .buff{position:relative;width:18px;height:18px;border-radius:3px;background:rgba(22,23,34,.85)}#mbs .buff.bad{box-shadow:inset 0 0 0 1px #d95c64}
#mbs .buff svg{width:18px;height:18px;display:block}#mbs .buff em{position:absolute;right:-1px;bottom:-3px;font:500 9px/10px inherit;font-size:9px;line-height:10px;font-style:normal;background:rgba(10,11,18,.85);padding:0 2px;border-radius:2px}
/* the meter: slides out of the party's column */
#mbs .ext{position:absolute;z-index:5;inset:0;pointer-events:none;visibility:hidden;opacity:0;transform:translateX(-14px);transition:opacity .14s,transform .14s,visibility .14s}
#mbs .ext.on{visibility:visible;opacity:1;transform:none}
/* Open, the meter is one panel: under the plates and the rows, over the fight, its column lines unbroken from top to bottom. */
#mbs .epan{position:absolute;z-index:5;left:2px;display:none;background:rgba(27,28,42,.97);border-radius:6px;box-shadow:0 2px 10px rgba(10,10,20,.45);pointer-events:none;animation:mbs-in .14s}#mbs .epan.on{display:grid}
@keyframes mbs-in{from{opacity:0}}
#mbs .epan span{border-left:1px solid rgba(230,239,243,.09)}
#mbs .erow{display:grid;font-size:13px;font-weight:500;color:#f3f4f8;text-align:center;position:absolute;left:calc(16px + var(--pw))/* 8 px clear of the plate: its border stands out 4 */}
#mbs .erow span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* a faint line half way to the next row */
#mbs .erow:not(.ehead,:last-child)::after{content:"";position:absolute;left:calc(var(--pw)*-1 - 8px);right:0;bottom:calc(var(--gap)*-.5);border-bottom:1px solid rgba(230,239,243,.09)}
#mbs .erow.hot{background:rgba(160,180,230,.1)}
#mbs[data-open] :is(.hud,.col.party){z-index:5}#mbs[data-open] .total :is(button,i){display:none}
#mbs .ehead{font-size:11px;color:var(--dim);height:22px;line-height:11px}#mbs .ehead span{display:grid;place-content:center;white-space:normal;padding:0 3px}
#mbs .hud{position:absolute;z-index:3;left:8px;right:8px;top:4px;height:24px;pointer-events:none}
#mbs .hud>*{pointer-events:auto;position:absolute;top:0;height:22px;line-height:22px;border-radius:4px;background:rgba(22,23,34,.8);white-space:nowrap}
#mbs .total{left:0;display:flex;gap:5px;padding:0 6px}#mbs .total b{font-weight:500}#mbs .total small{color:var(--dim);font-size:11px}#mbs .total i{font-style:normal}#mbs .secs::before{content:"· "}
#mbs .total button{border:0;background:none;color:#a9e9f1;font:inherit;font-size:11px;padding:0 3px;cursor:pointer;border-radius:3px}#mbs .total button:hover{background:rgba(230,239,243,.12)}
#mbs .gear{right:0;width:24px;border:0;padding:2px;cursor:pointer;color:#a9b6ed}#mbs .gear svg{width:18px;height:18px;display:block;margin:auto}
#mbs .pill{position:absolute;min-width:32px;height:21px;margin:-10px 0 0 -16px;padding:0 6px;border-radius:11px;font-size:13px;font-weight:500;line-height:21px;text-align:center;color:#fff}
#mbs .pill.hit{background:var(--red)}#mbs .pill.crit{background:var(--red);box-shadow:0 0 0 2px #faa21e;font-size:15px}#mbs .pill.miss{background:#686a78}#mbs .pill.cure{background:#1f8571}
#mbs .shot{position:absolute;width:0;height:0}#mbs .shot svg{position:absolute;overflow:visible}
#mbs .tip{position:absolute;z-index:6;background:rgba(32,33,47,.98);border-radius:4px;padding:7px 10px;font-size:12px;min-width:150px;box-shadow:0 0 0 1px #454771;pointer-events:none}
#mbs .tip h4{margin:0 0 3px;font-size:13px;font-weight:500}#mbs .tip div{display:flex;justify-content:space-between;gap:16px}#mbs .tip div span:first-child{color:var(--dim)}
#mbs .set{position:absolute;z-index:7;right:8px;top:30px;max-width:min(430px,calc(100% - 16px));max-height:calc(100% - 38px);overflow:auto;background:rgba(32,33,47,.98);border-radius:4px;box-shadow:0 0 0 1px #454771;padding:10px 12px;display:grid;gap:8px}
#mbs [hidden]{display:none!important}
#mbs .line{display:flex;flex-wrap:wrap;gap:5px;align-items:center}#mbs .line>span{width:100%;color:var(--dim);font-size:12px;line-height:1.2}
#mbs .opt{border:0;border-radius:4px;background:#2c2e45;color:inherit;padding:3px 9px;cursor:pointer;font:inherit;font-size:12px;font-weight:500}#mbs .opt:hover{background:#454771}#mbs .opt[aria-pressed=true]{background:#4357af;color:#fff}
#mbs-back{position:absolute;right:6px;top:6px;z-index:3;border:0;border-radius:4px;background:#2c2e45;color:#e7e7ee;font:500 12px/1.4 inherit;font-size:12px;padding:3px 9px;cursor:pointer}#mbs-back:hover{background:#454771}
#mbs-pop{position:fixed;inset:0;z-index:300;display:flex;align-items:center;justify-content:center;background:rgba(10,11,18,.6);color:#e7e7ee;font-variant-numeric:tabular-nums;font-size:13px}
#mbs-pop>div{width:min(540px,calc(100vw - 32px));max-height:80vh;overflow:auto;border-radius:8px;background:#20212f;padding:12px 16px;text-align:left}
#mbs-pop header{display:flex;gap:10px;align-items:baseline;margin-bottom:8px}#mbs-pop strong{font-size:16px;font-weight:500}#mbs-pop small{color:#a9acc4;flex:1}
#mbs-pop button{border:0;background:#2c2e45;color:inherit;border-radius:4px;padding:3px 10px;cursor:pointer;font:inherit}
#mbs-pop table{width:100%;border-collapse:collapse}#mbs-pop :is(th,td){padding:4px 6px;text-align:right}#mbs-pop th{font-size:12px;font-weight:500;color:#a9acc4}#mbs-pop td{border-top:1px solid #323450}#mbs-pop :is(th,td):first-child{text-align:left}#mbs-pop td svg{width:18px;height:18px;vertical-align:-4px;margin-right:6px}`;

    const q = {}; // the stage's parts
    let stage = null,
        area = null,
        SW = 0,
        SH = 0;
    const partOf = side => q[side];

    // The game's own sprite sheets, by the addresses its page uses (they carry a hash that changes with an update).
    const sheets = {};
    function sheet(name) {
        if (sheets[name]) return sheets[name];
        const re = new RegExp(`/${name}(?:_sprite)?\\.[^/#]*svg`);
        for (const u of D.querySelectorAll(`use[href*="/${name}"]`)) {
            const h = u.getAttribute("href");
            if (re.test(h)) return (sheets[name] = h.split("#")[0]);
        }
        try {
            const r = performance.getEntriesByType("resource").find(e => re.test(e.name));
            if (r) return (sheets[name] = new URL(r.name).pathname);
        } catch (_e) {
            /* not loaded yet */
        }
        return null;
    }
    const icon = (name, id) => {
        const s = sheet(name);
        return s ? `<svg viewBox="0 0 100 100" aria-hidden="true"><use href="${esc(s)}#${esc(id)}"/></svg>` : "";
    };
    const abilityIcon = id => (id ? icon("abilities", id) : "");

    // The game's card of a unit: the avatar, the name and the action's name in the player's language are read off it.
    function cardOf(u) {
        const box =
            area && area.querySelector(`[class*="BattlePanel_${u.side === "party" ? "players" : "monsters"}Area__"]`);
        if (!box) return null;
        return box.querySelectorAll('[class*="CombatUnit_combatUnit__"]')[u.i] || null;
    }

    // A player's name in their own color: the game's class for it, found once in its stylesheets.
    let nameCls = null;
    function nameClasses() {
        if (nameCls) return nameCls;
        const m = {},
            re = /\.(CharacterName_([A-Za-z0-9_]+?)__[A-Za-z0-9_-]{5})(?![A-Za-z0-9_-])/g;
        const walk = rules => {
            for (const r of rules) {
                if (r.selectorText) {
                    if (r.selectorText.includes("CharacterName_"))
                        for (const x of r.selectorText.matchAll(re)) m[x[2]] = x[1];
                } else if (r.cssRules) walk(r.cssRules);
            }
        };
        for (const s of D.styleSheets) {
            try {
                walk(s.cssRules);
            } catch (_e) {
                /* another site's sheet */
            }
        }
        if (m.name) nameCls = m;
        return m;
    }
    function paintName(u) {
        const box = u.q.nm,
            c = nameClasses(),
            card = cardOf(u),
            t = u.side === "mobs" && card && card.querySelector('[class*="CombatUnit_name__"]');
        if (t && t.textContent) u.name = t.textContent;
        const k = `${u.name}|${u.color}|${!!c.name}`;
        if (u.nameKey === k) return;
        u.nameKey = k;
        if (u.side === "party" && c.name && c[u.color])
            box.innerHTML = `<div class="${c.characterName || ""}"><div class="${c.name} ${c[u.color]}" data-name="${esc(u.name)}" translate="no"><span>${esc(u.name)}</span></div></div>`;
        else box.innerHTML = `<span${u.side === "party" ? ' translate="no"' : ""}>${esc(u.name)}</span>`;
    }

    // An avatar border as a plate's frame: the border's drawing cut in nine, corners kept, sides repeated.
    const files = {};
    const file = url =>
        files[url] ||
        (files[url] = fetch(url)
            .then(r => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
            .catch(error => {
                delete files[url];
                throw error;
            }));
    const frames = {};
    function frameOf(href) {
        return (
            frames[href] ||
            (frames[href] = file(href.split("#")[0])
                .then(text => {
                    const doc = new DOMParser().parseFromString(text, "image/svg+xml"),
                        s = doc.getElementById(href.split("#")[1]);
                    if (!s) throw new Error("no such border");
                    const vb = (s.getAttribute("viewBox") || "0 0 130 130").split(/[\s,]+/).map(Number),
                        ser = new XMLSerializer();
                    const inner = [...s.childNodes].map(n => ser.serializeToString(n)).join("");
                    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${vb[2]}" height="${vb[3]}" viewBox="${vb.join(" ")}" fill="none">${inner}</svg>`;
                    return `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27").replace(/\(/g, "%28").replace(/\)/g, "%29")}") ${Math.round(vb[2] * 0.23)} / 14px round`;
                })
                .catch(error => {
                    delete frames[href];
                    warn("border", error);
                    return null;
                }))
        );
    }

    // What a unit looks like, taken from its card. The card may come a moment after the battle message, so it is asked
    // for again; what is on it is copied as it is, so a custom avatar needs nothing special.
    function dress(u, tries = 0) {
        if (!u.el || !stage) return;
        const card = cardOf(u),
            src = card && card.querySelector('[class*="CombatUnit_unitIconContainer__"]');
        const right = src && src.innerHTML && (u.side === "party" || !u.id || src.innerHTML.includes(u.id));
        if (!right) {
            if (tries < 30)
                setTimeout(() => {
                    if (u.el && u.el.isConnected) dress(u, tries + 1);
                }, 60);
            return;
        }
        paintName(u);
        const layer = n => src.querySelector(`[class*="FullAvatar_${n}__"]`),
            hrefIn = n => {
                const x = n && n.querySelector("use");
                return x ? x.getAttribute("href") || x.getAttribute("xlink:href") : null;
            };
        const nodes =
            u.side === "party" && layer("fullAvatar")
                ? ["avatar", "avatarOutfit"].map(layer).filter(Boolean)
                : [...src.children];
        const bg = hrefIn(layer("avatarBackground")),
            bd = hrefIn(layer("avatarBorder")),
            key = nodes.map(n => n.innerHTML).join() + bg + bd;
        if (key === u.look) return;
        u.look = key;
        u.art.replaceChildren(
            ...nodes.map(n => {
                const c = el("div");
                for (const k of n.tagName.toLowerCase() === "svg" || n.tagName === "IMG" ? [n] : n.childNodes)
                    c.append(k.cloneNode(true));
                return c;
            }),
        );
        let e = u.el.querySelector(".emblem");
        if (e) e.remove();
        if (bg) {
            e = el(
                "div",
                "emblem",
                `<div><svg viewBox="0 0 130 130" aria-hidden="true"><use href="${esc(bg)}"/></svg></div>`,
            );
            u.el.prepend(e);
        }
        const f = u.plate.querySelector(".frame");
        if (f) f.remove();
        if (bd)
            frameOf(bd).then(v => {
                if (!v || u.look !== key || !u.plate) return;
                const x = el("div", "frame");
                x.style.borderImage = v;
                u.plate.append(x);
            });
    }

    function make(u) {
        u.el = el(
            "div",
            "unit " + u.side,
            '<div class="shadow"></div><div class="body"><div class="idle art"></div></div>',
        );
        u.body = u.el.querySelector(".body");
        u.art = u.el.querySelector(".art");
        u.art.style.animationDelay = `${-u.i * 0.7}s`;
        u.plate = el(
            u.side === "party" ? "button" : "div",
            "plate",
            `<div class="top"><div class="nm"></div>${u.side === "party" ? '<div class="dpsn"></div>' : ""}</div><div class="bar hp"><b></b><span></span></div>${u.mmax > 0 && u.side === "party" ? '<div class="bar mp"><b></b><span></span></div>' : ""}<div class="bar cast"><b></b><span></span></div><div class="buffs"></div>`,
        );
        if (u.side === "party") u.plate.type = "button";
        const f = s => u.plate.querySelector(s);
        u.q = {
            nm: f(".nm"),
            hp: f(".hp b"),
            hpt: f(".hp span"),
            mp: f(".mp b"),
            mpt: f(".mp span"),
            cast: f(".cast"),
            fill: f(".cast b"),
            ct: f(".cast span"),
            dps: f(".dpsn"),
            buffs: f(".buffs"),
        };
        u.look = u.nameKey = null;
        u.el.addEventListener("pointerenter", () => tip(u));
        u.el.addEventListener("pointerleave", () => tip(null));
        // The game's own window about a unit: its card is clicked, once, for the player's click.
        const view = () => {
            const c = cardOf(u);
            if (c) c.click();
        };
        u.el.addEventListener("click", view);
        if (u.side === "party")
            u.plate.addEventListener("click", e => {
                if (!e.target.closest(".buffs")) details(u);
            });
        else {
            u.plate.addEventListener("click", view);
            u.plate.addEventListener("pointerenter", () => tip(u));
            u.plate.addEventListener("pointerleave", () => tip(null));
        }
        q.actors.append(u.el);
        paintName(u);
        bars(u);
        castBar(u);
        deadLook(u);
        dress(u);
    }
    function bars(u) {
        if (!u.q) return;
        u.q.hp.style.transform = `scaleX(${u.max > 0 ? clamp(u.shown / u.max, 0, 1) : 0})`;
        setText(u.q.hpt, `${fmt(Math.max(0, u.shown))} / ${fmt(u.max)}`);
        if (u.q.mp) {
            u.q.mp.style.transform = `scaleX(${u.mmax > 0 ? clamp(u.mp / u.mmax, 0, 1) : 0})`;
            setText(u.q.mpt, `${fmt(u.mp)} / ${fmt(u.mmax)}`);
        }
    }
    // The action a unit is getting ready, over the time the game gives it. Its name comes off the card, kept per action.
    const said = {};
    function castBar(u) {
        if (!u.q) return;
        if (u.ca) {
            u.ca.cancel();
            u.ca = null;
        }
        clearTimeout(u.ct);
        const id = u.prep,
            busy = !u.dead && u.hp > 0 && (id || u.auto) && !u.stun,
            held = u.stun ? "Stunned" : "";
        u.q.cast.classList.toggle("held", !!held);
        const old = u.q.cast.querySelector("svg"),
            ic = busy && id ? abilityIcon(id) : "";
        if (u.castIcon !== ic) {
            if (old) old.remove();
            if (ic) u.q.fill.insertAdjacentHTML("afterend", ic);
            u.castIcon = ic;
        }
        if (!busy) {
            setText(u.q.ct, held);
            return;
        }
        const k = id || "auto";
        setText(u.q.ct, said[k] || (id ? words(id) : "Auto Attack"));
        u.ct = setTimeout(() => {
            const c = cardOf(u),
                t = c && c.querySelector('[class*="CombatUnit_attackBar"]');
            const s = t && t.textContent.trim();
            if (s && said[k] !== s && (u.prep || "auto") === k) {
                said[k] = s;
                setText(u.q.ct, s);
            }
        }, 150);
        if (cfg.cast && u.int > 0 && !D.hidden)
            u.ca = u.q.fill.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
                duration: u.int,
                fill: "forwards",
            });
    }
    function deadLook(u) {
        if (!u.el) return;
        const down = u.dead || u.hp <= 0 || u.left;
        u.plate.classList.toggle("out", down);
        if (u.side === "party") u.el.classList.toggle("down", down);
        else u.el.style.opacity = down ? "0" : "";
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Where everyone stands. Everything follows the height the game gives the battle area.
    // ---------------------------------------------------------------------------------------------------------------
    function layout() {
        if (!stage || !B) return;
        SW = stage.clientWidth;
        SH = stage.clientHeight;
        if (!SW || !SH) return;
        // The backdrop keeps its full height and shows as much land as the window is wide (up to three pictures of it). Where
        // two pictures meet falls on a whole pixel, or a hairline would show there.
        const px = W.devicePixelRatio || 1,
            wide = Math.round(Math.max((1000 * SH) / 420, SW / 2.99) * px) / px,
            k0 = Math.round(((SW - wide) / 2) * px) / px,
            s0 = wide / 1000,
            vh = SH / s0;
        q.bg.setAttribute("viewBox", `${-k0 / s0} ${Math.max(0, 420 - vh) * 0.35} ${SW / s0} ${vh}`);
        // Everyone stands on the floor, on one formation of five spots, the same for the two sides: three behind, two in front,
        // from just below the backdrop's horizon to the front edge. The far ones are a little smaller.
        const horizon = (128 - Math.max(0, 420 - vh) * 0.35) * s0,
            tall = clamp(74 + (SW - 700) * 0.18, 74, 104),
            unit = clamp(((SH - 40) / 5) * 1.22, 46, tall);
        const back = horizon + unit * 0.58,
            front = SH - unit * 0.3 - 4;
        // Both lines lean about 35 degrees the same way, so nobody stands straight behind another.
        const lean = Math.min((front - back) * 0.7, SW * 0.11);
        // Each side has its half of the floor, up to a strip along the center line that neither crosses. The cards get what the
        // formation leaves of it, and go when that is too narrow to read. By the window alone, so they hold still between waves.
        const half = SW / 2 - (SW * 0.036 + Math.max(0, SW - 1300) * 0.15),
            stepFor = w => clamp((SW / 2 - w - 60) * 0.4, unit * 0.7, unit * 1.35);
        const full = clamp(SW * 0.14, 122, 158),
            left = half - 14 - (stepFor(full) + lean * 0.75 + unit),
            slim =
                left < 100 || !cfg.cards || !["names", "hpbar", "mpbar", "cast", "dps", "hp", "mp"].some(k => cfg[k]),
            pw = slim ? 0 : Math.round(Math.min(full, left)),
            step = stepFor(slim ? 0 : full);
        stage.classList.toggle("slim", slim);
        stage.classList.toggle("thin", pw < 122);
        stage.style.setProperty("--pw", pw + "px");
        for (const side of ["party", "mobs"]) {
            // The fullest plates that leave the borders (4 px out on each side) clear of each other.
            const L = B[side],
                col = partOf(side),
                room = SH - 40,
                gaps = Math.max(1, L.length - 1);
            let sum = 0;
            // No bar on this side's cards (the monsters have no MP bar): a list of text.
            const list = !cfg.hpbar && !cfg.cast && (side === "mobs" ? cfg.names || cfg.hp : !cfg.mpbar);
            col.classList.toggle("list", list);
            for (let step = 0; step < 4; step++) {
                for (const n of [1, 2, 3]) col.classList.toggle("c" + n, step >= n);
                sum = L.reduce((a, u) => a + u.plate.offsetHeight, 0);
                if (list || sum + 12 * gaps <= room) break;
            }
            col.style.setProperty("--gap", list ? "0px" : `${Math.floor(clamp((room - sum) / gaps, 3, 16))}px`);
        }
        for (const side of ["party", "mobs"]) {
            const L = B[side],
                n = L.length,
                spots = SPOTS[n],
                big = clamp(((SH - 40) / Math.max(n, 3)) * 1.22, unit, Math.min(tall, unit * 1.2));
            // Two large ones in front stand further apart, so the near one does not hide the far one.
            const large = u => (side === "mobs" && BIG[u.id]) || 1,
                pair = spots && n > 1 ? [1, 3].map(k => large(L[spots.indexOf(k)])) : [1, 1],
                apart = clamp(((pair[0] + pair[1]) / 2 - 1) * 0.45, 0, 0.17);
            // A boss on its own has the side to itself: it towers over the party, a step further back to leave room between.
            const lone = side === "mobs" && n === 1 && BIG[L[0].id];
            L.forEach((u, i) => {
                const k = spots ? spots[i] : i,
                    t = spots ? k / 4 + (n > 1 && k % 2 ? (k - 2) * apart : 0) + (lone ? 0.14 : 0) : i / (n - 1);
                let size = Math.round(big * (0.9 + 0.12 * t) * large(u));
                if (lone)
                    size = Math.round(
                        Math.min(size * 1.55, (back + (front - back) * t - 6) / 0.96, (SW / 2 - pw) * 0.62),
                    );
                u.off =
                    (lone ? step * 0.7 : n === 1 || k % 2 ? step : 0) + (0.5 - t) * (side === "party" ? lean : -lean);
                // The pair in front is a turn of the line, not a slide: nearer the viewer for the party, further for the monsters. Without
                // it, each stands much closer to one neighbor than to the other. Seen from above and on screen, a tenth evens out both.
                u.s = size;
                u.feet =
                    back + (front - back) * clamp(t + (n > 2 && k % 2 ? (side === "party" ? 0.1 : -0.1) : 0), 0, 1);
            });
            // From the cards' edge (0) to the center strip (floor): a side too wide for it closes ranks, and only then shrinks; then it moves clear of both.
            const floor = half - pw - (slim ? 8 : 14),
                edge = k => Math.max(...L.map(u => k * u.off + u.s / 2));
            for (let i = 0; i < 16 && n && edge(1) + edge(-1) > floor; i++) for (const u of L) u.off *= 0.95;
            for (let i = 0; i < 12 && n && edge(1) + edge(-1) > floor; i++)
                for (const u of L) u.s = Math.round(u.s * 0.95);
            const at = n
                ? Math.max(Math.min(floor - (step + lean / 4 + unit / 2), floor - edge(1)), edge(-1)) +
                  pw +
                  (slim ? 8 : 14)
                : 0;
            L.forEach((u, i) => {
                u.x = side === "party" ? at + u.off : SW - at - u.off;
                u.y = u.feet - u.s * 0.46;
                u.el.style.left = `${u.x}px`;
                u.el.style.top = `${u.y}px`;
                u.el.style.setProperty("--s", `${u.s}px`);
                u.el.style.zIndex = 10 + i;
            });
        }
        extDraw();
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Meter, tooltip, details
    // ---------------------------------------------------------------------------------------------------------------
    // Which of the five spots a group fills (even: behind, odd: in front), balanced top to bottom whatever its size.
    const SPOTS = { 1: [2], 2: [1, 3], 3: [1, 2, 3], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4] };
    // The slide-out's columns: Dungeon Stats' own choice and order (its Settings, or a header dragged in its Damage tab).
    // DPS is left out while the plates show it. Without Dungeon Stats, these four.
    const HEAD = [
        ["dealt", "Damage"],
        ["share", "Share"],
        ["taken", "Taken"],
        ["healed", "Healed"],
    ].map(([k, label]) => ({ k, label }));
    const columns = () => (last && last.cols ? last.cols.filter(c => c.k !== "dps" || !cfg.dps) : HEAD);
    const cellOf = (r, k) =>
        last.cols
            ? (r.cells || {})[k] || "–"
            : k === "share"
              ? `${((num(r.dealt) / Math.max(1, last.total)) * 100).toFixed(1)}%`
              : fmt(r[k]);
    let hot = null,
        tipU = null,
        tipB = null,
        last = null;
    const clock = secs => {
        const s = Math.round(secs),
            two = n => String(n).padStart(2, "0"),
            h = Math.floor(s / 3600),
            m = Math.floor((s % 3600) / 60);
        return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
    };
    function drawMeter() {
        if (!stage || !B || D.hidden) return;
        const m = (last = meter()),
            row = u => m.by[u.name] || {};
        for (const u of B.party) {
            const d = num(row(u).dealt),
                t = fmt(d / m.secs);
            if (u.dpsText !== t) {
                u.dpsText = t;
                u.q.dps.innerHTML = `${t}<i>DPS</i>`;
            }
        }
        setText(q.tn, fmt(m.total / m.secs));
        q.mode.hidden = q.secs.hidden = !m.linked;
        if (m.linked) setText(q.secs, clock(m.secs));
        if (m.linked) setText(q.mode, m.perRun ? "This run" : "All runs");
        for (const u of units())
            if (cfg.buffs) {
                const h = liveBuffs(u)
                    .filter(b => !b.always)
                    .slice(0, 3)
                    .map(
                        b =>
                            `<div class="buff${b.bad ? " bad" : ""}" data-id="${esc(b.id)}">${abilityIcon(b.id)}<em>${Math.ceil(b.left / 1000)}</em></div>`,
                    )
                    .join("");
                if (u.buffHtml !== h) {
                    u.buffHtml = h;
                    u.q.buffs.innerHTML = h;
                }
            }
        for (const u of B.party)
            if (u.dead && u.respawn > Date.now())
                setText(u.q.ct, `Back in ${Math.ceil((u.respawn - Date.now()) / 1000)}s`);
        extFill();
        if (tipB) buffTip();
        else if (tipU) tip(tipU);
    }
    function extDraw() {
        const E = q.ext,
            base = stage.getBoundingClientRect();
        E.replaceChildren();
        E.style.setProperty("--gap", q.party.style.getPropertyValue("--gap") || "8px");
        B.party.forEach((u, i) => {
            const r = u.plate.getBoundingClientRect(),
                y = r.top - base.top;
            if (!i) {
                q.ehead = el("div", "erow ehead");
                /* on the line of the party total when there is no room under it */ const h = y - 27 < 28 ? 4 : y - 27;
                q.ehead.style.top = `${h}px`;
                q.epan.style.top = `${h - 2}px`;
                E.append(q.ehead);
            }
            if (i === B.party.length - 1) q.epan.style.height = `${y + r.height + 6 - parseFloat(q.epan.style.top)}px`;
            u.ext = el("div", "erow");
            u.ext.style.top = `${y}px`;
            u.ext.style.height = u.ext.style.lineHeight = `${r.height}px`;
            E.append(u.ext);
        });
        extFill();
    }
    function extFill() {
        if (!hot || !last) return;
        const cols = columns(),
            rows = B.party.map(u => cols.map(c => cellOf(last.by[u.name] || {}, c.k)));
        // Every column the same width: the widest value's, or the longest word's of a header (a header takes two lines).
        const word = t =>
            Math.max(...t.split(/\s+/).map(w => [...w].reduce((a, ch) => a + (ch > "\u2E7F" ? 11.5 : 6.4), 0)));
        const need = Math.max(0, ...cols.map(c => word(c.label) + 10), ...rows.flat().map(v => v.length * 7.6 + 16)),
            room = SW - q.party.offsetWidth - 34;
        const grid = `repeat(${Math.max(1, cols.length)}, ${Math.floor(Math.min(need, room / Math.max(1, cols.length)))}px)`;
        const put_ = (e, list) => {
            e.hidden = !cols.length;
            e.style.gridTemplateColumns = grid;
            e.innerHTML = list.map(x => `<span>${esc(x)}</span>`).join("");
        };
        put_(
            q.ehead,
            cols.map(c => c.label),
        );
        q.ext.style.setProperty("--pw", `${q.party.offsetWidth}px`);
        q.epan.style.paddingLeft = `${q.party.offsetWidth + 14}px`;
        q.epan.style.gridTemplateColumns = grid;
        q.epan.innerHTML = "<span></span>".repeat(cols.length);
        B.party.forEach((u, i) => {
            if (u.ext) {
                u.ext.classList.toggle("hot", u === hot);
                put_(u.ext, rows[i]);
            }
        });
    }
    // One buff's name and time left, beside its icon.
    function buffTip() {
        const { u, id, x, y } = tipB,
            b = u.el && u.el.isConnected && liveBuffs(u).find(v => v.id === id),
            T = q.tip;
        T.hidden = !b;
        if (!b) return;
        T.innerHTML = `<div><span>${esc(said[id] || words(id))}</span><span>${Math.ceil(b.left / 1000)}s</span></div>`;
        T.style.left = `${clamp(u.side === "party" ? x : x - T.offsetWidth, 8, Math.max(8, SW - T.offsetWidth - 8))}px`;
        T.style.top = `${clamp(y - T.offsetHeight / 2, 4, Math.max(4, SH - T.offsetHeight - 4))}px`;
    }
    function overBuff(e) {
        const i = e.target.closest(".buff"),
            p = e.target.closest(".plate"),
            u = p && units().find(v => v.plate === p);
        if (!i || !u) {
            if (tipB) {
                tipB = null;
                tip(u && u.side === "mobs" ? u : null);
            }
            return;
        }
        const r = i.getBoundingClientRect(),
            s = stage.getBoundingClientRect();
        tipU = null;
        tipB = {
            u,
            id: i.dataset.id,
            x: u.side === "party" ? r.right - s.left + 6 : r.left - s.left - 6,
            y: (r.top + r.bottom) / 2 - s.top,
        };
        buffTip();
    }
    function tip(u) {
        if (tipB) return;
        tipU = u && u.el && u.el.isConnected ? u : null;
        const T = q.tip;
        T.hidden = !tipU;
        if (!tipU) return;
        const line = (a, b) => `<div><span>${esc(a)}</span><span>${esc(b)}</span></div>`,
            xp = u.side === "party" && last && num((last.by[u.name] || {}).xp);
        T.innerHTML = `<h4 translate="no">${esc(u.name)}</h4>${line("HP", `${fmt(Math.max(0, u.hp))} / ${fmt(u.max)}`)}${u.mmax > 0 ? line("MP", `${fmt(u.mp)} / ${fmt(u.mmax)}`) : ""}${xp ? line("XP / hour", fmt(xp)) : ""}${[
            u.stun && "Stunned",
            u.blind && "Blinded",
            u.hush && "Silenced",
        ]
            .filter(Boolean)
            .map(x => line(x, ""))
            .join("")}${liveBuffs(u)
            .map(b => line(said[b.id] || words(b.id), `${Math.ceil(b.left / 1000)}s`))
            .join("")}`;
        const x = u.side === "party" ? u.x + u.s * 0.55 : u.x - u.s * 0.55 - T.offsetWidth;
        T.style.left = `${clamp(x, 8, Math.max(8, SW - T.offsetWidth - 8))}px`;
        T.style.top = `${clamp(u.y - 40, 8, Math.max(8, SH - T.offsetHeight - 8))}px`;
    }
    // A player's details: Dungeon Stats' own popup when it is there.
    function details(u) {
        const s = last && last.linked && stats();
        if (s) {
            try {
                s.open(u.name);
                return;
            } catch (error) {
                warn("details", error);
            }
        }
        const secs = Math.max(1, (Date.now() - own.t0) / 1000),
            total = B.party.reduce((a, p) => a + p.dealt, 0);
        const rows = Object.entries(u.by)
            .sort((a, b) => b[1].d + b[1].h - a[1].d - a[1].h)
            .map(([id, r]) => {
                const v = r.d || r.h;
                return `<tr><td>${id === "auto" ? "" : abilityIcon(id)}${esc(said[id] || (id === "auto" ? "Auto Attack" : words(id)))}${r.h && !r.d ? " (healing)" : ""}</td><td>${r.n}</td><td>${fmt(v)}</td><td>${fmt(v / Math.max(1, r.n))}</td><td>${fmt(r.best)}</td></tr>`;
            })
            .join("");
        const p = el(
            "div",
            "",
            `<div role="dialog" aria-label="${esc(u.name)}"><header><strong translate="no">${esc(u.name)}</strong><small>${fmt(u.dealt)} damage · ${((u.dealt / Math.max(1, total)) * 100).toFixed(1)}% of the party · ${fmt(u.dealt / secs)} DPS</small><button type="button">Close</button></header><table><thead><tr><th>Ability</th><th>Hits</th><th>Total</th><th>Average</th><th>Best</th></tr></thead><tbody>${rows}</tbody></table></div>`,
        );
        p.id = "mbs-pop";
        const shut = () => {
                p.remove();
                D.removeEventListener("keydown", esck);
            },
            esck = e => {
                if (e.key === "Escape") shut();
            };
        p.addEventListener("click", e => {
            if (e.target === p || e.target.closest("button")) shut();
        });
        D.addEventListener("keydown", esck);
        const was = D.getElementById("mbs-pop");
        if (was) was.remove();
        D.body.append(p);
        p.querySelector("button").focus();
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Effects: flat layered shapes on two canvases, one under the characters and one over them
    //   U, O       the canvas under the characters, and the one over them
    //   add        starts an effect: how long it lasts in ms, and what it draws at a given ms
    //   seg        how far a time is between two others, 0 to 1; out, inn, io and hump ease that
    //   u, s       a character: x and y its middle, s its size; ts = everyone an ability hits, at = shows the hit's number
    // ---------------------------------------------------------------------------------------------------------------
    let U = null,
        O = null,
        FX = [],
        drawing = false;
    const T2 = 6.2832,
        seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1),
        out = p => 1 - (1 - p) ** 3,
        inn = p => p * p * p,
        io = p => (p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2),
        hump = p => Math.sin(p * Math.PI);
    const quiet = () => cfg.motion === "off" || D.hidden || !stage;
    function add(dur, f) {
        if (quiet()) return;
        FX.push({ t0: now(), dur, f });
        if (!drawing) {
            drawing = true;
            requestAnimationFrame(draw);
        }
    }
    // Runs only while something is on screen.
    function draw() {
        if (!stage || !U) {
            FX = [];
            drawing = false;
            return;
        }
        const r = Math.min(2, W.devicePixelRatio || 1),
            w = Math.round(SW * r),
            h = Math.round(SH * r),
            t = now();
        for (const c of [q.under, q.over])
            if (c.width !== w || c.height !== h) {
                c.width = w;
                c.height = h;
            }
        for (const c of [U, O]) {
            c.setTransform(r, 0, 0, r, 0, 0);
            c.clearRect(0, 0, SW, SH);
        }
        FX = FX.filter(e => t - e.t0 < e.dur);
        for (const e of FX) {
            U.save();
            O.save();
            try {
                e.f(Math.max(0, t - e.t0), SW, SH);
            } catch (error) {
                e.dur = 0;
                warn("effect", error);
            }
            O.restore();
            U.restore();
        }
        // About 72 frames a second on a 144 Hz screen, 60 on a 60 Hz one: every frame drawn makes the page do its whole round.
        if (FX.length) setTimeout(() => requestAnimationFrame(draw), 10);
        else {
            drawing = false;
        }
    }
    const anim = (e, frames_, o) => e.animate(frames_, o);
    const foot = u => u.y + u.s * 0.46;
    const poly = (c, p, col, a = 1) => {
        c.globalAlpha = a;
        c.fillStyle = col;
        c.beginPath();
        p.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])));
        c.closePath();
        c.fill();
        c.globalAlpha = 1;
    };
    const ring = (c, x, y, rx, w, col, a) => {
        if (a <= 0 || w <= 0) return;
        c.globalAlpha = a;
        c.strokeStyle = col;
        c.lineWidth = w;
        c.beginPath();
        c.ellipse(x, y, rx, rx * 0.36, 0, 0, T2);
        c.stroke();
        c.globalAlpha = 1;
    };

    function flame(c, x, y, w, h, sway, col, a = 1) {
        if (h < 1) return;
        c.globalAlpha = a;
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(x - w * 0.5, y);
        c.bezierCurveTo(x - w * 0.62, y - h * 0.38, x - w * 0.1 + sway * 0.3, y - h * 0.55, x + sway, y - h);
        c.bezierCurveTo(x + w * 0.16 + sway * 0.5, y - h * 0.62, x + w * 0.66, y - h * 0.4, x + w * 0.5, y);
        c.quadraticCurveTo(x, y + w * 0.28, x - w * 0.5, y);
        c.fill();
        c.globalAlpha = 1;
    }
    /* a tapered blade of light through (x,y) */
    function blade(c, x, y, len, w, ang, col, a = 1) {
        c.save();
        c.translate(x, y);
        c.rotate(ang);
        c.globalAlpha = a;
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(-len / 2, 0);
        c.quadraticCurveTo(0, -w, len / 2, 0);
        c.quadraticCurveTo(0, w, -len / 2, 0);
        c.fill();
        c.restore();
    }
    function star(c, x, y, r, col, a = 1, rot = 0) {
        c.save();
        c.translate(x, y);
        c.rotate(rot);
        poly(
            c,
            Array.from({ length: 8 }, (_, i) => {
                const q = i % 2 ? r * 0.28 : r;
                return [Math.cos((i * T2) / 8) * q, Math.sin((i * T2) / 8) * q];
            }),
            col,
            a,
        );
        c.restore();
    }
    function leafAt(c, x, y, r, rot, col, a = 1) {
        c.save();
        c.translate(x, y);
        c.rotate(rot);
        c.globalAlpha = a;
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(-r, 0);
        c.quadraticCurveTo(0, -r * 0.8, r, 0);
        c.quadraticCurveTo(0, r * 0.8, -r, 0);
        c.fill();
        c.restore();
    }
    const lift = s => {
        anim(
            s.body,
            [
                { transform: "none" },
                { transform: "translateY(-6px)", offset: 0.3 },
                { transform: "translateY(-6px)", offset: 0.55 },
                { transform: "none" },
            ],
            { duration: 700, easing: "ease-out" },
        );
        add(900, t => {
            const p = t / 900,
                x = s.x,
                y = foot(s);
            ring(U, x, y, s.s * (0.5 + 0.45 * out(p)), 4 * (1 - p), "#fefefe", 0.8 * (1 - p));
        });
    };
    function shade(ms) {
        add(ms, (t, W, H) => {
            U.globalAlpha = 0.3 * Math.min(seg(t, 0, 260), 1 - seg(t, ms - 420, ms));
            U.fillStyle = "#0e1024";
            U.fillRect(0, 0, W, H);
            U.globalAlpha = 1;
        });
    }
    function gather(s, c1, ms) {
        const x = s.x + s.s * 0.5,
            y = s.y - 2;
        add(ms, t => {
            const p = t / ms;
            for (let i = 0; i < 6; i++) {
                const q = (p * 1.5 + i / 6) % 1,
                    a = i * 1.05 + p * 4,
                    r = (1 - q) * 34;
                star(O, x + Math.cos(a) * r, y + Math.sin(a) * r, 3 + 3 * q, i % 2 ? c1 : "#fefefe", q);
            }
        });
    }
    const FIRE = ["#c8402c", "#f98b2b", "#fddaa5"];
    function pyre(x, y, k, seed) {
        add(720, t => {
            const g = out(seg(t, 0, 170)) * (1 - inn(seg(t, 330, 720))),
                w = now() / 90 + seed;
            U.globalAlpha = 0.5 * g;
            U.fillStyle = "#f98b2b";
            U.beginPath();
            U.ellipse(x, y, 62 * k, 20 * k, 0, 0, T2);
            U.fill();
            U.globalAlpha = 1;
            FIRE.forEach((c, j) => {
                const z = 1 - j * 0.27;
                for (const [dx, h, ww] of [
                    [-24, 58, 24],
                    [24, 64, 24],
                    [0, 104, 36],
                ])
                    flame(O, x + dx * k * z, y + 3, ww * k * z, h * k * z * g, Math.sin(w + dx) * 8 * k, c, 0.94);
            });
            for (let i = 0; i < 7; i++) {
                const q = seg(t, 60 + i * 45, 480 + i * 34);
                if (q > 0 && q < 1)
                    star(
                        O,
                        x + Math.sin(i * 2.4 + q * 3) * 32 * k,
                        y - 20 - q * 110 * k,
                        4 * (1 - q) + 1.5,
                        i % 2 ? "#fcc778" : "#f98b2b",
                        1 - q,
                    );
            }
        });
    }
    const SIG = {
        firestorm(s, ts, at) {
            shade(1500);
            ts.forEach((u, i) => {
                const d = 220 + i * 110,
                    x = u.x,
                    y = foot(u);
                add(d + 330, t => {
                    const p = inn(seg(t, d - 60, d + 320));
                    if (t < d - 60) return;
                    const X = x - 190 * (1 - p),
                        Y = y - 30 - 360 * (1 - p),
                        a = Math.atan2(360, 190);
                    O.save();
                    O.translate(X, Y);
                    O.rotate(a - Math.PI / 2);
                    FIRE.forEach((c, j) => {
                        const z = 1 - j * 0.26;
                        O.globalAlpha = 0.95;
                        O.fillStyle = c;
                        O.beginPath();
                        O.arc(0, 0, 17 * z, 0, Math.PI);
                        O.quadraticCurveTo(-13 * z, -46 * z, 3 * Math.sin(now() / 40), -118 * z);
                        O.quadraticCurveTo(13 * z, -46 * z, 17 * z, 0);
                        O.fill();
                    });
                    O.restore();
                });
                later(d + 320, () => {
                    pyre(x, y, 0.92, i);
                    add(420, t => {
                        const p = t / 420;
                        ring(U, x, y, 24 + 74 * out(p), 7 * (1 - p), "#fddaa5", 1 - p);
                    });
                });
                at(d + 330, u);
            });
        },
        fireball(s, ts, at, ab) {
            const u = ts[0],
                x0 = s.x + s.s * 0.5,
                y0 = s.y - 2;
            gather(s, "#fcc778", 340);
            add(620, t => {
                const g = out(seg(t, 40, 320)),
                    p = io(seg(t, 340, 620)),
                    pos = q => [x0 + (u.x - x0) * q, y0 + (u.y - y0) * q - Math.sin(q * Math.PI) * 46];
                if (p > 0)
                    FIRE.forEach((c, j) => {
                        const L = [],
                            Q = [];
                        for (let k = 0; k <= 9; k++) {
                            const q = Math.max(0, p - k * 0.05),
                                [x, y] = pos(q),
                                w = (15 - j * 4.5) * (1 - k / 9);
                            L.push([x, y - w]);
                            Q.unshift([x, y + w]);
                        }
                        poly(O, [...L, ...Q], c, 0.9);
                    });
                const [x, y] = pos(p);
                FIRE.forEach((c, j) => {
                    O.fillStyle = c;
                    O.beginPath();
                    O.arc(x + j * 1.5, y - j, (19 - j * 5.5) * g, 0, T2);
                    O.fill();
                });
            });
            later(620, () => {
                pyre(u.x, foot(u), 1, 3);
                add(300, t => {
                    const p = t / 300;
                    star(O, u.x, u.y, 92 * out(p), "#fddaa5", 1 - p, 0.4);
                    star(O, u.x, u.y, 58 * out(p), "#fefefe", 1 - p, 0);
                });
                at(0, u);
            });
        },
        ice_spear(s, ts, at, ab) {
            const u = ts[0],
                x0 = s.x + s.s * 0.5,
                y0 = s.y - 4,
                a = Math.atan2(u.y - y0, u.x - x0);
            gather(s, "#77baec", 320);
            add(500, t => {
                const g = out(seg(t, 60, 300)),
                    p = inn(seg(t, 320, 500)),
                    x = x0 + (u.x - x0) * p,
                    y = y0 + (u.y - y0) * p;
                if (p > 0) blade(O, x - Math.cos(a) * 70 * p, y - Math.sin(a) * 70 * p, 150 * p, 7, a, "#d2e8f9", 0.6);
                O.save();
                O.translate(x, y);
                O.rotate(a);
                O.scale(g, g);
                poly(
                    O,
                    [
                        [42, 0],
                        [-10, -11],
                        [-32, 0],
                        [-10, 11],
                    ],
                    "#4aa3e6",
                );
                poly(
                    O,
                    [
                        [42, 0],
                        [-10, -11],
                        [-32, 0],
                    ],
                    "#a5d1f3",
                );
                poly(
                    O,
                    [
                        [42, 0],
                        [-4, -4],
                        [-20, 0],
                    ],
                    "#fefefe",
                    0.85,
                );
                O.restore();
            });
            later(500, () => {
                const y = foot(u);
                add(1000, t => {
                    ring(
                        U,
                        u.x,
                        y,
                        30 + 44 * out(seg(t, 0, 260)),
                        6 * (1 - seg(t, 200, 1000)),
                        "#a5d1f3",
                        1 - seg(t, 300, 1000),
                    );
                    [
                        [-36, 54, -0.42],
                        [35, 58, 0.4],
                        [-17, 86, -0.16],
                        [20, 78, 0.2],
                    ].forEach(([dx, h, r], i) => {
                        const g = out(seg(t, i * 35, 170 + i * 35)),
                            f = 1 - seg(t, 640, 1000);
                        O.save();
                        O.translate(u.x + dx, y + 5);
                        O.rotate(r);
                        const H = h * g;
                        poly(
                            O,
                            [
                                [-11, 0],
                                [-8, -H * 0.72],
                                [0, -H],
                                [9, -H * 0.7],
                                [11, 0],
                            ],
                            "#4aa3e6",
                            0.9 * f,
                        );
                        poly(
                            O,
                            [
                                [-11, 0],
                                [-8, -H * 0.72],
                                [0, -H],
                                [-1, 0],
                            ],
                            "#a5d1f3",
                            0.95 * f,
                        );
                        poly(
                            O,
                            [
                                [-7, -H * 0.2],
                                [-5.5, -H * 0.66],
                                [-2, -H * 0.8],
                                [-4, -H * 0.2],
                            ],
                            "#fefefe",
                            0.8 * f,
                        );
                        O.restore();
                    });
                });
                at(0, u);
            });
        },
        rain_of_arrows(s, ts, at) {
            shade(1500);
            add(420, t => {
                for (let i = 0; i < 5; i++) {
                    const p = out(seg(t, i * 35, 280 + i * 35));
                    if (p > 0 && p < 1)
                        blade(
                            O,
                            s.x + s.s * 0.3 + p * (90 + i * 26),
                            s.y - 20 - p * (s.y + 60),
                            90,
                            3.2,
                            -1.1 - i * 0.05,
                            i % 2 ? "#fcc778" : "#fefefe",
                            1 - p * 0.5,
                        );
                }
            });
            ts.forEach((u, i) => {
                const b = 380 + i * 80,
                    y = foot(u);
                for (let k = 0; k < 7; k++) {
                    const d = b + k * 62,
                        tx = u.x - 38 + ((k * 29 + i * 13) % 76),
                        ty = y - 4 + ((k * 17) % 18) - 6;
                    add(d + 620, t => {
                        const p = inn(seg(t, d - 20, d + 170));
                        if (t < d - 20) return;
                        const X = tx - 150 * (1 - p),
                            Y = ty - 330 * (1 - p),
                            a = Math.atan2(330, 150);
                        if (p < 1) blade(O, X - 22, Y - 50, 120, 3.4, a, k % 2 ? "#fcc778" : "#fefefe", 0.95);
                        else {
                            const f = 1 - seg(t, d + 330, d + 620);
                            O.save();
                            O.translate(tx, ty);
                            O.rotate(a);
                            O.globalAlpha = f;
                            O.fillStyle = "#c57a09";
                            O.fillRect(-34, -1.2, 34, 2.4);
                            O.restore();
                            poly(
                                O,
                                [
                                    [tx - 22, ty - 38],
                                    [tx - 13, ty - 36],
                                    [tx - 8, ty - 24],
                                    [tx - 15, ty - 27],
                                ],
                                "#ecadb1",
                                f,
                            );
                            ring(
                                U,
                                tx,
                                ty,
                                6 + 16 * seg(t, d + 170, d + 420),
                                2.5,
                                "#fddaa5",
                                1 - seg(t, d + 170, d + 420),
                            );
                        }
                    });
                }
                at(b + 330, u);
            });
        },
        penetrating_shot(s, ts, at, ab) {
            const u = ts[0],
                x0 = s.x + s.s * 0.45,
                y0 = s.y - 6,
                a = Math.atan2(u.y - y0, u.x - x0);
            gather(s, "#fcc778", 300);
            add(760, (t, W) => {
                const L = Math.hypot(W, 200),
                    c = Math.cos(a),
                    n = Math.sin(a);
                if (t < 320) {
                    O.globalAlpha = 0.55 * seg(t, 0, 200);
                    O.strokeStyle = "#feecd2";
                    O.lineWidth = 1;
                    O.beginPath();
                    O.moveTo(x0, y0);
                    O.lineTo(u.x, u.y);
                    O.stroke();
                    O.globalAlpha = 1;
                    return;
                }
                const g = out(seg(t, 320, 420)),
                    f = 1 - inn(seg(t, 440, 760)),
                    len = L * g;
                for (const [w, col] of [
                    [17, "#faa21e"],
                    [10, "#fddaa5"],
                    [4.5, "#fefefe"],
                ])
                    blade(O, x0 + (c * len) / 2, y0 + (n * len) / 2, len, w * f, a, col, 0.95);
                for (let i = 0; i < 3; i++) {
                    const p = out(seg(t, 340 + i * 50, 680 + i * 40));
                    if (p <= 0 || p >= 1) continue;
                    O.save();
                    O.translate(u.x + c * (i * 30 - 26), u.y + n * (i * 30 - 26));
                    O.rotate(a);
                    O.globalAlpha = 1 - p;
                    O.strokeStyle = "#feecd2";
                    O.lineWidth = 4 * (1 - p);
                    O.beginPath();
                    O.ellipse(0, 0, 7 + 9 * p, 16 + 38 * p, 0, 0, T2);
                    O.stroke();
                    O.restore();
                }
            });
            at(370, u);
        },
        sweep(s, ts, at) {
            const ys = ts.map(u => u.y),
                cy = (Math.min(...ys) + Math.max(...ys)) / 2,
                R = Math.max(90, (Math.max(...ys) - Math.min(...ys)) / 2 + 62),
                mx = Math.min(...ts.map(u => u.x));
            add(760, t => {
                const p = out(seg(t, 120, 470)),
                    f = 1 - seg(t, 400, 760),
                    cx = mx - R * 0.55 + 46 * p;
                if (p <= 0) return;
                const a0 = -1.35,
                    a1 = a0 + 2.7 * p,
                    ta = Math.max(a0, a1 - 2.1 + 1.5 * seg(t, 400, 760));
                for (const [w, c, o] of [
                    [42, "#ee9a1d", 0.85],
                    [27, "#fcc778", 0.95],
                    [11, "#fefefe", 1],
                ]) {
                    const A = [],
                        B = [];
                    for (let i = 0; i <= 22; i++) {
                        const q = i / 22,
                            a = ta + (a1 - ta) * q,
                            k = Math.sin(Math.min(1, q * 1.06) * Math.PI * 0.5) * (q > 0.94 ? (1 - q) / 0.06 : 1);
                        A.push([cx + Math.cos(a) * R * 1.05, cy + Math.sin(a) * R]);
                        B.unshift([cx + Math.cos(a) * (R * 1.05 - w * k), cy + Math.sin(a) * (R - w * k)]);
                    }
                    poly(O, [...A, ...B], c, o * f);
                }
            });
            ts.forEach(u => at(200 + 240 * ((u.y - cy + R) / (2 * R)), u));
        },
        maim(s, ts, at) {
            cuts(s, ts[0], at, ["#d0333d", "#ecadb1"]);
        },
        impale(s, ts, at, ab) {
            const u = ts[0],
                y = foot(u);
            add(1000, t => {
                const c = seg(t, 0, 260);
                U.globalAlpha = 0.7 * (1 - seg(t, 700, 1000));
                U.fillStyle = "#1c1b38";
                U.beginPath();
                U.ellipse(u.x, y, 58 * out(c), 19 * out(c), 0, 0, T2);
                U.fill();
                U.globalAlpha = 1;
                [
                    [-30, 96, -0.3],
                    [30, 104, 0.28],
                    [0, 142, 0],
                ].forEach(([dx, h, r], i) => {
                    const g = out(seg(t, 250 + i * 45, 350 + i * 45)) * (1 - inn(seg(t, 740, 1000)));
                    O.save();
                    O.translate(u.x + dx * 0.75, y + 5);
                    O.rotate(r);
                    const H = h * g;
                    if (H > 2) {
                        poly(
                            O,
                            [
                                [-7, 0],
                                [-9, -H * 0.68],
                                [0, -H],
                                [9, -H * 0.68],
                                [7, 0],
                            ],
                            "#8f9ad0",
                        );
                        poly(
                            O,
                            [
                                [-7, 0],
                                [-9, -H * 0.68],
                                [0, -H],
                                [0, 0],
                            ],
                            "#dde2f8",
                        );
                        poly(
                            O,
                            [
                                [-9, -H * 0.68],
                                [0, -H],
                                [9, -H * 0.68],
                                [0, -H * 0.6],
                            ],
                            "#fcc778",
                        );
                    }
                    O.restore();
                });
            });
            at(350, u);
        },
        entangle(s, ts, at, ab) {
            const u = ts[0],
                y = foot(u);
            add(1250, t => {
                const f = 1 - seg(t, 950, 1250);
                ring(U, u.x, y, 54 * out(seg(t, 0, 350)), 5, "#269d86", 0.9 * f);
                for (let i = 0; i < 4; i++) {
                    const g = io(seg(t, 120 + i * 70, 620 + i * 70)),
                        ph = i * 1.57,
                        N = 26;
                    let px, py;
                    for (const [w, c] of [
                        [8, "#1f7a68"],
                        [4, "#59d0b9"],
                    ]) {
                        O.globalAlpha = f;
                        O.strokeStyle = c;
                        O.lineWidth = w;
                        O.lineCap = "round";
                        O.beginPath();
                        for (let k = 0; k <= N * g; k++) {
                            const q = k / N,
                                x = u.x + Math.sin(ph + q * 5) * (44 - q * 18),
                                Y = y - q * (66 + i * 9);
                            k ? O.lineTo(x, Y) : O.moveTo(x, Y);
                            px = x;
                            py = Y;
                        }
                        O.stroke();
                    }
                    O.globalAlpha = 1;
                    for (const q of [0.35, 0.65, 0.95]) {
                        const v = out(seg(g, q - 0.05, q + 0.1));
                        if (v > 0)
                            leafAt(
                                O,
                                u.x + Math.sin(ph + q * 5) * (44 - q * 18) + 7,
                                y - q * (66 + i * 9),
                                10 * v,
                                ph + q,
                                "#82dcca",
                                f,
                            );
                    }
                }
            });
            at(520, u);
        },
        rejuvenate(s, ts) {
            add(1500, t => {
                const e = 1 - seg(t, 1000, 1500);
                for (const [i, p] of ts.entries()) {
                    const y = foot(p),
                        q = out(seg(t, i * 70, 420 + i * 70)),
                        h = p.s * 1.35 * q,
                        g = O.createLinearGradient(0, y, 0, y - h);
                    g.addColorStop(0, "rgba(130,220,202,.42)");
                    g.addColorStop(1, "rgba(213,243,237,0)");
                    O.globalAlpha = e;
                    O.fillStyle = g;
                    O.beginPath();
                    O.moveTo(p.x - p.s * 0.52, y);
                    O.lineTo(p.x - p.s * 0.42, y - h);
                    O.lineTo(p.x + p.s * 0.42, y - h);
                    O.lineTo(p.x + p.s * 0.52, y);
                    O.ellipse(p.x, y, p.s * 0.52, p.s * 0.17, 0, 0, Math.PI);
                    O.fill();
                    O.globalAlpha = 1;
                    ring(U, p.x, y, p.s * (0.35 + 0.4 * q), 5 * e, "#82dcca", e);
                    for (let k = 0; k < 4; k++) {
                        const z = seg(t, 120 + k * 150 + i * 50, 900 + k * 130 + i * 50),
                            a = k * 1.6 + z * 5;
                        if (z > 0 && z < 1)
                            leafAt(
                                O,
                                p.x + Math.cos(a) * p.s * 0.46,
                                y - z * p.s * 1.2,
                                8 * hump(z) + 2,
                                a,
                                k % 2 ? "#d5f3ed" : "#59d0b9",
                                hump(z),
                            );
                    }
                }
            });
        },
    };
    function fadeOut(u) {
        const y = u.y;
        add(1300, t => {
            for (let i = 0; i < 9; i++) {
                const z = seg(t, 120 + i * 45, 800 + i * 55);
                if (z <= 0 || z >= 1) continue;
                star(
                    O,
                    u.x + Math.sin(i * 2.1) * u.s * 0.4 + Math.sin(z * 4 + i) * 6,
                    y + u.s * 0.35 - (i % 4) * u.s * 0.2 - out(z) * 64,
                    (i % 3 ? 5 : 9) * hump(z) + 1,
                    i % 3 ? "#dde2f8" : "#fcc778",
                    hump(z),
                    z,
                );
            }
        });
    }
    function cuts(s, u, at, [c1, c2]) {
        [
            [-0.7, 120, 0],
            [0.75, 130, 110],
            [-0.1, 190, 260],
        ].forEach(([a, len, d], i) =>
            add(d + 320, t => {
                const p = out(seg(t, d, d + 120)),
                    f = 1 - inn(seg(t, d + 110, d + 320));
                if (p <= 0) return;
                const L = len * p,
                    x = u.x - (Math.cos(a) * len * (1 - p)) / 2,
                    y = u.y - (Math.sin(a) * len * (1 - p)) / 2;
                blade(O, x, y, L * 1.08, (i === 2 ? 17 : 11) * f, a, c1);
                blade(O, x, y, L, (i === 2 ? 10 : 6.5) * f, a, c2);
                blade(O, x, y, L * 0.9, (i === 2 ? 4 : 2.5) * f, a, "#fefefe");
            }),
        );
        later(300, () => at(0, u));
    }

    // More signature effects, in the same hand.
    const ICE = ["#4aa3e6", "#a5d1f3", "#fefefe"],
        LEAF = ["#1f7a68", "#59d0b9", "#d5f3ed"],
        DUSK = ["#4b4468", "#8f86ad", "#dde2f8"];
    function crystals(u, delay) {
        const y = foot(u);
        add(delay + 1000, T => {
            const t = T - delay;
            if (t < 0) return;
            const f = 1 - seg(t, 640, 1000);
            ring(U, u.x, y, 30 + 44 * out(seg(t, 0, 260)), 6 * (1 - seg(t, 200, 1000)), ICE[1], 1 - seg(t, 300, 1000));
            [
                [-36, 54, -0.42],
                [35, 58, 0.4],
                [-17, 86, -0.16],
                [20, 78, 0.2],
            ].forEach(([dx, h, r], i) => {
                const H = h * out(seg(t, i * 35, 170 + i * 35));
                if (H < 1) return;
                O.save();
                O.translate(u.x + dx, y + 5);
                O.rotate(r);
                poly(
                    O,
                    [
                        [-11, 0],
                        [-8, -H * 0.72],
                        [0, -H],
                        [9, -H * 0.7],
                        [11, 0],
                    ],
                    ICE[0],
                    0.9 * f,
                );
                poly(
                    O,
                    [
                        [-11, 0],
                        [-8, -H * 0.72],
                        [0, -H],
                        [-1, 0],
                    ],
                    ICE[1],
                    0.95 * f,
                );
                poly(
                    O,
                    [
                        [-7, -H * 0.3],
                        [-5, -H * 0.68],
                        [0, -H * 0.9],
                        [-3, -H * 0.3],
                    ],
                    ICE[2],
                    0.8 * f,
                );
                O.restore();
            });
        });
    }
    // Water rising out of the floor and falling back in drops.
    function splash(u, delay) {
        const x = u.x,
            y = foot(u);
        add(delay + 850, T => {
            const t = T - delay;
            if (t < 0) return;
            const g = out(seg(t, 0, 200)) * (1 - inn(seg(t, 260, 620)));
            ring(U, x, y, 22 + 60 * out(seg(t, 40, 600)), 7 * (1 - seg(t, 40, 700)), ICE[1], 1 - seg(t, 200, 800));
            ICE.forEach((c, j) => {
                const z = 1 - j * 0.28;
                for (const [dx, h] of [
                    [-20, 46],
                    [20, 52],
                    [0, 88],
                ])
                    flame(O, x + dx * z, y + 3, 30 * z, h * z * g, dx * 0.35, c, 0.9);
            });
            for (let i = 0; i < 9; i++) {
                const p = seg(t, 120 + i * 18, 700 + i * 16);
                if (p <= 0 || p >= 1) continue;
                O.globalAlpha = 1 - p * 0.6;
                O.fillStyle = ICE[i % 3];
                O.beginPath();
                O.arc(
                    x + (i - 4) * 13 * p * 1.4,
                    y - 50 - Math.sin(p * Math.PI) * 62 + p * 50,
                    4.5 * (1 - p) + 1.5,
                    0,
                    T2,
                );
                O.fill();
            }
            O.globalAlpha = 1;
        });
    }
    // A cloud that swells and thins out.
    function cloud(u, delay, cols) {
        add(delay + 1100, T => {
            const t = T - delay;
            if (t < 0) return;
            const g = out(seg(t, 0, 380)),
                f = 1 - seg(t, 520, 1100);
            cols.forEach((c, j) => {
                for (let i = 0; i < 8; i++) {
                    const a = i * 0.9 + j,
                        r = i < 7 ? u.s * 0.34 * g : 0;
                    O.globalAlpha = 0.5 * f;
                    O.fillStyle = c;
                    O.beginPath();
                    O.arc(
                        u.x + Math.cos(a) * r,
                        u.y + u.s * 0.12 + Math.sin(a) * r * 0.6 - t * 0.02,
                        u.s * (0.27 - j * 0.06 + (i < 7 ? 0 : 0.08)) * g,
                        0,
                        T2,
                    );
                    O.fill();
                }
            });
            O.globalAlpha = 1;
        });
    }
    // A shot that goes clean through, in the colors of its element.
    function pierce(s, u, at, cols, w) {
        const x0 = s.x + dirOf(s) * s.s * 0.45,
            y0 = s.y - 6,
            a = Math.atan2(u.y - y0, u.x - x0),
            c = Math.cos(a),
            n = Math.sin(a),
            L = Math.hypot(u.x - x0, u.y - y0) + 70;
        gather(s, cols[1], 240);
        add(620, t => {
            const g = out(seg(t, 230, 330)),
                f = 1 - inn(seg(t, 340, 620));
            if (g <= 0) return;
            cols.forEach((col, j) =>
                blade(O, x0 + (c * L * g) / 2, y0 + (n * L * g) / 2, L * g, w * (1 - j * 0.35) * f, a, col, 0.95),
            );
        });
        at(290, u);
    }
    function flow(from, to, delay, cols) {
        add(delay + 900, T => {
            const t = T - delay;
            if (t < 0) return;
            for (let i = 0; i < 9; i++) {
                const p = io(seg(t, i * 45, 480 + i * 45));
                if (p <= 0 || p >= 1) continue;
                const h = Math.sin(p * Math.PI) * (30 + (i % 3) * 16) * (i % 2 ? 1 : -1);
                star(
                    O,
                    from.x + (to.x - from.x) * p,
                    from.y + (to.y - from.y) * p + h,
                    7 - (i % 3),
                    cols[i % cols.length],
                    1,
                    p * 4,
                );
            }
        });
    }
    // The floor splits under a heavy blow.
    function crack(u, delay) {
        const y = foot(u);
        add(delay + 900, T => {
            const t = T - delay;
            if (t < 0) return;
            const g = out(seg(t, 0, 200)),
                f = 1 - seg(t, 500, 900);
            for (let i = 0; i < 6; i++) {
                const a = i * 1.05 + 0.3,
                    r = (52 + (i % 3) * 16) * g,
                    cx = Math.cos(a),
                    cy = Math.sin(a) * 0.36;
                poly(
                    U,
                    [
                        [u.x - cy * 9, y + cx * 3],
                        [u.x + cx * r * 0.5 + 6, y + cy * r * 0.5 + 3],
                        [u.x + cx * r, y + cy * r],
                        [u.x + cx * r * 0.5 - 5, y + cy * r * 0.5 - 3],
                    ],
                    "#1c1b28",
                    0.85 * f,
                );
            }
            ring(U, u.x, y, 20 + 66 * g, 6 * (1 - seg(t, 60, 500)), "#fddaa5", 1 - seg(t, 60, 500));
            for (let i = 0; i < 6; i++) {
                const p = seg(t, i * 14, 480 + i * 20);
                if (p > 0 && p < 1) {
                    O.save();
                    O.translate(u.x + (i - 2.5) * 24 * p * 1.3, y - Math.sin(p * Math.PI) * (44 + (i % 3) * 18));
                    O.rotate(p * 5 + i);
                    poly(
                        O,
                        [
                            [-6, -4],
                            [5, -6],
                            [7, 4],
                            [-4, 6],
                        ],
                        i % 2 ? "#a99c8c" : "#7f7468",
                        1 - p * 0.4,
                    );
                    O.restore();
                }
            }
        });
    }
    // An aura: a column of light on everyone it reaches.
    function column(ts, cols) {
        add(1200, t => {
            const e = 1 - seg(t, 760, 1200);
            ts.forEach((p, i) => {
                const y = foot(p),
                    g = out(seg(t, i * 60, 340 + i * 60));
                ring(U, p.x, y, p.s * (0.3 + 0.42 * g), 5 * e, cols[0], e);
                for (let k = 0; k < 5; k++) {
                    const z = seg(t, k * 110 + i * 60, 620 + k * 110 + i * 60);
                    if (z > 0 && z < 1)
                        blade(
                            O,
                            p.x + (k - 2) * p.s * 0.2,
                            y - z * p.s * 1.1,
                            p.s * 0.34,
                            3.2,
                            Math.PI / 2,
                            cols[k % 2],
                            hump(z),
                        );
                }
            });
        });
    }
    const each = (ts, at, step, f, land_) =>
        ts.forEach((u, i) => {
            f(u, i * step, i);
            at(i * step + land_, u);
        });
    Object.assign(SIG, {
        smack: (s, ts, at) => cuts(s, ts[0], at, ["#ee9a1d", "#fddaa5"]),
        puncture: (s, ts, at) => cuts(s, ts[0], at, ["#7445b8", "#c7b5e3"]),
        crippling_slash(s, ts, at) {
            SIG.sweep(s, ts, at);
            ts.forEach(u => blade2(u, "#d0333d"));
        },
        cleave: (s, ts, at) => SIG.sweep(s, ts, at),
        penetrating_strike: (s, ts, at) => pierce(s, ts[0], at, ["#8f9ad0", "#dde2f8", "#fefefe"], 15),
        stunning_blow(s, ts, at) {
            crack(ts[0], 200);
            at(210, ts[0]);
            add(1000, t => {
                for (let i = 0; i < 4; i++) {
                    const a = t / 170 + i * 1.57;
                    star(
                        O,
                        ts[0].x + Math.cos(a) * ts[0].s * 0.4,
                        ts[0].y - ts[0].s * 0.5 + Math.sin(a) * 7,
                        7,
                        i % 2 ? "#fcc778" : "#fefefe",
                        seg(t, 200, 340) * (1 - seg(t, 800, 1000)),
                        a,
                    );
                }
            });
        },
        fracturing_impact(s, ts, at) {
            shade(1100);
            each(ts, at, 60, (u, d) => crack(u, 200 + d), 210);
        },
        shield_bash(s, ts, at) {
            crack(ts[0], 200);
            at(210, ts[0]);
        },
        meteor_shower(s, ts, at) {
            SIG.firestorm(s, ts, at);
            ts.forEach((u, i) => crack(u, 540 + i * 110));
        },
        flame_blast(s, ts, at) {
            shade(1200);
            gather(s, "#fcc778", 260);
            each(ts, at, 80, (u, d, i) => later(240 + d, () => pyre(u.x, foot(u), 0.95, i)), 250);
        },
        smoke_burst(s, ts, at) {
            gather(s, DUSK[1], 260);
            each(ts, at, 80, (u, d) => cloud(u, 240 + d, DUSK), 260);
        },
        frost_surge(s, ts, at) {
            shade(1300);
            gather(s, ICE[0], 280);
            each(ts, at, 80, (u, d) => crystals(u, 260 + d), 280);
        },
        water_strike(s, ts, at) {
            gather(s, ICE[0], 260);
            splash(ts[0], 240);
            at(270, ts[0]);
        },
        mana_spring(s, ts, at) {
            shade(1200);
            gather(s, ICE[0], 260);
            each(ts, at, 80, (u, d) => splash(u, 240 + d), 270);
        },
        natures_veil(s, ts, at) {
            shade(1400);
            ts.slice(1).forEach(u => SIG.entangle(s, [u], () => {}));
            SIG.entangle(s, ts, () => {});
            each(ts, at, 40, () => {}, 480);
        },
        toxic_pollen(s, ts, at) {
            gather(s, "#82dcca", 260);
            each(ts, at, 80, (u, d) => cloud(u, 240 + d, ["#5f7f3a", "#9bbf5a", "#e4efb0"]), 280);
        },
        life_drain(s, ts, at) {
            at(260, ts[0]);
            cloud(ts[0], 120, ["#1f7a68", "#59d0b9"]);
            flow(ts[0], s, 260, LEAF);
        },
        aqua_arrow(s, ts, at) {
            pierce(s, ts[0], at, ICE, 13);
            splash(ts[0], 290);
        },
        flame_arrow(s, ts, at) {
            pierce(s, ts[0], at, FIRE, 13);
            later(290, () => pyre(ts[0].x, foot(ts[0]), 0.85, 2));
        },
        pestilent_shot(s, ts, at) {
            pierce(s, ts[0], at, ["#5f7f3a", "#9bbf5a", "#e4efb0"], 13);
            cloud(ts[0], 290, ["#5f7f3a", "#9bbf5a"]);
        },
        silencing_shot: (s, ts, at) => pierce(s, ts[0], at, ["#7445b8", "#ac8fd4", "#fefefe"], 14),
        dragonbreath(s, ts, at) {
            gather(s, "#f98b2b", 260);
            each(
                ts,
                at,
                60,
                (u, d, i) => {
                    flow(s, u, 200 + d, FIRE);
                    later(420 + d, () => pyre(u.x, foot(u), 0.8, i));
                },
                430,
            );
        },
    });
    function blade2(u, col) {
        return add(520, t => {
            const p = out(seg(t, 220, 330)),
                f = 1 - inn(seg(t, 330, 520));
            if (p > 0) blade(O, u.x, u.y, 100 * p, 8 * f, 0.6, col, 0.95);
        });
    }
    for (const k of ["heal", "minor_heal", "quick_aid", "revive"]) SIG[k] = SIG.rejuvenate;
    const AURA = {
        critical_aura: ["#fcc778", "#fefefe"],
        fierce_aura: ["#ee6b57", "#fddaa5"],
        guardian_aura: ["#8f9ad0", "#fefefe"],
        mystic_aura: ["#ac8fd4", "#dde2f8"],
        speed_aura: ["#59d0b9", "#fefefe"],
    };

    // ---------------------------------------------------------------------------------------------------------------
    // The quiet basics
    // ---------------------------------------------------------------------------------------------------------------
    const dirOf = u => (u.side === "party" ? 1 : -1);
    const TINT = {
        fire: "#f98b2b",
        water: "#4aa3e6",
        nature: "#59d0b9",
        dragonbreath: "#f98b2b",
        slash: "#fbb54b",
        smash: "#fbb54b",
        stab: "#dde2f8",
        ranged: "#bbc5f1",
    };
    const svgAt = (w, h, box, inner) =>
        `<svg width="${w}" height="${h}" style="left:${-w / 2}px;top:${-h / 2}px" viewBox="0 0 ${box}">${inner}</svg>`;
    const SHOT = {
        orb: c =>
            svgAt(
                26,
                26,
                "26 26",
                `<circle cx="13" cy="13" r="12" fill="${c}"/><circle cx="14" cy="12" r="7.5" fill="#fff" opacity=".35"/><circle cx="16" cy="10" r="3" fill="#fefefe"/>`,
            ),
        arrow: c =>
            svgAt(
                46,
                12,
                "46 12",
                `<rect x="6" y="5" width="30" height="2.4" fill="#966112"/><path d="M34 1l12 5-12 5 3-5z" fill="${c}"/><path d="M0 1h7l4 5-4 5H0l4-5z" fill="#d95c64"/>`,
            ),
        leaf: c =>
            svgAt(
                30,
                18,
                "30 18",
                `<path d="M0 9C7-2 20-2 30 9 20 20 7 20 0 9z" fill="${c}"/><path d="M4 9C10 3 19 3 26 9z" fill="#fff" opacity=".35"/>`,
            ),
    };
    function put(cls, html, x, y, keys, o) {
        const e = el("div", cls, html);
        e.style.left = `${x}px`;
        e.style.top = `${y}px`;
        q.pills.append(e);
        const a = anim(e, keys, o),
            end = () => e.remove();
        a.onfinish = end;
        a.oncancel = end;
    }
    function shoot(s, t, kind, color, ms, arc) {
        const x0 = s.x + dirOf(s) * s.s * 0.35,
            y0 = s.y - 4,
            dx = t.x - x0,
            dy = t.y - y0,
            keys = [];
        for (let i = 0; i <= 8; i++) {
            const p = i / 8,
                r = kind === "orb" ? 0 : Math.atan2(dy - Math.cos(p * Math.PI) * Math.PI * arc, dx);
            keys.push({
                transform: `translate(${dx * p}px,${dy * p - Math.sin(p * Math.PI) * arc}px) rotate(${r}rad)`,
            });
        }
        put("shot", SHOT[kind](color), x0, y0, keys, { duration: ms, easing: "ease-in" });
    }
    function slash(t, c, d) {
        const f = (r, s) => `scale(${d},1) rotate(${r}deg) scale(${s})`;
        put(
            "shot",
            svgAt(
                90,
                90,
                "90 90",
                `<path d="M14 16C52 20 74 44 78 78 62 52 42 34 14 16z" fill="${c}"/><path d="M24 22C50 30 66 46 74 68 60 48 46 36 24 22z" fill="#fefefe" opacity=".75"/>`,
            ),
            t.x,
            t.y,
            [
                { transform: f(-25, 0.5), opacity: 1 },
                { transform: f(8, 1), opacity: 1, offset: 0.55 },
                { transform: f(16, 1.04), opacity: 0 },
            ],
            { duration: 260, easing: "ease-out" },
        );
    }
    const PLUS = c => svgAt(12, 12, "12 12", `<path d="M4 0h4v4h4v4H8v4H4V8H0V4h4z" fill="${c}"/>`);
    function pill(u, txt, cls) {
        if (!stage || D.hidden || !cfg[cls === "cure" ? "heal" : "dmg"] || q.pills.childElementCount > 60) return;
        const l = u.lane++ % 4,
            x = u.x + ([-26, 22, -4, 38][l] * u.s) / 92,
            y = u.y - u.s * [0.3, 0.36, 0.52, 0.12][l],
            still = cfg.motion === "off";
        put(
            "pill " + cls,
            txt,
            x,
            y,
            still
                ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
                : [
                      { transform: "translateY(6px) scale(.7)", opacity: 0 },
                      { transform: "none", opacity: 1, offset: 0.12 },
                      { transform: "translateY(-10px)", opacity: 1, offset: 0.75 },
                      { transform: "translateY(-16px)", opacity: 0 },
                  ],
            { duration: 1150, easing: "ease-out" },
        );
    }
    const step = (s, a, b, r) => {
        const d = dirOf(s);
        if (!quiet())
            anim(
                s.body,
                [
                    { transform: "none" },
                    { transform: `translateX(${-d * a}px) rotate(${-d * 4}deg)`, offset: 0.25 },
                    { transform: `translateX(${d * b}px) rotate(${d * r}deg)`, offset: 0.5 },
                    { transform: "none" },
                ],
                { duration: 420, easing: "ease-out" },
            );
    };

    // One result reaching its unit: the number, the flinch, the bar and, at 0 HP, the end.
    function land(e, by, delay, heal) {
        const go = () => {
            const u = e.u;
            if (!u.el) return;
            if (e.seq > u.shownSeq) {
                u.shownSeq = e.seq;
                u.shown = e.hp;
            }
            bars(u);
            if (u.dead) return;
            if (heal) pill(u, "+" + fmt(e.n), "cure");
            else pill(u, fmt(e.n), e.n <= 0 ? "miss" : e.crit ? "crit" : "hit");
            if (!quiet() && !heal && e.n > 0) {
                const d = by ? dirOf(by) : -dirOf(u);
                anim(
                    u.body,
                    [
                        { transform: "none" },
                        { transform: `translateX(${d * 7}px) rotate(${d * 3}deg)`, offset: 0.3 },
                        { transform: "none" },
                    ],
                    { duration: 240, easing: "ease-out" },
                );
            }
            if (heal && !quiet())
                for (let i = 0; i < 3; i++)
                    put(
                        "shot",
                        PLUS(i % 2 ? "#d5f3ed" : "#59d0b9"),
                        u.x + rnd(-0.4, 0.4) * u.s,
                        u.y + rnd(0, 0.4) * u.s,
                        [
                            { transform: "none", opacity: 1 },
                            { transform: `translateY(${-rnd(26, 54)}px)`, opacity: 0 },
                        ],
                        { duration: rnd(500, 850) },
                    );
            if (e.hp <= 0) kill(u);
        };
        if (delay > 0 && !quiet()) later(delay, go);
        else go();
    }
    function kill(u) {
        u.dead = true;
        castBar(u);
        deadLook(u);
        if (u.side !== "mobs") return;
        if (quiet()) return;
        anim(
            u.el,
            [
                { transform: "none", opacity: 1 },
                { transform: "translateY(8px) scale(.88)", opacity: 0 },
            ],
            { duration: 420, easing: "ease-in" },
        );
        if (cfg.motion === "full") fadeOut(u);
    }

    // The director. In Full show one signature effect plays at a time; everything else stays a quiet basic.
    let sigFree = 0;
    const scene = {
        act(p) {
            if (!stage || !p.u.el) {
                for (const e of p.loss) land(e, p.u, 0);
                for (const e of p.gain) land(e, p.u, 0, true);
                return;
            }
            const s = p.u,
                a = p.info,
                id = p.ab,
                full = cfg.motion === "full" && s.side === "party" && !quiet() && now() >= sigFree;
            const heals = p.gain.filter(e => e.u.el),
                hits = p.loss.filter(e => e.u.el);
            if (quiet()) {
                for (const e of hits) land(e, s, 0);
                for (const e of heals) land(e, s, 0, true);
                return;
            }
            if (a && /heal|revive/.test(a[1])) {
                if (full && heals.length) {
                    sigFree = now() + 2600;
                    lift(s);
                    SIG.rejuvenate(
                        s,
                        heals.map(e => e.u),
                    );
                } else step(s, 0, 6, 0);
                for (const e of heals) land(e, s, 180, true);
                return;
            }
            if (AURA[id]) {
                column(
                    B[s.side].filter(u => !u.dead && u.el),
                    AURA[id],
                );
                step(s, 0, 4, 0);
                return;
            }
            for (const e of heals) land(e, s, 320, true); // life stolen by the hit
            if (!hits.length) {
                if (a && a[1] === "buff") {
                    const x = s.x,
                        y = foot(s);
                    add(520, t =>
                        ring(U, x, y, s.s * (0.3 + 0.5 * out(t / 520)), 4 * (1 - t / 520), "#dde2f8", 1 - t / 520),
                    );
                }
                return;
            }
            if (full && SIG[id]) {
                sigFree = now() + 2600;
                lift(s);
                const left = hits.slice(),
                    at = (ms, u) => {
                        const i = left.findIndex(e => e.u === u);
                        if (i >= 0) land(left.splice(i, 1)[0], s, ms);
                    };
                try {
                    SIG[id](
                        s,
                        hits.map(e => e.u),
                        at,
                        id,
                    );
                } catch (error) {
                    warn(id, error);
                }
                // What an effect lands later by its own timer is still in the list then; whatever is left at the end lands anyway.
                later(1500, () => {
                    for (const e of left.splice(0)) land(e, s, 0);
                });
                return;
            }
            const style = a ? a[3] : s.style,
                el_ = a ? a[2] : s.dtype,
                kind =
                    style === "ranged"
                        ? "arrow"
                        : style === "magic" || style === "dragonbreath"
                          ? el_ === "nature"
                              ? "leaf"
                              : "orb"
                          : "slash",
                color = TINT[el_] || TINT[style] || "#fbb54b";
            if (kind === "slash") {
                step(s, 7, 32, 8);
                later(200, () => hits.forEach(e => slash(e.u, color, dirOf(s))));
                for (const e of hits) land(e, s, 200);
            } else {
                step(s, 7, 10, 0);
                for (const e of hits) {
                    later(110, () => shoot(s, e.u, kind, color, 290, kind === "orb" ? 12 : 16));
                    land(e, s, 400);
                }
            }
        },
        wave() {
            if (!mounted()) return;
            fillStage(true);
        },
        drop(u) {
            if (u.ca) u.ca.cancel();
            clearTimeout(u.ct);
            if (u.el) u.el.remove();
            if (u.plate) u.plate.remove();
            u.el = u.plate = u.q = null;
        },
    };

    // ---------------------------------------------------------------------------------------------------------------
    // Backdrops: flat layered shapes, muted a step below the characters, a few hues each
    // ---------------------------------------------------------------------------------------------------------------
    function drawTemple(R, E, side) {
        let t =
            '<rect width="1000" height="420" fill="#2b2458"/><path d="M0 40Q250 8 520 44T1000 30V130H0z" fill="#43306d"/><path d="M0 74Q220 46 480 78T1000 64V130H0z" fill="#6b3f78"/><path d="M0 98Q300 80 560 100T1000 92V130H0z" fill="#a0587a"/>';
        for (let i = 0; i < 46; i++)
            t += `<circle cx="${(R() * 1000) | 0}" cy="${(R() * 70) | 0}" r="${(R() * 1.4 + 0.5).toFixed(1)}" fill="#feecd2" opacity="${(0.35 + R() * 0.5).toFixed(2)}"/>`;
        if (!side) {
            t +=
                E(500, 62, 34, 34, "#e9c9a4") +
                E(511, 55, 24, 24, "#f5dfc0") +
                E(488, 72, 5, 5, "#d6ae8c") +
                E(505, 78, 3, 3, "#d6ae8c");
        }
        t +=
            '<path d="M0 118L90 84 160 108 250 78 340 112 430 96 540 114 640 88 720 110 820 76 910 106 1000 88V140H0z" fill="#3d3a70"/>';
        t += '<rect y="116" width="1000" height="304" fill="#34566b"/><path d="M0 116H1000V130H0z" fill="#4d7480"/>';
        if (!side) {
            for (let i = -40; i <= 40; i++)
                t += `<path d="M${500 + i * 62} 130L${500 + i * 210} 420" stroke="#2c4a5f" stroke-width="2"/>`;
            for (const y of [152, 184, 228, 288, 364])
                t += `<path d="M-1000 ${y}H2000" stroke="#2c4a5f" stroke-width="2"/>`;
        }
        if (!side) {
            t +=
                E(500, 276, 330, 104, "#2a4358") +
                E(500, 276, 318, 98, "#c29a58", 0.75) +
                E(500, 276, 308, 94, "#4b3f70") +
                E(500, 276, 238, 72, "#5b4a80") +
                E(500, 276, 232, 69, "#3c5f74");
        }
        if (!side) {
            t += '<g style="display:block" transform="translate(500 276) scale(1 .31)">';
            for (let i = 0; i < 8; i++)
                t += `<path d="M0 0L-26 -70 0 ${i % 2 ? -150 : -218} 0 0z" fill="#d3aa62" transform="rotate(${i * 45})" opacity=".85"/><path d="M0 0L26 -70 0 ${i % 2 ? -150 : -218} 0 0z" fill="#a67f4c" transform="rotate(${i * 45})" opacity=".85"/>`;
            t += "</g>";
        }
        for (const x of [70, 238, 762, 930])
            t += `<path d="M${x - 21} 128h42v10h-42z" fill="#8f7fa8"/><rect x="${x - 15}" y="20" width="30" height="108" fill="#a697bd"/><rect x="${x + 3}" y="20" width="12" height="108" fill="#8474a0"/><rect x="${x - 9}" y="20" width="3" height="108" fill="#bdb0cf"/><path d="M${x - 22} 10h44l-6 11h-32z" fill="#d3aa62"/><rect x="${x - 22}" y="4" width="44" height="7" fill="#b38a50"/>`;
        t += '<path d="M0 0H1000V6H0z" fill="#8f7fa8"/>';
        for (const x of [154, 846])
            t += `<path d="M${x - 26} 0h52v62l-26 18-26-18z" fill="#2f7a82"/><path d="M${x - 26} 0h12v62l-12 0z" fill="#3b939a"/><path d="M${x} 20l6 13 14 2-10 9 3 14-13-7-13 7 3-14-10-9 14-2z" fill="#e0bb74"/>`;
        return t;
    }
    function drawJungle(R, E, side) {
        let j =
            '<rect width="1000" height="420" fill="#7fb7a6"/><path d="M0 0H1000V52Q500 90 0 52z" fill="#5a9c98"/>' +
            (side ? "" : E(690, 52, 36, 36, "#f0dc9d", 0.9));
        for (let i = 0; i < 9; i++) j += E(i * 130 - 10, 92 + (i % 3) * 8, 88, 42, "#4a8a78");
        for (let i = 0; i < 10; i++) j += E(i * 118, 116 + (i % 2) * 8, 70, 34, "#37705c");
        for (const x of [150, 310, 700, 870])
            j += `<path d="M${x - 13} 0h26q-4 70 10 136h-46q14-66 10-136z" fill="#7a5a48"/><path d="M${x + 2} 0h11q-4 70 10 136h-20z" fill="#644838"/>`;
        for (let i = 0; i < 8; i++) j += E(i * 150 - 20, -4, 96, 30, i % 2 ? "#2f6350" : "#3c7a5e");
        j +=
            '<rect y="126" width="1000" height="294" fill="#4f8552"/><path d="M0 126H1000V142Q500 156 0 142z" fill="#629a5c"/>';
        if (!side)
            j +=
                '<path d="M380 134Q470 210 300 300T250 420H760Q770 330 660 270T600 134z" fill="#b08f5e"/><path d="M400 134Q500 210 350 300T320 420H690Q700 330 620 270T580 134z" fill="#c2a26e"/>';
        for (let i = 0; i < 34; i++) {
            const x = (R() * 1000) | 0,
                y = 160 + ((R() * 250) | 0);
            if (x > 270 && x < 740) continue;
            j += `<path d="M${x} ${y}q-9-9-11-19q9 4 11 12q1-13 5-20q4 9 1 20q5-8 11-9q-3 11-13 16z" fill="${i % 2 ? "#3f7048" : "#6fa961"}"/>`;
        }
        for (const [x, y, c] of [
            [252, 196, "#d8737a"],
            [760, 214, "#e0a94f"],
            [270, 372, "#e0a94f"],
            [738, 352, "#d8737a"],
        ])
            j +=
                `<path d="M${x - 4} ${y}h8l2 14h-12z" fill="#ece0c8"/><path d="M${x - 14} ${y + 2}q14-24 28 0z" fill="${c}"/>` +
                E(x - 4, y - 5, 2.4, 1.8, "#fff", 0.8) +
                E(x + 5, y - 3, 1.8, 1.4, "#fff", 0.8);
        return j;
    }
    // The other zones share one way of being drawn: sky, a light in it, two far rows, the floor, a clearing, props.
    //   sky [top, middle, low] · sun [x, y, r, color] · far [shape, back color, front color] · floor [base, lit edge, clearing, its middle]
    //   props [shape, color, second color] · dots: stars or drifting specks
    const LAND = {
        smelly_planet: {
            sky: ["#6f7a4a", "#8d9455", "#b3ad69"],
            sun: [300, 48, 26, "#e0d58c"],
            far: ["hills", "#5d6b45", "#4c5a3c"],
            floor: ["#6a6742", "#7d784c", "#8f8559", "#9d9365"],
            props: ["bin", "#5b6a78", "#7d8d99"],
        },
        swamp_planet: {
            sky: ["#3f5a5a", "#567570", "#7f9a80"],
            sun: [720, 46, 28, "#d5d9a6"],
            far: ["trees", "#3a5650", "#2d453f"],
            floor: ["#45604a", "#55735a", "#3b6a68", "#4c7f7a"],
            props: ["reed", "#7a9a55", "#8a5d3e"],
        },
        aqua_planet: {
            sky: ["#245a86", "#2f75a0", "#4b9ab5"],
            sun: [500, 10, 60, "#8fd0d8"],
            far: ["coral", "#2b6790", "#235578"],
            floor: ["#9b8d6b", "#b3a37b", "#c2b288", "#cdbf96"],
            props: ["coral", "#c76f79", "#d99a5c"],
            dots: "#bfe6ee",
        },
        gobo_planet: {
            sky: ["#8a5a48", "#ad7551", "#cf9a62"],
            sun: [250, 58, 30, "#f0cf8a"],
            far: ["tents", "#7a4d42", "#633d38"],
            floor: ["#8a6a48", "#9c7a53", "#a98a60", "#b5976b"],
            props: ["stake", "#6b4a35", "#a94f45"],
        },
        planet_of_the_eyes: {
            sky: ["#3f2b52", "#5c3763", "#86496d"],
            sun: [500, 58, 32, "#ead9d0"],
            far: ["spires", "#4f3260", "#3e284f"],
            floor: ["#5a3f63", "#6d4b71", "#7b587c", "#896487"],
            props: ["eye", "#e6dbe6", "#8a4f9c"],
        },
        sorcerers_tower: {
            sky: ["#26305e", "#34437a", "#5a5f96"],
            sun: [770, 46, 28, "#dfe3f6"],
            far: ["towers", "#3a4478", "#2d3562"],
            floor: ["#4a4f7c", "#5a608f", "#5f5a8e", "#6e699d"],
            props: ["crystal", "#6f9fd8", "#ac8fd4"],
            dots: "#dfe3f6",
        },
        bear_with_it: {
            sky: ["#7fa6bf", "#9dbdcb", "#c4d3cf"],
            sun: [280, 50, 28, "#f3ead0"],
            far: ["pines", "#6b8f95", "#4f7378"],
            floor: ["#6f8f66", "#82a274", "#a08d68", "#b09d78"],
            props: ["pine", "#3f6652", "#6b4d3a"],
        },
        golem_cave: {
            sky: ["#2d2b36", "#3a3743", "#4a4651"],
            sun: [500, 40, 46, "#6b5f58"],
            far: ["peaks", "#3f3b48", "#33303b"],
            floor: ["#57525c", "#67616b", "#706a72", "#7d767e"],
            props: ["crystal", "#d0914f", "#5fa8a6"],
            roof: "#24222c",
        },
        twilight_zone: {
            sky: ["#2c2550", "#573a6c", "#a65f70"],
            sun: [690, 58, 36, "#efc9a0"],
            far: ["graves", "#46325f", "#35274c"],
            floor: ["#4a4560", "#5a5470", "#625a72", "#6f667f"],
            props: ["grave", "#8f8a9c", "#6d6880"],
            dots: "#f1dfe0",
        },
        infernal_abyss: {
            sky: ["#3b1a26", "#6a2730", "#a84a36"],
            sun: [500, 60, 40, "#ee9a55"],
            far: ["peaks", "#5a232e", "#431b27"],
            floor: ["#4c2a30", "#5f343a", "#6f3d3c", "#814843"],
            props: ["ember", "#ee7f3f", "#33191f"],
            dots: "#f2a057",
        },
        dragon_planet: {
            sky: ["#5a7596", "#8296a8", "#c4b195"],
            sun: [300, 52, 30, "#f5e2b8"],
            far: ["peaks", "#5f7088", "#4c5a72"],
            floor: ["#7a7468", "#8c8576", "#988c78", "#a69a85"],
            props: ["bone", "#e3dac6", "#bfb39b"],
        },
        chimerical_den: {
            sky: ["#23323d", "#30454f", "#44625f"],
            sun: [500, 38, 50, "#5f8a7c"],
            far: ["peaks", "#2c404a", "#22323b"],
            floor: ["#4c5a55", "#5c6b64", "#6a7568", "#788474"],
            props: ["bone", "#d8d3c0", "#a9a48f"],
            roof: "#1b262e",
        },
        sinister_circus: {
            sky: ["#2e2145", "#4c2c56", "#7b3d5c"],
            sun: [250, 50, 26, "#ead8b4"],
            far: ["tents", "#5a2f58", "#452547"],
            floor: ["#6a4a5a", "#7e586a", "#a0785a", "#b58c69"],
            props: ["post", "#c9b27c", "#b24a55"],
            stripes: ["#a4434f", "#d9cba8"],
        },
        enchanted_fortress: {
            sky: ["#37507c", "#5673a0", "#95a5bd"],
            sun: [730, 48, 26, "#f3ead0"],
            far: ["castle", "#5d6d92", "#4a5779"],
            floor: ["#646a80", "#767c92", "#7d3f52", "#914b60"],
            props: ["banner", "#8d3f55", "#d3aa62"],
        },
        pirate_cove: {
            sky: ["#3f7fa0", "#66a3b4", "#b9cdb6"],
            sun: [440, 58, 30, "#f7e6b0"],
            far: ["sea", "#3a7a97", "#2f6684"],
            floor: ["#b89b6b", "#c9ad7b", "#d2b986", "#dcc696"],
            props: ["barrel", "#7a5236", "#c0a05c"],
        },
        plain: {
            sky: ["#2c3150", "#363c60", "#444b70"],
            sun: null,
            far: ["hills", "#383e62", "#2f3454"],
            floor: ["#3d4365", "#4a5075", "#474d72", "#525880"],
            props: null,
        },
    };
    const FAR = {
        hills: (c, d, E) =>
            [0, 1, 2, 3, 4, 5].map(i => E(i * 200, 128 + (i % 2) * 8, 150, 48, c)).join("") +
            [0, 1, 2, 3, 4, 5, 6].map(i => E(i * 170 - 30, 134, 120, 28, d)).join(""),
        peaks: (c, d) =>
            `<path d="M0 118L70 52 130 96 210 30 300 100 380 62 470 108 560 70 640 104 740 26 830 98 910 50 1000 110V140H0z" fill="${c}"/><path d="M0 128L110 86 190 122 290 80 390 124 520 98 640 126 760 82 860 122 1000 84V140H0z" fill="${d}"/>`,
        trees: (c, d, E) =>
            [60, 190, 330, 660, 800, 940]
                .map(
                    (x, i) =>
                        `<path d="M${x - 9} 20h18q-2 60 8 116h-34q10-56 8-116z" fill="${i % 2 ? c : d}"/>` +
                        E(x, 18, 74, 26, i % 2 ? d : c),
                )
                .join("") + [0, 1, 2, 3, 4, 5, 6].map(i => E(i * 170, 132, 110, 20, d)).join(""),
        pines: (c, d) =>
            Array.from({ length: 19 }, (_, i) => {
                const x = i * 56 - 8,
                    h = 62 + ((i * 37) % 34),
                    f = i % 2 ? c : d;
                return `<path d="M${x} ${132 - h}l24 ${h * 0.5}h-10l18 ${h * 0.5}h-64l18-${h * 0.5}h-10z" fill="${f}"/>`;
            }).join(""),
        coral: (c, d, E) =>
            [40, 180, 320, 480, 640, 800, 950]
                .map(
                    (x, i) =>
                        `<path d="M${x} 136q-6-50-30-70q26 6 32 34q2-40-4-66q22 26 18 68q8-24 30-30q-22 26-24 64z" fill="${i % 2 ? c : d}"/>`,
                )
                .join("") + E(500, 138, 560, 14, d),
        tents: (c, d) =>
            [90, 270, 730, 910]
                .map(
                    (x, i) =>
                        `<path d="M${x} ${30 + (i % 2) * 14}L${x + 92} 134H${x - 92}z" fill="${c}"/><path d="M${x} ${30 + (i % 2) * 14}L${x + 30} 134H${x - 30}z" fill="${d}"/><path d="M${x} ${30 + (i % 2) * 14}v-16l18 6-18 6z" fill="${d}"/>`,
                )
                .join("") + `<path d="M0 124h1000v12H0z" fill="${d}"/>`,
        spires: (c, d) =>
            Array.from({ length: 11 }, (_, i) => {
                const x = i * 100 + 6,
                    h = 50 + ((i * 53) % 56);
                return `<path d="M${x - 34} 136q26-20 30-${h}q8 ${h - 26} 38 ${h}z" fill="${i % 2 ? c : d}"/>`;
            }).join(""),
        towers: (c, d) =>
            [70, 200, 350, 640, 790, 930]
                .map((x, i) => {
                    const h = 70 + ((i * 41) % 40),
                        f = i % 2 ? c : d;
                    return `<path d="M${x - 17} 136v-${h}h34v${h}z" fill="${f}"/><path d="M${x - 24} ${136 - h}l24-34 24 34z" fill="${i % 2 ? d : c}"/><path d="M${x - 4} ${152 - h}h8v12h-8z" fill="#e6c982"/>`;
                })
                .join("") + `<path d="M0 126h1000v10H0z" fill="${d}"/>`,
        castle: (c, d) =>
            `<path d="M0 136V84h60V72h16v12h70V40h70v44h180V64h208v20h180V40h70v44h70V72h16v12h60v52z" fill="${c}"/>` +
            [181, 819]
                .map(
                    x =>
                        `<path d="M${x - 42} 42l42-40 42 40z" fill="${d}"/><path d="M${x - 5} 60h10v16h-10z" fill="#e6c982"/>`,
                )
                .join("") +
            `<path d="M440 136V98q60-44 120 0v38z" fill="${d}"/>` +
            Array.from(
                { length: 25 },
                (_, i) => `<path d="M${i * 41} 104h22v32h-22z" fill="${d}" opacity=".45"/>`,
            ).join(""),
        graves: (c, d, E) =>
            FAR.hills(c, d, E) +
            [120, 210, 330, 700, 820, 900]
                .map((x, i) => `<path d="M${x - 11} 124v-24q11-14 22 0v24z" fill="${i % 2 ? c : d}"/>`)
                .join("") +
            `<path d="M560 126l6-70-26-26 30 14 6-34 8 38 30-16-26 30 4 64z" fill="${d}"/>`,
        sea: (c, d, E, side) =>
            `<path d="M0 88H1000V136H0z" fill="${c}"/><path d="M0 104q60-8 120 0t120 0 120 0 120 0 120 0 120 0 120 0 120 0 120 0V136H0z" fill="${d}"/>${side ? "" : `<path d="M640 98h150l-20 24H664z" fill="#5b3f33"/><path d="M712 98V26h5v72z" fill="#5b3f33"/><path d="M720 32q46 22 8 58h-8zM708 38q-40 20-6 50h6z" fill="#e6dcc2"/>`}<path d="M0 96L60 50 130 60 190 108V136H0z" fill="#4f6b5a"/>`,
    };
    const PROP = {
        reed: (x, y, c, d) =>
            `<path d="M${x - 8} ${y}q-2-26-8-34M${x} ${y}V${y - 42}M${x + 8} ${y}q2-22 9-30" stroke="${c}" stroke-width="3" fill="none"/><path d="M${x - 3} ${y - 48}h6v16h-6z" fill="${d}"/>`,
        coral: (x, y, c) =>
            `<path d="M${x - 4} ${y}q0-14-14-20q12 0 15 7q0-18-4-26q12 8 11 24q4-10 13-11q-10 10-11 26z" fill="${c}"/>`,
        stake: (x, y, c, d) =>
            `<path d="M${x - 13} ${y}l3-36 5-8 5 8 1 36zM${x + 3} ${y}l1-28 5-7 5 7 2 28z" fill="${c}"/><path d="M${x - 13} ${y - 22}h30v5h-30z" fill="${d}"/>`,
        eye: (x, y, c, d) =>
            `<circle cx="${x}" cy="${y - 14}" r="14" fill="${c}"/><circle cx="${x + 3}" cy="${y - 15}" r="7.5" fill="${d}"/><circle cx="${x + 4}" cy="${y - 16}" r="3.5" fill="#2a1c36"/>`,
        crystal: (x, y, c, d) =>
            `<path d="M${x - 15} ${y}l4-24 7-8 5 32z" fill="${d}"/><path d="M${x - 5} ${y}l2-36 8-10 8 12 1 34z" fill="${c}"/><path d="M${x - 5} ${y}l2-36 8-10v46z" fill="#fff" opacity=".22"/>`,
        pine: (x, y, c, d) =>
            `<path d="M${x - 4} ${y}v-12h8v12z" fill="${d}"/><path d="M${x} ${y - 62}l16 24h-7l13 28h-44l13-28h-7z" fill="${c}"/>`,
        grave: (x, y, c, d) =>
            `<path d="M${x - 13} ${y}v-26q13-16 26 0v26z" fill="${c}"/><path d="M${x + 5} ${y}v-32q5 2 8 6v26z" fill="${d}"/><path d="M${x - 7} ${y - 20}h11v3h-11zM${x - 7} ${y - 13}h11v3h-11z" fill="${d}"/>`,
        ember: (x, y, c, d) =>
            `<path d="M${x - 22} ${y}l10-16 14-6 14 8 8 14z" fill="${d}"/><path d="M${x - 9} ${y - 2}l5-9 7 5 6-9 3 13z" fill="${c}"/>`,
        bone: (x, y, c, d) =>
            `<path d="M${x - 12} ${y}q-12-30 8-46q-8 24 2 46zM${x + 4} ${y}q-8-24 8-38q-5 20 3 38z" fill="${c}"/><path d="M${x - 5} ${y}q-7-22-1-38q-4 22 3 38z" fill="${d}"/>`,
        bin: (x, y, c, d) =>
            `<path d="M${x - 13} ${y - 26}h26l-3 26h-20z" fill="${c}"/><path d="M${x - 16} ${y - 31}h32v6h-32z" fill="${d}"/><path d="M${x + 16} ${y - 3}q14 6 22 1q-10-9-22-1z" fill="#a6b56a"/>`,
        post: (x, y, c, d) =>
            `<path d="M${x - 3} ${y}v-44h6v44z" fill="${c}"/><circle cx="${x}" cy="${y - 48}" r="8" fill="${d}"/><circle cx="${x - 2}" cy="${y - 50}" r="3" fill="#f3dfc0"/>`,
        banner: (x, y, c, d) =>
            `<path d="M${x - 2} ${y}v-66h4v66z" fill="${d}"/><path d="M${x + 2} ${y - 64}h26l-7 10 7 10h-26z" fill="${c}"/>`,
        barrel: (x, y, c, d) =>
            `<path d="M${x - 13} ${y}q-6-15 0-30h26q6 15 0 30z" fill="${c}"/><path d="M${x - 15} ${y - 24}h30v4h-30zM${x - 15} ${y - 10}h30v4h-30z" fill="${d}"/>`,
    };
    function drawLand(k, R, E, side) {
        const L = LAND[k];
        let s = `<rect width="1000" height="420" fill="${L.sky[0]}"/><path d="M0 46Q250 20 520 50T1000 38V140H0z" fill="${L.sky[1]}"/><path d="M0 88Q240 66 520 90T1000 80V140H0z" fill="${L.sky[2]}"/>`;
        if (L.dots)
            for (let i = 0; i < 34; i++)
                s += E(
                    (R() * 1000) | 0,
                    (R() * 90) | 0,
                    (R() * 1.6 + 0.6).toFixed(1),
                    (R() * 1.6 + 0.6).toFixed(1),
                    L.dots,
                    (0.3 + R() * 0.5).toFixed(2),
                );
        if (L.sun && !side) s += E(L.sun[0], L.sun[1], L.sun[2], L.sun[2], L.sun[3], 0.9);
        if (L.roof)
            s += `<path d="M0 0H1000V26L950 48 910 20 840 62 790 24 700 40 640 18 560 46 500 20 430 52 370 22 280 38 220 16 150 60 100 24 40 46 0 22z" fill="${L.roof}"/>`;
        s += FAR[L.far[0]](L.far[1], L.far[2], E, side);
        if (L.stripes)
            for (let i = 0; i < 20; i++) s += `<path d="M${i * 50} 0h50v20q-25 18-50 0z" fill="${L.stripes[i % 2]}"/>`;
        s +=
            `<rect y="128" width="1000" height="292" fill="${L.floor[0]}"/><path d="M0 128H1000V144Q500 158 0 144z" fill="${L.floor[1]}"/>` +
            (side ? "" : E(500, 284, 350, 108, L.floor[2]) + E(500, 288, 300, 88, L.floor[3]));
        for (let i = 0; i < 26; i++) {
            const x = (R() * 1000) | 0,
                y = (162 + R() * 246) | 0;
            s += E(x, y, (8 + R() * 16) | 0, (2 + R() * 3) | 0, L.floor[i % 2 ? 1 : 2], 0.7);
        }
        const mix = L.props && /crystal|coral/.test(L.props[0]);
        if (L.props)
            for (const [x, y, n] of [
                [428, 162, 0],
                [476, 152, 1],
                [548, 153, 0],
                [596, 163, 1],
                [404, 410, 1],
                [612, 406, 0],
            ])
                s += PROP[L.props[0]](x, y, L.props[mix && n ? 2 : 1], L.props[mix && n ? 1 : 2]);
        return s;
    }
    const drawn = {};
    function backdrop() {
        const k = cfg.backdrop === "plain" ? "plain" : themeOf();
        if (q.bgKey === k) return;
        q.bgKey = k;
        if (!drawn[k]) {
            let r;
            const R = () => (r = (r * 16807) % 2147483647) / 2147483647,
                E = (x, y, a, b, c, o = 1) =>
                    `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${c}" opacity="${o}"/>`;
            const one = side => {
                r = 7;
                return k === "constellation_temple"
                    ? drawTemple(R, E, side)
                    : k === "jungle_planet"
                      ? drawJungle(R, E, side)
                      : drawLand(LAND[k] ? k : "plain", R, E, side);
            };
            // A window wider than the picture shows more of the land on both sides: the same scenery mirrored, without
            // what there is only one of (the moon, the clearing, the ship).
            const more = one(true);
            // The middle picture is cut a little inside its edges, as one layer, so no line shows where the pictures meet.
            let floor = "";
            if (k === "constellation_temple") {
                for (let i = -40; i <= 40; i++) floor += `M${500 + i * 62} 130L${500 + i * 210} 420`;
                for (const y of [152, 184, 228, 288, 364]) floor += `M-1000 ${y}H2000`;
            }
            drawn[k] =
                `<mask id="mbs-cut" maskUnits="userSpaceOnUse" x="2" y="-1" width="996" height="422"><path d="M2-1H998V421H2z" fill="#fff"/></mask><g transform="translate(4) scale(-1 1)">${more}</g><g transform="translate(1996) scale(-1 1)">${more}</g><path d="${floor}" stroke="#2c4a5f" stroke-width="2"/><g mask="url(#mbs-cut)">${one(false)}</g>`;
        }
        q.bg.innerHTML = drawn[k];
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Settings menu
    // ---------------------------------------------------------------------------------------------------------------
    const ONCARD = [
        ["names", "Names"],
        ["dps", "DPS"],
        ["hpbar", "HP bar"],
        ["hp", "HP values"],
        ["mpbar", "MP bar"],
        ["mp", "MP values"],
        ["cast", "Cast bars"],
        ["buffs", "Buffs"],
    ];
    function applyLook() {
        stage.className = [
            cfg.motion === "off" ? "still" : cfg.motion,
            ...[...ONCARD.map(x => x[0]), "total", "emblem", "frame"].filter(k => !cfg[k]).map(k => "no-" + k),
        ].join(" ");
        backdrop();
        for (const u of units()) {
            u.buffHtml = u.dpsText = null;
            u.q.buffs.innerHTML = "";
            castBar(u);
        }
        layout();
        drawMeter();
    }
    function menu() {
        const line = (title, opts) => {
            const r = el("div", "line", `<span>${title}</span>`);
            r.setAttribute("role", "group");
            r.setAttribute("aria-label", title);
            for (const [text, on, f] of opts) {
                const b = el("button", "opt");
                b.type = "button";
                b.textContent = text;
                if (on) {
                    const s = () => b.setAttribute("aria-pressed", String(!!on()));
                    s();
                    q.syncs.push(s);
                }
                b.addEventListener("click", () => {
                    f();
                    save();
                    if (stage) {
                        q.syncs.forEach(x => x());
                        applyLook();
                    }
                });
                r.append(b);
            }
            return r;
        };
        const pick = (k, list) =>
                list.map(([v, text]) => [
                    text,
                    () => cfg[k] === v,
                    () => {
                        cfg[k] = v;
                    },
                ]),
            flip = list =>
                list.map(([k, text]) => [
                    text,
                    () => cfg[k],
                    () => {
                        cfg[k] = !cfg[k];
                    },
                ]);
        q.syncs = [];
        q.set.append(
            line(
                "Motion",
                pick("motion", [
                    ["full", "Full show"],
                    ["lively", "Lively"],
                    ["off", "Off"],
                ]),
            ),
            line(
                "Character cards",
                pick("cards", [
                    [true, "Show"],
                    [false, "Hide"],
                ]),
            ),
            line("On the cards", flip(ONCARD)),
            line(
                "Over the fight",
                flip([
                    ["total", "Party DPS"],
                    ["dmg", "Damage numbers"],
                    ["heal", "Heal numbers"],
                ]),
            ),
            line(
                "From the avatar shop",
                flip([
                    ["emblem", "Background as floor emblem"],
                    ["frame", "Border as plate frame"],
                ]),
            ),
            line(
                "Backdrop",
                pick("backdrop", [
                    ["zone", "Zone"],
                    ["plain", "Plain"],
                ]),
            ),
            line("Battle window", [
                [
                    "Default View",
                    null,
                    () => {
                        cfg.on = false;
                        unmount();
                        look();
                    },
                ],
            ]),
        );
    }

    // ---------------------------------------------------------------------------------------------------------------
    // In and out of the page
    // ---------------------------------------------------------------------------------------------------------------
    let broken = false,
        ro = null,
        stamp = "";
    const mounted = () => !!(stage && stage.isConnected && area && area.isConnected);
    const GEAR =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10 2h4l.6 2.7 1.9.8 2.4-1.5 2.8 2.9-1.5 2.4.8 1.8L24 11.700v1L21 14l-.8 1.900 1.500 2.400-2.800 2.800-2.400-1.500-1.900.8L14 23h-4l-.600-2.600-1.900-.8-2.400 1.500-2.800-2.800L3.800 15.900 3 14 .3 13.400V10.600L3 10l.8-1.900L2.300 5.700 5.100 2.900 7.500 4.400l1.900-.8zM12 8.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>';
    function mount(host) {
        if (!D.getElementById("mbs-css")) {
            const s = el("style");
            s.id = "mbs-css";
            s.textContent = CSS;
            (D.head || D.documentElement).append(s);
        }
        const back = host.querySelector("#mbs-back");
        if (back) back.remove();
        area = host;
        stage = el("section");
        stage.id = "mbs";
        stage.setAttribute("aria-label", "Battle scene");
        stage.innerHTML = `<svg class="bg" viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true"></svg><canvas class="layer"></canvas><div class="layer actors"></div><canvas class="layer over"></canvas><div class="epan"></div><div class="hud"><div class="total"><b></b><small><i>party </i>DPS</small><small class="secs" title="Time in combat the meter has counted" hidden></small><button type="button" class="mode" title="Switch between this run and all runs"></button><button type="button" class="reset" title="Start the meter again from zero">Reset</button></div><button type="button" class="gear" aria-label="Scene settings" aria-expanded="false">${GEAR}</button></div><div class="col party"></div><div class="col mobs"></div><div class="ext"></div><div class="layer pills"></div><div class="tip" hidden></div><div class="set" hidden></div>`;
        const f = s => stage.querySelector(s),
            cv = stage.querySelectorAll("canvas");
        Object.assign(q, {
            bg: f(".bg"),
            bgKey: null,
            under: cv[0],
            over: cv[1],
            actors: f(".actors"),
            party: f(".col.party"),
            mobs: f(".col.mobs"),
            ext: f(".ext"),
            epan: f(".epan"),
            pills: f(".pills"),
            tip: f(".tip"),
            set: f(".set"),
            tn: f(".total b"),
            secs: f(".secs"),
            mode: f(".mode"),
            gear: f(".gear"),
        });
        U = q.under.getContext("2d");
        O = q.over.getContext("2d");
        FX = [];
        drawing = false;
        sigFree = 0;
        hot = tipU = tipB = null;
        for (const c of [q.party, q.mobs]) {
            c.addEventListener("pointerover", overBuff);
            c.addEventListener("pointerleave", () => {
                if (tipB) {
                    tipB = null;
                    tip(null);
                }
            });
        }
        q.mode.addEventListener("click", () => {
            const s = stats();
            if (s) {
                s.mode();
                drawMeter();
            }
        });
        f(".reset").addEventListener("click", () => {
            const s = last && last.linked && stats();
            if (s) s.reset();
            else own.reset();
            drawMeter();
        });
        q.gear.addEventListener("click", () => {
            q.set.hidden = !q.set.hidden;
            q.gear.setAttribute("aria-expanded", String(!q.set.hidden));
        });
        stage.addEventListener("keydown", e => {
            if (e.key === "Escape" && !q.set.hidden) {
                q.set.hidden = true;
                q.gear.setAttribute("aria-expanded", "false");
                q.gear.focus();
                e.stopPropagation();
            }
        });
        const open = e => {
                if (e.target.closest(".buffs")) {
                    shut();
                    return;
                }
                const p = e.target.closest(".plate");
                hot = (B && B.party.find(u => u.plate === p)) || null;
                if (hot) {
                    q.ext.classList.add("on");
                    q.epan.classList.add("on");
                    stage.setAttribute("data-open", "");
                    drawMeter();
                }
            },
            shut = () => {
                hot = null;
                q.ext.classList.remove("on");
                q.epan.classList.remove("on");
                if (stage) stage.removeAttribute("data-open");
            };
        q.party.addEventListener("pointerover", open);
        q.party.addEventListener("pointerleave", shut);
        q.party.addEventListener("focusin", e => {
            if (e.target.matches(":focus-visible")) open(e);
        });
        q.party.addEventListener("focusout", shut);
        host.append(stage);
        host.setAttribute("data-mbs-on", "");
        menu();
        fillStage(false);
        applyLook();
        ro = new ResizeObserver(() => {
            try {
                layout();
            } catch (error) {
                warn("layout", error);
            }
        });
        ro.observe(stage);
    }
    function unmount() {
        if (ro) {
            ro.disconnect();
            ro = null;
        }
        for (const u of units()) scene.drop(u);
        if (area) area.removeAttribute("data-mbs-on");
        if (stage) stage.remove();
        const p = D.getElementById("mbs-pop");
        if (p) p.remove();
        D.documentElement.removeAttribute("data-mbs-meter");
        stage = area = U = O = null;
        FX = [];
        stamp = "";
    }
    // The wave's units on the stage: the party stays, the monsters are new.
    function fillStage(enter) {
        FX = [];
        q.pills.replaceChildren();
        tip(null);
        for (const u of units())
            if (!u.el) {
                make(u);
                if (enter && u.side === "mobs" && !u.dead)
                    anim(
                        u.el,
                        [
                            { opacity: 0, transform: quiet() ? "none" : "translateX(24px)" },
                            { opacity: 1, transform: "none" },
                        ],
                        { duration: 320, delay: u.i * 50, fill: "backwards", easing: "ease-out" },
                    );
            } else {
                paintName(u);
                bars(u);
                castBar(u);
                deadLook(u);
                dress(u);
            }
        q.party.replaceChildren(...B.party.map(u => u.plate));
        q.mobs.replaceChildren(...B.mobs.map(u => u.plate));
        backdrop();
        layout();
        drawMeter();
    }
    // Looked at a few times a second: is the battle window open, and is it one this script draws?
    function look() {
        try {
            if (stage && !mounted()) unmount();
            const host = stage ? area : D.querySelector('[class*="BattlePanel_battleArea__"]');
            if (!host) return;
            const fits = B && !broken && !host.querySelector('[class*="BattlePanel_guildPartyArea__"]');
            if (stage && (!cfg.on || !fits)) unmount();
            if (!stage && cfg.on && fits) {
                const n = s =>
                    host.querySelectorAll(`[class*="BattlePanel_${s}Area__"] [class*="CombatUnit_combatUnit__"]`)
                        .length;
                if (n("players") === B.party.length && n("monsters") === B.mobs.length) mount(host);
            }
            const back = host.querySelector("#mbs-back");
            if (!cfg.on && fits && !back) {
                ensureCss();
                const b = el("button");
                b.id = "mbs-back";
                b.type = "button";
                b.textContent = "Battle Scene";
                b.addEventListener("click", () => {
                    cfg.on = true;
                    save();
                    look();
                });
                host.append(b);
            } else if (back && (cfg.on || !fits)) back.remove();
            if (stage) {
                const s = !!(last && last.linked);
                if (s !== D.documentElement.hasAttribute("data-mbs-meter"))
                    D.documentElement.toggleAttribute("data-mbs-meter", s);
                const k = `${B.id}|${B.wave}|${themeOf()}`;
                if (k !== stamp) {
                    stamp = k;
                    backdrop();
                }
            }
        } catch (error) {
            broken = true;
            warn("the scene stopped; the game's own view is back until the page is reloaded", error);
            try {
                unmount();
            } catch (_e) {
                /* done */
            }
        }
    }
    function ensureCss() {
        if (!D.getElementById("mbs-css")) {
            const s = el("style");
            s.id = "mbs-css";
            s.textContent = CSS;
            (D.head || D.documentElement).append(s);
        }
    }

    hook();
    setInterval(look, 250);
    setInterval(() => {
        if (stage)
            try {
                drawMeter();
            } catch (error) {
                warn("meter", error);
            }
    }, 500);
    D.addEventListener("visibilitychange", () => {
        if (!D.hidden && stage)
            for (const u of units()) {
                u.shown = u.hp;
                u.shownSeq = ++seq;
                bars(u);
                castBar(u);
            }
    });
    // For the test page.
    W.__mbs = { v: 1, feed: m => onMessage(m), battle: () => B, cfg };
})();
