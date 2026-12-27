NORM MAP
========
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
1. Double-click "Start Norm Map.bat". A console window opens, and the map
   opens in your browser at http://localhost:8766. Keep the console open.
2. Drag the browser window to your second monitor.
3. Join a match. The map appears by itself, usually within a few seconds.


THE MAP
-------
- Mouse wheel: zoom, up to 200x (as deep as the game's own map was seen to go).
  Drag: move the map. "Follow me" keeps you in the middle, "Whole map" shows
  everything.
- Click a SAM site to choose it, click it again to let go.


SIDE PANEL
----------
Mission
- The map is found by itself when a match starts.
- Redfor / Bluefor: Redfor faces NATO SAMs (SAMP/T), Bluefor faces Soviet SAMs
  (S-300). Click to switch. Check this one yourself: it is not detected.
- Sides standard / mirrored is found from the airfield colours. Your own click
  wins until the next match.
- BR bracket: chooses which vehicles each site has (BR is approximate:
  1 + rank / 3). Choose it yourself.

Units from the game
- Separately for Ally and Enemy: aircraft, ships, air defence, airfields, ground units. Everything the game does not draw in red
  counts as Ally. Each side can be folded away and has one switch for all its
  units, beside its name; your choices below it are kept. The symbol of each kind
  stands beside its switch. Buildings, cargo trucks, SPAA, light and medium tanks,
  SPGs and ships have the symbols of the in-game map.
- "Show all units, spotted or not": also shows what the mission files place on the
  map: strongholds, depots, ammo and fuel storage with their SPAA (exact places),
  ships (their patrol route) and rocket and missile launchers (the area where they
  appear; they drive on from there). The larger squares are depots and storage.
  They are all drawn fainter than units the game lists. These are planned
  positions, the same in every match: the program cannot know where an unspotted
  unit is right now or whether it has been destroyed. Players are never
  included. The Ally and Enemy switches apply here too.

Measuring
- Distance to every SAM site, or a yellow line with the distance to the chosen one.
- Distance rings: JSOW 60 km, SDB 65 km, Kh-69 90 km, each with the weapon's
  estimated flight time to the ring if you launched now, or "out of reach now". The
  Kh-69 time uses the cruise speed from its game file (280 m/s). The Kh-69 switch
  has two options of its own. "Absolute safe launch zone": green stripes over every
  place at least 101 km from all enemy SAM sites, whichever sites you have switched
  on; they start at 101 km and reach full strength 4 km (small maps) or 8 km (big
  maps) further in, and short-range AA is not counted. "Extended safe range": a
  yellow 101 km ring around the SAM site you choose, with a light on its far side.
- "Live weapon reach estimate", an option of the JSOW and SDB rings: an arc ahead of you, worked out
  about once a second from your height, speed and climb (from the game's local
  data) with a small flight simulation. It is an estimate for a target at sea level
  straight ahead: the wing lift (CyK 2.2) is not confirmed, so it can be off by a
  third or more. Drop closer than the arc. It
  is never drawn further out than 90 km. The text of every ring moves along it to stay
  in view. The text on the arc gives the
  bomb's flight time to that distance (minutes:seconds).
  Your point of interest (corners of a red square) shows its distance and, for each
  bomb switched on, the bomb's flight time to it, or "out of reach".
- The nearest enemy aircraft, up to 4: a soft light and a line with distance and
  azimuth. The nearest has a solid line, the next ones dashes that get sparser;
  the line is fainter (45 %) when the target flies away from you. The colour can
  be chosen.
All distances are measured over the ground, without height.

Sites and ranges
- Enemy sites are red; tick "Friendly sites too" to see yours in blue.
  Triangle = launcher, square or diamond = radar, purple hexagon = short-range AA.


GOOD TO KNOW
------------
- Live positions are only known for units the game itself lists on its local map page.
- Site positions come from the mission files. A destroyed site stays on the map.
- The map pictures are the originals from the game's own files
  (locations_maps.dxp.bin). During a match they are compared with the picture the
  game gives out; if an update has changed a map, the game's picture is used
  instead (saved in maps/live). Keep these pictures for your own use.
- "Waiting for a match" during a match: open http://localhost:8111 in the
  browser. If that page is empty too, the game is not giving out map data.

Map pictures: War Thunder's own game files (locations_maps.dxp.bin),
(c) Gaijin Entertainment.
Positions: War Thunder Datamine (gszabi99) via the Nuclear Thunder Interactive
Map data (majorlier).

War Thunder, its maps and map pictures belong to Gaijin Entertainment. Norm Map is
an unofficial fan project and is not affiliated with Gaijin.

Vibecoded by @norm_von_dolbit
