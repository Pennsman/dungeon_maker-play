/* enemydata.js: every enemy type, enemy and lair. The one place these numbers live. Written by enemies.html (tools/serve.py); hand edits are fine, the part after = must stay JSON.
   hp and atk are as designed: the game multiplies both by MINION_BUFF (core.js). atk = damage per second, rate = seconds between blows, speed 1.5 = a hero's walk.
   Lairs: count creatures, +1 per `per` spare tiles up to `extra` more; need c comfort, w warmth, b loot, a artifacts; dealt = it turns up as a card; hp / atk = only this lair's creatures. */
var ENEMY_DATA={"types":[
 {"id":"beasts","name":"Beasts","color":"#e0a060"},
 {"id":"undead","name":"Undead","color":"#a8f0c0"},
 {"id":"horde","name":"Horde","color":"#a8d05a"},
 {"id":"dragons","name":"Dragons","color":"#ff7a5a"},
 {"id":"elemental","name":"Elemental","color":"#7ad0ff"},
 {"id":"primordial","name":"Primordial","color":"#c08aff"},
 {"id":"arcana","name":"Arcana","color":"#ffd76a"},
 {"id":"swarm","name":"Swarm","color":"#d8c04a"},
 {"id":"undergrowth","name":"Undergrowth","color":"#7ae08a"},
 {"id":"murk","name":"Murk","color":"#8fb4a8"}],
"enemies":[
 {"id":"rat","name":"Rat","icon":"🐀","type":"beasts","size":"small","hp":2,"atk":4,"speed":1.9,"rate":1,"ability":"Arrives in packs; dodges half of all attacks.","lairs":[
  {"id":"rat_nest","name":"Rat Nest","icon":"🐀","rarity":"common","dealt":true,"count":3,"per":1,"extra":5,"w":1,"h":1,"need":{"c":0,"w":0,"b":1,"a":0},"prop":"a gnawed grain sack"}]},
 {"id":"bat","name":"Cave Bat","icon":"🦇","type":"beasts","size":"small","hp":3,"atk":2,"speed":2.4,"rate":1,"ability":"Flies fast and erratically; boulders and spikes pass beneath it.","lairs":[
  {"id":"bat_roost","name":"Bat Roost","icon":"🦇","rarity":"common","dealt":true,"count":3,"per":2,"extra":3,"w":1,"h":2,"need":{"c":0,"w":0,"b":0,"a":0},"prop":"a dripping roost"}]},
 {"id":"wolf","name":"Wolf","many":"Wolves","icon":"🐺","type":"beasts","size":"medium","hp":12,"atk":4,"speed":2.4,"rate":1,"ability":"Runs down fleeing heroes: the fastest thing in the dungeon.","lairs":[
  {"id":"wolf_den","name":"Wolf Den","icon":"🐺","rarity":"uncommon","dealt":true,"count":2,"per":3,"extra":2,"w":2,"h":2,"need":{"c":2,"w":1,"b":0,"a":0},"prop":"a den of bones and fur"}]},
 {"id":"bear","name":"Cave Bear","icon":"🐻","type":"beasts","size":"large","hp":28,"atk":6,"speed":1.5,"rate":1.5,"ability":"Enrages below half health: 1.5x damage, and physical attacks do nothing to it. Only magic still hurts.","lairs":[
  {"id":"bear_cave","name":"Bear Cave","icon":"🐻","rarity":"uncommon","dealt":true,"count":1,"per":5,"extra":1,"w":2,"h":2,"need":{"c":3,"w":0,"b":0,"a":0},"prop":"a hollow lined with leaves and bones"}]},
 {"id":"basilisk","name":"Basilisk","icon":"🦎","type":"beasts","size":"large","hp":46,"atk":7,"speed":1,"rate":1,"ability":"Every 15 s its stare turns a hero who can see it to stone. It does not wear off: a healer has to cleanse it.","lairs":[
  {"id":"basilisk_burrow","name":"Basilisk Burrow","icon":"🦎","rarity":"rare","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":2,"need":{"c":0,"w":2,"b":3,"a":0},"prop":"a burrow littered with stone limbs"}]},
 {"id":"chimera","name":"Chimera","icon":"🦁","type":"beasts","size":"large","hp":80,"atk":9,"speed":1.5,"rate":1.5,"ability":"Three heads: pounces from afar, bites 2 heroes at once and sets them on fire (3 damage per second for 3 s).","lairs":[
  {"id":"chimera_crag","name":"Chimera Crag","icon":"🦁","rarity":"epic","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":3,"need":{"c":3,"w":4,"b":4,"a":0},"prop":"a scorched crag"}]},
 {"id":"hydra","name":"Hydra","icon":"🐍","type":"beasts","size":"large","hp":115,"atk":7,"speed":0.8,"rate":2,"ability":"Bites 3 heroes at once and heals 2 HP per second. It grows another head at two thirds and at one third health, up to 5.","lairs":[
  {"id":"hydra_pool","name":"Hydra Pool","icon":"🐍","rarity":"legendary","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":3,"need":{"c":4,"w":0,"b":8,"a":1},"prop":"a black pool ringed with broken pillars"}]},
 {"id":"skeleton","name":"Skeleton","icon":"💀","type":"undead","size":"small","hp":5,"atk":3,"speed":1.3,"rate":1,"ability":"Plain undead soldiers.","lairs":[
  {"id":"skeleton","name":"Tomb","icon":"💀","rarity":"common","dealt":true,"count":2,"per":2,"extra":4,"w":1,"h":2,"need":{"c":0,"w":0,"b":0,"a":0},"prop":"a rack of old bones"},
  {"id":"bone_crypt","name":"Bone Crypt","icon":"⚰️","rarity":"uncommon","dealt":true,"count":3,"per":2,"extra":4,"w":2,"h":3,"need":{"c":1,"w":0,"b":2,"a":0},"hp":4,"prop":"three stacked sarcophagi","look":"skeleton"},
  {"id":"skeleton_legion","name":"Skeleton Legion","icon":"🛡️","rarity":"rare","dealt":true,"count":5,"per":2,"extra":4,"w":4,"h":2,"need":{"c":2,"w":0,"b":5,"a":0},"hp":4,"prop":"ranks of old soldiers","look":"skeleton"}]},
 {"id":"ghost","name":"Ghost","icon":"👻","type":"undead","size":"medium","hp":18,"atk":5,"speed":1.4,"rate":1,"ability":"Drifts through walls; non-magic attacks pass through it half the time. Boulders pass through it.","lairs":[
  {"id":"haunted_gallery","name":"Haunted Gallery","icon":"👻","rarity":"rare","dealt":true,"count":1,"per":4,"extra":1,"w":2,"h":2,"need":{"c":2,"w":0,"b":2,"a":0},"prop":"portraits whose eyes follow you"}]},
 {"id":"vampire","name":"Vampire Lord","icon":"🧛","type":"undead","size":"medium","hp":70,"atk":11,"speed":1.5,"rate":1,"ability":"Drinks 50% of the damage it deals. Calls 3 bats when a fight starts and 3 more below half health.","lairs":[
  {"id":"vampire_crypt","name":"Vampire Crypt","icon":"🧛","rarity":"legendary","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":2,"need":{"c":4,"w":0,"b":8,"a":1},"prop":"a crypt with a velvet coffin"}]},
 {"id":"goblin","name":"Goblin Raider","icon":"👺","type":"horde","size":"small","hp":6,"atk":4,"speed":1.5,"rate":1,"ability":"Cheap, quick little thieves.","lairs":[
  {"id":"goblin","name":"Goblin Warren","icon":"👺","rarity":"common","dealt":true,"count":3,"per":2,"extra":4,"w":2,"h":2,"need":{"c":2,"w":0,"b":4,"a":0},"prop":"a stolen-treasure nest"},
  {"id":"goblin_warren","name":"Goblin Warren","icon":"⛏️","rarity":"rare","dealt":true,"count":4,"per":2,"extra":4,"w":3,"h":3,"need":{"c":3,"w":0,"b":6,"a":0},"hp":7,"atk":4.5,"prop":"a looted warren","look":"goblin"}]},
 {"id":"snapjaw","name":"Snapjaw","icon":"🐊","type":"horde","size":"medium","hp":14,"atk":3.5,"speed":2.1,"rate":1,"ability":"Fast. Its jaws lock onto a hero, who cannot move from the spot until the Snapjaw dies.","lairs":[
  {"id":"snapjaw_kennel","name":"Snapjaw Kennel","icon":"🐊","rarity":"common","dealt":true,"count":2,"per":2,"extra":2,"w":1,"h":2,"need":{"c":0,"w":0,"b":1,"a":0},"prop":"a chain staked to the floor"}]},
 {"id":"sniper","name":"Goblin Sniper","icon":"🏹","type":"horde","size":"small","hp":5,"atk":4.5,"speed":1.4,"rate":1,"ability":"Shoots from up to 4.5 tiles away.","lairs":[
  {"id":"sniper_perch","name":"Sniper Perch","icon":"🏹","rarity":"uncommon","dealt":true,"count":2,"per":3,"extra":2,"w":2,"h":2,"need":{"c":1,"w":0,"b":2,"a":0},"prop":"a rickety perch of stolen crates"}]},
 {"id":"shaman","name":"Goblin Shaman","icon":"🪄","type":"horde","size":"small","hp":10,"atk":3,"speed":1.3,"rate":1,"ability":"While the shaman lives, every other Horde creature from its room or a room joined to it hits 30% harder. Its hexes slow heroes.","lairs":[
  {"id":"shaman_hut","name":"Shaman's Hut","icon":"🪄","rarity":"uncommon","dealt":true,"count":1,"per":4,"extra":0,"w":1,"h":2,"need":{"c":0,"w":0,"b":2,"a":0},"prop":"a bubbling pot and a pole of charms"}]},
 {"id":"troll","name":"Troll","icon":"🧌","type":"horde","size":"large","hp":50,"atk":12,"speed":1.05,"rate":2,"ability":"Regenerates 1 HP every second. Opens a fight by hurling a boulder (range 3.5): area damage and a 1.5 s stun.","lairs":[
  {"id":"troll","name":"Troll lair","icon":"🧌","rarity":"rare","dealt":true,"count":1,"per":4,"extra":2,"w":3,"h":3,"need":{"c":4,"w":3,"b":2,"a":0},"prop":"a bone cauldron"},
  {"id":"troll_cavern","name":"Troll Cavern","icon":"🪨","rarity":"epic","dealt":true,"count":2,"per":4,"extra":2,"w":3,"h":4,"need":{"c":7,"w":5,"b":4,"a":0},"prop":"a bone-strewn cavern","look":"troll"}]},
 {"id":"ogre","name":"Ogre","icon":"👹","type":"horde","size":"large","hp":45,"atk":15,"speed":1.05,"rate":2,"ability":"Sweeping blow: hits its target and one more hero beside it at full damage, knocking them back.","lairs":[
  {"id":"ogre","name":"Ogre lair","icon":"👹","rarity":"epic","dealt":false,"count":1,"per":4,"extra":2,"w":3,"h":3,"need":{"c":3,"w":0,"b":2,"a":0},"prop":"a giant bed"},
  {"id":"ogre_hall","name":"Grual Hall","icon":"🍖","rarity":"epic","dealt":true,"count":2,"per":4,"extra":2,"w":3,"h":4,"need":{"c":6,"w":2,"b":3,"a":0},"prop":"a long feasting table","look":"ogre"}]},
 {"id":"crawler","name":"War Crawler","icon":"🛞","type":"horde","size":"large","hp":130,"atk":11,"speed":0.7,"rate":2,"ability":"Rams heroes it spots from afar and hits 2 at once. When it falls apart, 4 goblins tumble out.","lairs":[
  {"id":"crawler_yard","name":"War Yard","icon":"🛞","rarity":"legendary","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":3,"need":{"c":2,"w":4,"b":9,"a":0},"prop":"a scrapyard and a greasy ramp"}]},
 {"id":"dragon","name":"Dragon","icon":"🐉","type":"dragons","size":"large","hp":45,"atk":14,"speed":1.05,"rate":3,"ability":"Breathes fire from range.","lairs":[
  {"id":"dragon","name":"Dragon lair","icon":"🐉","rarity":"common","dealt":false,"count":1,"per":6,"extra":1,"w":4,"h":4,"need":{"c":3,"w":3,"b":6,"a":0},"prop":"a hoard of gold"},
  {"id":"drake_roost","name":"Drake Roost","icon":"🦎","rarity":"epic","dealt":true,"count":1,"per":6,"extra":1,"w":3,"h":3,"need":{"c":2,"w":5,"b":8,"a":0},"hp":35,"atk":20,"prop":"a scorched roost","look":"dragon"},
  {"id":"elder_dragon","name":"Elder Dragon Sanctum","icon":"🐲","rarity":"legendary","dealt":true,"count":1,"per":6,"extra":1,"w":4,"h":4,"need":{"c":5,"w":6,"b":14,"a":1},"hp":95,"atk":30,"prop":"a mountain of gold","look":"dragon"}]},
 {"id":"kobold","name":"Kobold","icon":"🐲","type":"dragons","size":"small","hp":5,"atk":3.5,"speed":1.7,"rate":1,"ability":"Small, quick and many.","lairs":[
  {"id":"kobold_den","name":"Kobold Den","icon":"🐲","rarity":"common","dealt":true,"count":3,"per":2,"extra":4,"w":1,"h":2,"need":{"c":0,"w":0,"b":1,"a":0},"prop":"a tiny shrine to a big dragon"}]},
 {"id":"mimic","name":"Mimic","icon":"📦","type":"arcana","size":"medium","hp":30,"atk":8,"speed":1.1,"rate":1,"ability":"Looks like a treasure chest until a hero loots its room or comes close; its first bite holds the hero for 2 s.","lairs":[
  {"id":"mimic_hoard","name":"Mimic Hoard","icon":"📦","rarity":"rare","dealt":true,"count":1,"per":2,"extra":0,"w":1,"h":1,"need":{"c":0,"w":0,"b":3,"a":0},"prop":"a lonely treasure chest"}]},
 {"id":"spider","name":"Giant Spider","icon":"🕷️","type":"swarm","size":"medium","hp":16,"atk":4,"speed":1.6,"rate":1,"ability":"Spits webs from range (3.5): the hero moves at half speed for 4 s. Every 7 s.","lairs":[
  {"id":"spider_nest","name":"Spider Nest","icon":"🕷️","rarity":"uncommon","dealt":true,"count":1,"per":4,"extra":1,"w":2,"h":2,"need":{"c":0,"w":0,"b":2,"a":0},"prop":"a web-choked nest"}]},
 {"id":"slime","name":"Sewer Slime","icon":"🟢","type":"murk","size":"small","hp":9,"atk":2.5,"speed":0.95,"rate":1,"ability":"Bursts when it dies: heroes nearby move at half speed for 4 s.","lairs":[
  {"id":"sewer_sump","name":"Sewer Sump","icon":"🟢","rarity":"common","dealt":true,"count":2,"per":2,"extra":3,"w":1,"h":2,"need":{"c":0,"w":0,"b":0,"a":0},"prop":"a rusted, overflowing drain"}]},
 {"id":"gloom","name":"Gloomling","icon":"🌑","type":"murk","size":"small","hp":4,"atk":3,"speed":1.8,"rate":1,"ability":"A scrap of living shadow. Half of all attacks miss it in a room without lights; only 15% miss in a lit one.","lairs":[
  {"id":"gloom_corner","name":"Lightless Corner","icon":"🌑","rarity":"common","dealt":true,"count":3,"per":2,"extra":3,"w":1,"h":2,"need":{"c":0,"w":0,"b":0,"a":0},"prop":"a corner no torch reaches"}]},
 {"id":"dustdevil","name":"Dust Devil","icon":"🌪️","type":"murk","size":"medium","hp":13,"atk":3.5,"speed":2,"rate":1,"ability":"A whirl of bone dust and grit. While it spins, half of all projectiles aimed at anyone in its room are blown off course. Boulders and spikes pass beneath it.","lairs":[
  {"id":"dust_hollow","name":"Dust Hollow","icon":"🌪️","rarity":"uncommon","dealt":true,"count":2,"per":3,"extra":2,"w":2,"h":2,"need":{"c":0,"w":0,"b":1,"a":0},"prop":"a drift of bone dust and grit"}]},
 {"id":"drip","name":"Murk Drip","icon":"💧","type":"murk","size":"medium","hp":14,"atk":4,"speed":1.1,"rate":1,"ability":"Creeps along the ceiling, unseen, until it hangs over a hero. Then it drops: double damage, a 1 s hold, and shadows in the eyes for 4 s.","lairs":[
  {"id":"weeping_ceiling","name":"Weeping Ceiling","icon":"💧","rarity":"uncommon","dealt":true,"count":2,"per":3,"extra":2,"w":1,"h":2,"need":{"c":0,"w":0,"b":1,"a":0},"prop":"a dark, dripping stain on the ceiling"}]},
 {"id":"cube","name":"Gelatinous Cube","icon":"🧊","type":"murk","size":"large","hp":100,"atk":6,"speed":0.6,"rate":2,"ability":"Slow. Its hits engulf the hero for 2.5 s and dissolve up to 15 gold from their bag back onto the floor.","lairs":[
  {"id":"cube_pit","name":"Gelatinous Cube","icon":"🧊","rarity":"rare","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":3,"need":{"c":0,"w":2,"b":5,"a":0},"prop":"a slick, dissolving pit"}]},
 {"id":"hunter","name":"Blind Hunter","icon":"🫥","type":"murk","size":"large","hp":75,"atk":10,"speed":1.15,"rate":2,"ability":"Sucks all light, natural and magic, out of the room it stands in. In that darkness everyone but the hunter misses half their attacks. Its blows knock heroes back.","lairs":[
  {"id":"hunter_den","name":"Blind Hunter's Den","icon":"🫥","rarity":"epic","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":2,"need":{"c":2,"w":0,"b":5,"a":0},"prop":"a den where every candle has gone out"}]},
 {"id":"greatslime","name":"Great Slime","icon":"🫧","type":"murk","size":"large","hp":95,"atk":9,"speed":0.6,"rate":2,"ability":"Its wave hits 3 heroes and slows them. When it dies it splits into 2 slimes, and each of those splits again.","lairs":[
  {"id":"slime_well","name":"Great Slime Well","icon":"🫧","rarity":"legendary","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":3,"need":{"c":0,"w":3,"b":8,"a":1},"prop":"an old well filled to the brim with slime"}]},
 {"id":"midslime","name":"Split Slime","icon":"🫧","type":"murk","size":"medium","hp":26,"atk":5,"speed":0.8,"rate":1.5,"ability":"Splits into 2 Sewer Slimes when it dies.","lairs":[]},
 {"id":"imp","name":"Imp","icon":"😈","type":"","size":"small","hp":3,"atk":2.5,"speed":1.5,"rate":1,"ability":"Wings (but cannot fly). Every hit sets the hero on fire: 1 damage per second for 3 s.","lairs":[
  {"id":"imp_nest","name":"Imp Nest","icon":"😈","rarity":"common","dealt":true,"count":3,"per":2,"extra":4,"w":2,"h":2,"need":{"c":0,"w":1,"b":1,"a":0},"prop":"a nest of imps","look":"goblin"}]},
 {"id":"minotaur","name":"Minotaur","icon":"🐂","type":"","size":"large","hp":55,"atk":9,"speed":1.3,"rate":2,"ability":"Charges a hero it spots more than 1.6 tiles away: double damage, knockback and a 1 s stun.","lairs":[
  {"id":"minotaur_pen","name":"Minotaur Pen","icon":"🐂","rarity":"rare","dealt":true,"count":1,"per":4,"extra":0,"w":3,"h":3,"need":{"c":3,"w":0,"b":4,"a":0},"prop":"a bull pen with a broken gate"}]},
 {"id":"medusa","name":"Medusa","icon":"🐍","type":"","size":"medium","hp":40,"atk":7,"speed":1.2,"rate":1,"ability":"Stone gaze (range 4, every 7 s): the hero she stares at is turned to stone for 3 s.","lairs":[
  {"id":"medusa_garden","name":"Medusa's Garden","icon":"🐍","rarity":"epic","dealt":true,"count":1,"per":4,"extra":0,"w":2,"h":3,"need":{"c":3,"w":0,"b":6,"a":0},"prop":"a garden of stone heroes"}]},
 {"id":"kraken","name":"Kraken","icon":"🐙","type":"","size":"large","hp":60,"atk":8,"speed":0.45,"rate":1.5,"ability":"Lurks in its flooded pool: slow and huge, its tentacles lash its target and one more hero beside it at full damage.","lairs":[
  {"id":"kraken_pool","name":"Kraken Pool","icon":"🐙","rarity":"rare","dealt":true,"count":1,"per":4,"extra":0,"w":2,"h":2,"need":{"c":2,"w":0,"b":3,"a":0},"prop":"a dark flooded pool"}]}]};
