# Boson Basketball

**Boson Basketball** is a 2D physics puzzle game built with Python, `pygame`, and `numpy`. Instead of shooting a ball directly, you sculpt its trajectory by placing **radial** and **vortex** force-field emitters (attractors and repellers) to curve, slingshot, and ricochet the particle cleanly through a directional hoop.

---

## Features
* **Campaign Mode:** 30 handcrafted levels across 3 chapters:
  * **Chapter 1 — Electrostatic Fundamentals (`standard`):** Radial attractors and repellers.
  * **Chapter 2 — Magnetic Fundamentals (`vortex`):** Rotational vortex fields.
  * **Chapter 3 — Dual Field Dynamics (`mixed`):** Combining both field types into multi-stage handoffs.
* **Built-In Level Editor:** Place walls, emitters, spawn points, and directional hoops with grid snapping, initial launch velocity aiming (`v0`), custom map bounds, and JSON save/load.
* **Live Trajectory Preview:** Ghost-node placement shows the predicted path bending in real time before you commit a node.
* **Headless Regression Testing:** A pure-Python simulation module (`physics.py`) and test runner (`test_campaign.py`) verify saved reference solutions across all campaign levels.

---

## Getting Started

### Requirements
* Python 3.11+
* `pygame`
* `numpy`

### Installation & Running
```bash
conda create -n boson_basketball python=3.11 numpy pygame -y
conda activate boson_basketball
python main.py
```

## Controls

### Gameplay (`PLAY`)
| Input | Action |
| :--- | :--- |
| **Left-Click** | Set preview to Attractor (+) / Place Attractor |
| **Right-Click** | Set preview to Repeller (-) / Place Repeller |
| **Double Left-Click** | Toggle **Drag Mode** (click & drag placed nodes) |
| **`Space`** | Play / Pause simulation (or advance after scoring) |
| **`V`** | Toggle Vortex / Radial *(only in `mixed` mode)* |
| **`Z` / `X`** or **`Ctrl + Scroll`** | Zoom out / in |
| **`G`** | Toggle grid snapping |
| **`R`** | Reset particle |
| **`C`** | Clear player-placed emitters |
| **`D`** | Delete hovered player emitter |
| **`F6`** | Save current nodes as `reference_solution` in level JSON |
| **`Esc`** | Exit Drag Mode / Return to Level Select |

### Level Editor (`EDITOR`)
Includes all gameplay controls above, plus:
| Input | Action |
| :--- | :--- |
| **`W`** | Start / finish placing a wall (`R` rotates 90°) |
| **`Mouse Wheel`** *(hovering)* | Adjust emitter `charge` (`±100`) or wall `length` (`±20 px`) |
| **`Shift + Mouse Wheel`** *(wall)* | Adjust wall `thickness` (`±2 px`) |
| **`H` / `E`** | Move hoop to cursor / Rotate hoop 90° |
| **`P`** | Move particle spawn point to cursor |
| **`U`** | Toggle Initial Velocity Aim Mode (`Arrows` nudge, `0` zeroes) |
| **`M`** | Cycle level force mode (`mixed`, `vortex`, `standard`) |
| **`1` / `2`** | Decrease / Increase Attractor budget |
| **`3` / `4`** | Decrease / Increase Repeller budget |
| **`K` / `L`** | Expand / Shrink map width (`±200 px`) |
| **`I` / `O`** | Expand / Shrink map height (`±100 px`) |
| **`F5` / `F6` / `F9`** | Save As / Quick Save / Load level `.json` |

---

## Project Structure
```text
boson-basketball/
├── physics.py          # Pure headless simulation (zero pygame imports)
├── main.py             # Pygame frontend, renderer, UI, and level editor
├── test_campaign.py    # Automated regression runner for saved solutions
├── campaign/           # Chapter folders containing level .json files
└── custom_levels/      # User-created levels exported from the editor
```
## Underlying Physics

The simulation runs in `physics.py` using screen coordinates (**+x right, +y down**). Each frame is integrated using **4 sub-steps** (`sub_steps = 4`) for stable wall collisions.

### 1. Softened Inverse-Square Force Law
For each emitter with charge $q$ and displacement vector $\vec{r} = \vec{p}_{\text{emitter}} - \vec{p}_{\text{particle}}$:

$$r^2 = \|\vec{r}\|^2 + s^2, \quad s = 25.0$$

$$F = \frac{100 \cdot q}{r^2}$$

The softening term $s = 25.0$ prevents division-by-zero singularities when the particle passes close to an emitter center.

### 2. Radial vs. Vortex Fields
Using the unit vector $\hat{r} = (\hat{r}_x, \hat{r}_y) = \vec{r} / \sqrt{r^2}$:
* **Radial (Electrostatic):** Pushes or pulls directly along the line connecting the particle and emitter:
  $$\vec{F}_{\text{radial}} = F \cdot (\hat{r}_x,\ \hat{r}_y)$$
* **Vortex (Magnetic-inspired):** Applies force **perpendicular** (90° rotated) to the displacement vector, creating orbits and curved arcs:
  $$\vec{F}_{\text{vortex}} = F \cdot (-\hat{r}_y,\ \hat{r}_x)$$

*(With `+y` pointing down on screen, a positive vortex above a particle pushes right `+x`; a positive vortex below pushes left `-x`.)*

### 3. Integration & Speed Cap
Accelerations from all emitters are summed each sub-step, updated with semi-implicit Euler integration, and clamped to a maximum speed:

$$\vec{v} \leftarrow \vec{v} + \vec{a} \cdot \Delta t_{\text{sub}}, \qquad \|\vec{v}\| \le 12.0$$

$$\vec{p} \leftarrow \vec{p} + \vec{v} \cdot \Delta t_{\text{sub}}$$

### 4. Wall Collisions & High Restitution
Walls are represented as oriented line segments with thickness. On contact, the particle is pushed out to `thickness / 2 + 4.0` along the contact normal $\hat{n}$, and the normal velocity component is reflected:

$$\vec{v}' = \vec{v}_t - e \cdot \vec{v}_n \qquad (\text{default } e = 5.0)$$

Because $e = 5.0$ amplifies normal rebound velocity straight into the `max_speed = 12.0` cap, walls act like energetic pinball bumpers—enabling tight skipping bounces when paired with nearby force fields.

### 5. Directional Hoop Scoring
A goal is scored when the particle's movement segment ($\vec{p}_{\text{prev}} \to \vec{p}_{\text{curr}}$) intersects the hoop's rim segment **and** travels along the hoop's inward normal vector (indicated by the green tick on the rim).

---

## Level JSON Format
Levels are stored as plain JSON files. Optional fields (`world_width`, `world_height`, `vx`, `vy`, `reference_solution`) default cleanly for backward compatibility (`1200x800`, `v0 = (0, 0)`):

```json
{
    "force_mode": "mixed",
    "max_attractors": 2,
    "max_repellers": 1,
    "world_width": 1200,
    "world_height": 800,
    "spawn": { "x": 200, "y": 400, "vx": 0.0, "vy": 0.0 },
    "hoop": { "x": 1000, "y": 400, "angle_deg": 180 },
    "walls": [
        { "x": 600, "y": 400, "length": 120, "thickness": 12, "angle": 90, "restitution": 5.0 }
    ],
    "emitters": [
        { "x": 500, "y": 300, "charge": 1500.0, "is_vortex": true, "is_designer": true }
    ],
    "reference_solution": []
}
```
