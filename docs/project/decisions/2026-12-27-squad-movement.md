# 2026-12-27 — Squad movement and first contact

**Provisional defaults for phase 2.** The owner asked for a gameplay pass on
movement, combat response, bot pressure and battlefield readability. The
Eastern Collective roster, unit costs, weapon damage and reload times stay
unchanged.

**Movement.** A normal Move or Attack-move with multiple movers assigns a compact
front perpendicular to the dominant travel axis. In ascending actor ID order,
each mover takes the closest remaining slot to its offset from the group centre.
The formation shifts inside the map before paths are requested. Slot assignment
uses only friendly positions and map dimensions. Each path still goes through
the existing terrain and occupancy checks.

The slowest selected mover sets the base speed for this leg. Terrain, turning
and status effects still apply individually. Moving ground units yield at half
speed when closing within 7/8 of a cell of an earlier friendly formation mover.
Each cell has one representative. This reduces stacking without reserving
chokepoints. Paths can still split around obstacles or converge on a fallback.
Idle units do not move aside. Drag-facing and custom width remain open.

Shift orders capture slots and pace when issued. Editing one waypoint releases
its speed cap. A new individual order restores individual speed. Attack-move
retains its slot and pace through a fight. An explicit target change redirects
unfired burst rounds on schedule only when the new target passes normal firing
checks. A shot already in flight keeps its target.

**First bot.** Four healthy armed units can commit to a wave, down from six in
the [original provisional policy](./2026-11-02-provisional-basic-bot.md).
Wounded units in retreat do not count. The bot still scouts below that threshold
and reacts to visible enemies. It pays the existing per-actor work cost, then
combines matching movement orders within each decision. Hidden information
and the 35%/55% retreat thresholds are unchanged.

**Presentation.** Nearby hits within five cells share one attack notice.
Repeated hits refresh its location after five seconds. Separate fights and
losses retain their own alerts. Temperate grass shading and small blade
clusters are visual only.

**Evidence and compatibility.** SIM61 saves and hashes the speed cap with
current, paused and queued movement. Earlier saves, records and peers require
their matching simulation version. The mixed-speed order test restores during
movement, switches to a queued attack-move and checks the same final hash
with duplicate and reversed selection input. The earlier full bot qualification
does not establish SIM61 balance or human match duration.

**References.** [Zero-K's movement guide](https://zero-k.info/mediawiki/Newbie_Guide#Unit_Movement_and_Formations)
describes spreading destinations and matching the slowest unit.
[OpenRA's squad manager](https://docs.openra.net/en/playtest/traits/#squadmanagerbotmodule)
separates squad size from order timing. [Age of Empires II update 185872](https://www.ageofempires.com/news/age-of-empires-ii-definitive-edition-update-185872/)
discusses combat problems caused by overlapping groups. The spacing and wave
size here are local tuning choices.
