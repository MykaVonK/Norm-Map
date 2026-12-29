NORM MAPA
=========
Version 1.01
A live second-monitor map for War Thunder's Nuclear Escalation mode.

It draws the game's original map picture with your aircraft and the units the
game lists on its own local map page (http://localhost:8111), and adds the SAM
sites, early-warning radars, short-range AA and their ranges. It does not read
the game's memory, change game files or draw over the game.

Maps: Archipelago, Kamchatka, Northern Islands, South Eastern City
(standard and mirrored missions, every BR bracket).


REQUIREMENTS
------------
- Python 3 (https://www.python.org/downloads/ - on Windows tick
  "Add python.exe to PATH").
- Chrome or Edge.


START
-----
1. Double-click "Start Norm Mapa.bat". A console window opens, and the map
   opens in your browser at http://localhost:8766. Keep the console open.
2. Drag the browser window to your second monitor.
3. Join a match. The map appears by itself, usually within a few seconds.


THE MAP
-------
- Mouse wheel: zoom, up to 200x (as deep as the game's own map was seen to go).
  Drag: move the map. "Follow me" keeps you in the middle, "Whole map" shows
  everything.
- Focus mode (switch beside its title): when you set a point of interest
  in the game, the map flies to it at the deepest zoom. After 5 to 30 seconds (set
  with the slider), or when the marker is gone, the view you had before comes back.
  The wheel still zooms and starts the time again. Dragging the map, "Follow me" or
  "Whole map" let go at once. Each new marker focuses again.
- Click a target to choose it, as many as you like; click it again to let it go. Targets
  are SAM sites, early-warning radars and other enemy things that stand still: depots,
  strongholds, storage, their SPAA, short-range AA and airfields.


SIDE PANEL
----------
Language
- The menu at the top changes the language (20, the same as in the game).

Offline map
- Shows any map without a match, or without the game running: choose the map, the side
  and the BR bracket under "Mission". You see SAM sites, radars, short-range AA,
  airfields and the planned units (depots, strongholds, ship routes and so on) from the
  mission files. Nothing on it is live. Your switches decide what is shown, but
  "Display all units" need not be on.
- When a match starts, the live map takes over by itself, with the view you had there.
  Choosing another map during a match opens that one offline.

Mission
- The map is found by itself when a match starts.
- Redfor / Bluefor: Redfor faces NATO SAMs (SAMP/T), Bluefor faces Soviet SAMs
  (S-300). Click to switch. Check this one yourself: it is not detected.
- Sides standard / mirrored is found from the airfield colours. Your own click
  wins until the next match.
- BR bracket: chooses which vehicles each site has (BR is approximate:
  1 + rank / 3). Choose it yourself.

Units from the game
- Separately for Ally and Enemy: aircraft, ships, air defence, airfields, ground
  units. Everything the game does not draw in red counts as Ally. Each side can be
  folded away and has one switch for all its units, beside its name; your choices
  below it are kept. The symbol of each kind stands beside its switch. Buildings,
  cargo trucks, SPAA, light and medium tanks, SPGs and ships have the symbols of the
  in-game map.
- Ships and aircraft carriers are recognised by being on water: the game lists them
  with the symbol of a ground unit or as a very short airfield.
- "Air defence" shows the SHORADs of the frontline: convoys, strongholds, depots. Those
  guarding airfields, SAM sites and radars belong to "Short-range AA" under "Air
  Defence" (for your own side also tick "Friendly sites too").
- The game does not name every ground unit: buildings, radars, missile launchers and
  some vehicles look the same in its list. Norm Mapa tells them apart by where they
  stand and whether they drive, so a wrong symbol is possible now and then.
- "Display all units" (folded; its switch turns it on): also shows what the mission
  files place on the map: strongholds, depots, ammo and fuel storage with their SPAA
  (exact places), ships (their patrol route) and rocket and missile launchers (the
  area where they appear; they drive on from there). Squares are buildings, such as
  depots and storage. When the game shows a building of the other side on such a spot,
  the front has moved: the planned place is then hidden for the rest of the match.
  They are all drawn fainter than units the game lists. These are planned positions,
  the same in every match: the program cannot know where an unspotted unit is right
  now or whether it has been destroyed. Players are never included. The Ally and Enemy
  switches apply here too.

Measuring
- Distance to every SAM site, or "Line of sight to chosen target": a yellow line with
  the distance to each target you clicked.
- Safe launch range: beyond this distance enemy air defence starts ignoring the
  munitions. Rings at JSOW 60 km, SDB 65 km, Kh-69/GB6A 90 km, each with the weapon's
  estimated flight time to the ring if you launched now, or "out of reach now". With
  targets chosen the rings show no times: the targets have their own.
  The SDB ring shows it for the GBU-39 or GBU-53 only when you ticked that bomb. The
  Kh-69/GB6A ring shows one time for each missile. The Kh-69/GB6A switch
  has two options of its own. "Absolute safe launch zone": green stripes over every
  place at least 101 km from all enemy SAM sites, whichever sites you have switched
  on; they start at 101 km and reach full strength 4 km (small maps) or 8 km (big
  maps) further in, and short-range AA is not counted. "Extended safe range": a
  yellow 101 km ring around each SAM site you choose, with a light on its far side.
  The 90 km ring is hidden while these yellow rings are on the map.
- "Launch cue": the rings are the closest you should get to the target, so the cue
  comes 4 km earlier: with the 65 km ring on it starts 69 km from your point of
  interest or a chosen target, shows "LAUNCH" with the time left until 65 km, and a
  voice says "Launch, launch" after two beeps (two voices to choose from,
  with a volume slider). It needs
  your nose within 45 degrees of the target. If the bomb would not get there from your
  height and speed, it says so and stays silent. After a restart of the page, click on
  it once: browsers keep a page silent until then. With a point of interest or a
  chosen target ahead of you, the ring turns into two arcs towards the closest one:
  the ring distance and a dashed one 4 km further out. When the dashed arc reaches the
  target it stops there and turns green: launch before the inner arc gets there too.
  Then both go on to the next target further away. After the last one, or when the
  targets are behind you, the ring comes back.
- Chosen targets get the cue, the arcs and the times also when "Line of sight to
  chosen target" is off; that switch only draws the yellow line.
- The arcs are red, and the voice silent, while the bomb would not reach the target from
  your height and speed. This is worked out for every ring that is switched on, also
  without "Live weapon reach estimate". Climb or speed up until they change colour.
- The voice speaks up to three times per target while there is time before the ring
  distance. When the arcs go on to the next target, it starts again for that one.
- "Live weapon reach estimate", an option of the JSOW and SDB rings: an arc ahead of
  you, worked out about once a second from your height, speed and climb (from the
  game's local data) with a small flight simulation, compared with the game's own launch
  simulator and with real flights. It is an estimate for a target at sea level straight
  ahead. Drop closer than the arc. It is never drawn further out than 90
  km. The text of every ring moves along it to stay in view. The text on the arc gives
  the bomb's flight time to that distance (minutes:seconds). Your point of interest
  (corners of a red square) shows its distance and a launch cue for the Kh-69/GB6A ring and
  each bomb with live reach on: "in range in 0:45" if you keep flying as you do now,
  then "IN RANGE" with the time to the hit. The targets you chose with a click show
  the same. The Kh-69 and GB6A reach every target on the map, so they always show their
  time to the hit: the first is the Kh-69, the second the GB6A.
- Fuel to get home: fuel left, how long and how far it lasts at your present use, and
  the distance and time to the nearest friendly airfield. A yellow line means
  turn home, a red one not enough fuel. The
  line has a switch of its own. It needs a few seconds to measure your use
- Threat heat map: red stripes where friendly aircraft were shot down by players in
  the last 5 minutes (a slider sets 1 to 10). One loss gives a small faint spot (8 km
  across), two within 15 km a clearer one (14 km), three or more a strong one (20 km).
  It can also name the aircraft that scored the kills. They were not necessarily
  close: missiles reach far. The place comes from a friendly marker that disappears at
  the moment of a kill in the battle log, so a spot can be wrong now and then. Kills
  by AI units do not count
- Right-click a SAM site to disable it, for example when it is destroyed: it turns grey,
  loses its rings and no longer counts for the 101 km zone. Right-click again to bring
  it back. A new match enables all of them
- The nearest enemy aircraft, up to 4: a soft light and a line with distance and
  azimuth. The nearest has a solid line, the next ones dashes that get sparser;
  the line is fainter (45 %) when the target flies away from you. The colour can
  be chosen.
All distances are measured over the ground, without height.

Measuring: Munition tracker
- Shows where a bomb or missile you launched should be now: a picture of it, in
  the colour of its range ring, with its way and the time to the hit. It
  is an ESTIMATE: the game does not tell where your munition is. Complex launches are not supported (sharp manoeuvres during the
  launch, a new target in flight, steering by hand).
- Switch it on, choose the munition, click "Launch key" and press the key or mouse
  button you launch with in the game (no joystick buttons). Windows only.
- Norm Mapa asks Windows about this one key only, and only while the tracker is on and
  the map is open. Nothing is stored or sent. It cannot know whether something really
  left the aircraft, so do not use a key you also type with.
- Choose targets, or set a point of interest, then launch. The flight is worked out from
  your position, direction, speed, height and climb at that moment, with the turn towards
  a target off your nose. Too early or too late counts too: it falls short or misses.
- Several targets ahead of you (within 45 degrees of the nose; any direction for the Kh-69
  and GB6A):
  the closest one gets its munition first, the others a faint ghost. Press again and the
  next target gets its own launch. If you turn away or dive without pressing again, the
  one press counts for all of them and the ghosts become solid.
- Warm air is thinner, so bombs fly faster through it. Norm Mapa measures the air of each
  map from your indicated and true air speed, after a few seconds of flight.
- Glide bombs end at the height of their target: the higher it stands, the sooner they
  are down and the less far they reach (about 7 km less for a GBU-39 per 1000 m). This
  works on Archipelago, Kamchatka and South Eastern City. There are no heights for
  Northern Islands yet, so there every target counts as at sea level. The launch cue and
  the times at a target use the same heights; the arcs ahead of you do not.
- The Kh-69 and GB6A follow the ground: about 600 m above it, climbing 15 degrees at most.
  Hills make them slower, and the time to the hit counts that in. Both were compared with
  the game's own launch simulator, the Kh-69 also with one flight in a match.
- Kamchatka: the missiles cannot climb steeply enough for the big summits and fly into them.
  A red triangle marks where that would happen, and the text beside your target or the
  munition says so. With the Kh-69/GB6A ring on you see it before the launch. It is an
  estimate from heights that are only good to about 100 m, so only flights well into a
  summit count, not those over the slopes. Before the launch a red line from you to the
  triangle flashes for 5 seconds, then rests for 15, until you launch or no mountain is in
  the way any more.
- "dive" beside the time: a glide bomb is close to the target and goes down steeply now. It
  is already above it on the map, but has not hit yet.
- Each munition also has a small window at the left edge of the page: target, time and
  distance left, and how far it has come. They stay there wherever the map is looking.
  "–" folds a window to one line, "×" removes the munition, also from the map, and it
  no longer counts as a hit. "Munitions" above them folds all of them away. Click anywhere
  else on a window and its munition flashes on the map with its way for 1.5 seconds, while
  everything else fades.
- While the tracker is on, the buttons at the top left choose the munition you launch.
- "Clear munitions" removes them all.

Air Defence
- Enemy sites are red; tick "Friendly sites too" to see yours in blue.
  Triangle = launcher, square or diamond = radar, the in-game SPAA symbol = short-range AA.
- The short-range AA beside a SAM site shows only when you zoom in very close, so that a
  click on the site does not hit it. It also shows when that site is disabled, destroyed or
  switched off.

Automatic target management
- A SAM site or another target, except an airfield, turns grey when your munition has
  arrived. One is enough: a salvo is a single press of the launch key. The last five are
  listed there.
- This is an estimate and needs the munition tracker. The game does not say what a munition
  hit, so one that missed or was shot down counts as well, and kills by others do not.
  A grey SAM site no longer counts for the safe zone: look before you rely on it.
- Right-click a grey SAM site or target to bring it back.
- "Unselect targets 20 s after a launch" lets go of the targets that were chosen when you
  launched; needs the munition tracker, because of its launch key.

Side panel
- The small arrow at the right edge of the map folds the side panel away and brings it back.
- Language: the menu at the top, also in the welcome window. The texts are in
  js/lang.js (Russian) and data/lang (all others); vehicle names come from the game files. Corrections are welcome.

Check for updates
- Every time you open it, Norm Mapa asks GitHub for the number of the newest release. When
  it is newer than yours, a notice shows at the top of the side panel and beside your
  version number at the top left of the map. The version shows there while Norm Mapa waits
  for a match and on the offline map, not in a match. Nothing is downloaded or installed:
  get the zip from the release page, close the console window and unzip it
  over the old folder. Your settings stay.
- Apart from the game's own local page, this is the only time Norm Mapa contacts anything.
  Your settings and match data are not sent; GitHub sees your IP address, as with any website.
  Switch it off and it never asks by itself.
- To see what the notice looks like, open http://localhost:8766/?show-update


GOOD TO KNOW
------------
- Live positions are only known for units the game itself lists on its local map page.
- Site positions come from the mission files of game version 2.63.0.48
  (28 December 2026). A destroyed site stays on the map.
- The map pictures are the originals from the game's own files
  (locations_maps.dxp.bin). During a match they are compared with the picture the
  game gives out; if an update has changed a map, the game's picture is used
  instead (saved in maps/live). Keep these pictures for your own use.
- "Waiting for a match" during a match: open http://localhost:8111 in the
  browser. If that page is empty too, the game is not giving out map data.

Map pictures: War Thunder's own game files (locations_maps.dxp.bin),
(c) Gaijin Entertainment.
Heights of the ground: worked out from the contour lines of WT-MAP-ANALYZE
(ShioUmiusi, MIT licence), read from the game's level files.
The licence text is in the data folder.
Launch voices: computer-generated with Kokoro (open model, Apache 2.0 licence).
Positions: War Thunder Datamine (gszabi99) via the Nuclear Thunder Interactive
Map data (majorlier).

War Thunder, its maps and map pictures belong to Gaijin Entertainment. Norm Mapa is
an unofficial fan project and is not affiliated with Gaijin.

Vibecoded by @myka_von_k
