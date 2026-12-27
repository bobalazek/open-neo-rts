# 2026-12-27 — Directed formations and local avoidance

**Provisional for phase 2.** A right-drag with two or more selected movers
sets a line on the ground. Its endpoints are cell centres. Drag length sets
the width. Dragging east faces the squad north. Reversing the gesture flips
the front. A right-click keeps the existing context action. With fewer than
two movers, right-drag still pans. Escape cancels the gesture.

The [Zero-K movement guide](https://zero-k.info/mediawiki/Newbie_Guide#Unit_Movement_and_Formations)
describes spreading a group along a drawn line. We use straight lines and
the existing [SIM61 assignment order](./2026-12-27-squad-movement.md).
The gold rings and chevrons show the requested positions and facing.
Terrain, structures and map boundaries can displace an arrival. The preview
uses only the selected units and the gesture, so it cannot reveal hidden
blockers. A narrow line can crowd a large selection.

Move and Attack-move accept an optional second endpoint. The simulation owns
slot assignment. Each mover turns at its own rate on arrival, including when
already at its slot. Shift queues the assigned position, pace and heading.
Editing one waypoint drops its formation constraints. Attack-move preserves
them through combat. The simulation stores the heading plus one so that zero
can mean no final turn. Saves, replays and multiplayer peers must match SIM63.

**Avoidance.** Based on [Reynolds' local steering behaviours](https://www.red3d.com/cwr/steer/gdc99/),
ground formation movers look ahead for the nearest unit of the same Force.
Clearance uses the two hull radii with a minimum of 7/8 of a cell.
The lookahead is twice that clearance. Entity ID breaks distance ties.
An offset step must clear both the terrain ahead and the return segment to
the current waypoint. Where there is no room, the mover yields at half speed.
This keeps a narrow passage moving. Separation is soft. A stationary unit
keeps its orders and position. Air units and solo movers keep their own paths.

**SIM63 correction.** When a rounded step on a formation route hits a static
corner, the unit requests a new route immediately with the existing retry
limit. In the mixed-roster audio test, a Drone Hunter beside headquarters
previously repeated the blocked step for 40 ticks. The audio correctly stopped
while the unit stood still. The correction restores movement without changing
the audio rules.

**Checks.** Order tests cover malformed endpoints, reversal in place, a
queued turn across save and restore, passing a parked unit and resuming
after combat. The browser tests exercise cancellation on the real terrain
and compare the HUD preview with the worker's destinations before replay.
