import sys
import math
import json
import os
import re
import time
import numpy as np
import pygame

from physics import WIDTH, HEIGHT, Wall, Hoop, Emitter, Particle

FPS = 60

COLOR_BG = (10, 10, 15)
COLOR_OUT_OF_BOUNDS = (5, 5, 8)
COLOR_WORLD_BORDER = (110, 135, 185)
COLOR_ATTRACTOR = (255, 70, 70)
COLOR_REPELLER = (70, 140, 255)
COLOR_PARTICLE = (100, 255, 180)
COLOR_VEL_ARROW = (0, 230, 255)
COLOR_HOOP = (255, 200, 50)
COLOR_WALL = (160, 170, 190)
COLOR_TEXT = (200, 200, 210)
COLOR_GRID = (40, 45, 60)
COLOR_CURSOR = (255, 255, 100)
COLOR_CURSOR_BLOCKED = (255, 80, 80)
COLOR_BUTTON = (40, 50, 70)
COLOR_BUTTON_HOVER = (70, 85, 115)
COLOR_PREDICTION = (100, 200, 255)
COLOR_PREDICTION_SUCCESS = (100, 255, 120)


class Button:
    def __init__(self, x, y, w, h, text, callback):
        self.rect = pygame.Rect(x, y, w, h)
        self.text = text
        self.callback = callback

    def draw(self, surface, font, mouse_pos):
        color = COLOR_BUTTON_HOVER if self.rect.collidepoint(mouse_pos) else COLOR_BUTTON
        pygame.draw.rect(surface, color, self.rect, border_radius=6)
        pygame.draw.rect(surface, (100, 110, 130), self.rect, 2, border_radius=6)
        txt_surf = font.render(self.text, True, COLOR_TEXT)
        surface.blit(txt_surf, txt_surf.get_rect(center=self.rect.center))

    def handle_event(self, event):
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            if self.rect.collidepoint(event.pos):
                self.callback()
                return True
        return False


def draw_wall(surface, w, is_ghost=False):
    half_t = w.thickness / 2.0
    points = [
        w.p1 + w.normal * half_t,
        w.p1 - w.normal * half_t,
        w.p2 - w.normal * half_t,
        w.p2 + w.normal * half_t,
    ]
    if is_ghost:
        ghost_surf = pygame.Surface(surface.get_size(), pygame.SRCALPHA)
        pygame.draw.polygon(ghost_surf, (*COLOR_WALL, 140), points)
        pygame.draw.polygon(ghost_surf, (255, 255, 255, 200), points, 2)
        surface.blit(ghost_surf, (0, 0))
    else:
        pygame.draw.polygon(surface, COLOR_WALL, points)


def draw_hoop(surface, h):
    arrow_end = h.pos + h.inward_normal * 30
    pygame.draw.line(surface, (100, 255, 100), h.pos, arrow_end, 2)
    pygame.draw.line(surface, COLOR_HOOP, h.rim_left, h.rim_right, 4)
    pygame.draw.circle(surface, (255, 100, 0), (int(h.rim_left[0]), int(h.rim_left[1])), 6)
    pygame.draw.circle(surface, (255, 100, 0), (int(h.rim_right[0]), int(h.rim_right[1])), 6)


def draw_velocity_arrow(surface, particle):
    speed = np.linalg.norm(particle.start_vel)
    if speed < 0.05:
        return
    scale = 18.0
    start = particle.start_pos
    end = start + particle.start_vel * scale
    pygame.draw.line(surface, COLOR_VEL_ARROW, (int(start[0]), int(start[1])), (int(end[0]), int(end[1])), 3)
    angle = math.atan2(particle.start_vel[1], particle.start_vel[0])
    head_len = 10
    p1 = (end[0] - head_len * math.cos(angle - 0.5), end[1] - head_len * math.sin(angle - 0.5))
    p2 = (end[0] - head_len * math.cos(angle + 0.5), end[1] - head_len * math.sin(angle + 0.5))
    pygame.draw.polygon(surface, COLOR_VEL_ARROW, [(end[0], end[1]), p1, p2])


def draw_emitter(surface, e, time_delta=0.016, is_ghost=False):
    color = COLOR_ATTRACTOR if e.charge > 0 else COLOR_REPELLER
    base_radius = e.visual_radius()
    field_radius = int(math.sqrt(abs(e.charge)) * 3.2)

    range_surf = pygame.Surface((field_radius * 2 + 10, field_radius * 2 + 10), pygame.SRCALPHA)
    ring_alpha = 25 if is_ghost else 45
    pygame.draw.circle(range_surf, (*color, ring_alpha), (field_radius + 5, field_radius + 5), field_radius, 1)
    pygame.draw.circle(range_surf, (*color, ring_alpha // 2), (field_radius + 5, field_radius + 5), field_radius // 2, 1)
    surface.blit(range_surf, (int(e.pos[0] - field_radius - 5), int(e.pos[1] - field_radius - 5)))

    if e.is_vortex:
        spin_dir = 1.0 if e.charge > 0 else -1.0
        e.anim_angle = (e.anim_angle + spin_dir * 1.5 * time_delta) % (2 * math.pi)
        arrow_radius = base_radius + 8
        for i in range(3):
            angle = e.anim_angle + i * (2 * math.pi / 3)
            ax = e.pos[0] + arrow_radius * math.cos(angle)
            ay = e.pos[1] + arrow_radius * math.sin(angle)
            tangent_angle = angle + (math.pi / 2 if spin_dir > 0 else -math.pi / 2)
            p1 = (ax + 5 * math.cos(tangent_angle), ay + 5 * math.sin(tangent_angle))
            p2 = (ax + 4 * math.cos(tangent_angle + 2.5), ay + 4 * math.sin(tangent_angle + 2.5))
            p3 = (ax + 4 * math.cos(tangent_angle - 2.5), ay + 4 * math.sin(tangent_angle - 2.5))
            pygame.draw.polygon(surface, (255, 255, 255, 120 if is_ghost else 220), [p1, p2, p3])
    else:
        e.anim_angle = (e.anim_angle + 1.2 * time_delta) % (2 * math.pi)
        ray_color = (255, 255, 255, 100 if is_ghost else 220)
        inner_r, outer_r = base_radius + 2, base_radius + 10
        is_attractor = e.charge > 0
        for i in range(6):
            angle = e.anim_angle + i * (2 * math.pi / 6)
            cos_a, sin_a = math.cos(angle), math.sin(angle)
            start_p = (e.pos[0] + inner_r * cos_a, e.pos[1] + inner_r * sin_a)
            end_p = (e.pos[0] + outer_r * cos_a, e.pos[1] + outer_r * sin_a)
            pygame.draw.line(surface, ray_color, end_p if is_attractor else start_p, start_p if is_attractor else end_p, 2)

    if is_ghost:
        ghost_surf = pygame.Surface((base_radius * 4, base_radius * 4), pygame.SRCALPHA)
        pygame.draw.circle(ghost_surf, (*color, 120), (base_radius * 2, base_radius * 2), base_radius)
        surface.blit(ghost_surf, (int(e.pos[0] - base_radius * 2), int(e.pos[1] - base_radius * 2)))
    else:
        pygame.draw.circle(surface, color, (int(e.pos[0]), int(e.pos[1])), base_radius)
        if e.is_vortex:
            pygame.draw.circle(surface, (255, 255, 255), (int(e.pos[0]), int(e.pos[1])), base_radius // 2, 1)
        else:
            sq_s = max(4, base_radius // 2)
            pygame.draw.rect(surface, (255, 255, 255), pygame.Rect(int(e.pos[0] - sq_s / 2), int(e.pos[1] - sq_s / 2), sq_s, sq_s), 1)
        if e.is_designer_placed:
            pygame.draw.circle(surface, (255, 215, 0), (int(e.pos[0]), int(e.pos[1])), base_radius + 2, 1)


class Engine:
    def __init__(self):
        pygame.init()
        self.screen = pygame.display.set_mode((WIDTH, HEIGHT))
        pygame.display.set_caption("Boson Basketball Engine")
        self.clock = pygame.time.Clock()
        self.font = pygame.font.SysFont("Consolas", 14)
        self.title_font = pygame.font.SysFont("Consolas", 32, bold=True)

        # Defined playable level boundary (saved in JSON; default 1200x800)
        self.level_width = WIDTH
        self.level_height = HEIGHT
        self.zoom = 1.0

        self.world_surface = pygame.Surface((self.level_width, self.level_height))
        self.trail_surface = pygame.Surface((self.level_width, self.level_height), pygame.SRCALPHA)

        self.running = True
        self.state = "MENU"
        self.simulating = False
        self.won = False

        self.grid_enabled = False
        self.grid_size = 40

        self.max_attractors = 3
        self.max_repellers = 2
        self.level_force_mode = "mixed"
        self.is_vortex_mode = True
        self.active_node_sign = 1.0

        self.is_wall_placing = False
        self.wall_preview_angle = 0
        self.is_aiming_vel = False

        self.drag_mode = False
        self.dragging_obj = None
        self.last_left_click_time = 0.0
        self.double_click_threshold = 0.30

        self.hoop = Hoop(1000, 400, angle_deg=180)
        self.particle = Particle(200, 400, 0.0, 0.0)
        self.emitters = []
        self.walls = []
        self.charge_val = 1500.0

        self.campaign_dir = "./campaign"
        self.custom_dir = "./custom_levels"
        self.current_chapter = None
        self.current_level_path = None
        self.current_level_name = "Custom Level"
        self.chapter_levels = []
        self.current_level_idx = -1

        self.chapter_buttons = []
        self.level_buttons = []
        self.status_msg = ""
        self.status_msg_until = 0.0

        self.setup_ui()
        os.makedirs(self.custom_dir, exist_ok=True)

    def set_level_size(self, w, h, auto_fit_zoom=True):
        self.level_width = max(WIDTH, int(w))
        self.level_height = max(HEIGHT, int(h))
        self.world_surface = pygame.Surface((self.level_width, self.level_height))
        self.trail_surface = pygame.Surface((self.level_width, self.level_height), pygame.SRCALPHA)
        if auto_fit_zoom:
            fit_x = WIDTH / self.level_width
            fit_y = HEIGHT / self.level_height
            self.zoom = float(np.clip(min(1.0, fit_x, fit_y), 0.25, 2.0))

    def set_zoom(self, new_zoom):
        """Zoom camera out/in freely without changing the defined level boundary."""
        self.zoom = float(np.clip(new_zoom, 0.25, 2.0))

    def is_in_level_bounds(self, x, y):
        return 0.0 <= x <= self.level_width and 0.0 <= y <= self.level_height

    def clamp_to_level_bounds(self, x, y):
        return (
            float(np.clip(x, 0.0, self.level_width)),
            float(np.clip(y, 0.0, self.level_height)),
        )

    def screen_to_world(self, screen_pos):
        scaled_w = self.level_width * self.zoom
        scaled_h = self.level_height * self.zoom
        offset_x = (WIDTH - scaled_w) / 2.0
        offset_y = (HEIGHT - scaled_h) / 2.0
        wx = (screen_pos[0] - offset_x) / self.zoom
        wy = (screen_pos[1] - offset_y) / self.zoom
        return wx, wy

    def get_target_pos(self, raw_screen_pos):
        wx, wy = self.screen_to_world(raw_screen_pos)
        if not self.grid_enabled:
            return float(wx), float(wy)
        return (
            round(wx / self.grid_size) * self.grid_size,
            round(wy / self.grid_size) * self.grid_size,
        )

    def show_status(self, msg, duration=2.5):
        self.status_msg = msg
        self.status_msg_until = time.time() + duration

    def setup_ui(self):
        btn_w, btn_h = 240, 45
        cx = WIDTH // 2 - btn_w // 2
        self.menu_buttons = [
            Button(cx, 300, btn_w, btn_h, "PLAY CAMPAIGN", lambda: self.set_state("CHAPTER_SELECT")),
            Button(cx, 360, btn_w, btn_h, "LOAD CUSTOM LEVEL", lambda: self.load_level_dialog("PLAY")),
            Button(cx, 420, btn_w, btn_h, "LEVEL EDITOR", lambda: self.set_state("EDITOR")),
            Button(cx, 480, btn_w, btn_h, "EXIT GAME", lambda: setattr(self, "running", False)),
        ]

    def set_state(self, state):
        self.state = state
        self.simulating = False
        self.won = False
        self.is_wall_placing = False
        self.is_aiming_vel = False
        self.drag_mode = False
        self.dragging_obj = None
        self.reset_particle_only()
        if state == "CHAPTER_SELECT":
            self.refresh_chapter_buttons()
        elif state == "LEVEL_SELECT":
            self.refresh_level_buttons()

    def natural_sort_key(self, s):
        return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]

    def refresh_chapter_buttons(self):
        self.chapter_buttons = []
        if not os.path.exists(self.campaign_dir):
            return
        chapters = sorted(
            [d for d in os.listdir(self.campaign_dir) if os.path.isdir(os.path.join(self.campaign_dir, d))],
            key=self.natural_sort_key,
        )
        for i, chap in enumerate(chapters):
            col, row = divmod(i, 6)
            x = WIDTH // 2 - 320 + col * 340 if len(chapters) > 6 else WIDTH // 2 - 150
            y = 220 + row * 55
            self.chapter_buttons.append(Button(x, y, 300, 42, chap.replace("_", " "), lambda c=chap: self.select_chapter(c)))

    def refresh_level_buttons(self):
        self.level_buttons = []
        for i, lvl_path in enumerate(self.chapter_levels):
            col, row = divmod(i, 6)
            x = WIDTH // 2 - 320 + col * 340 if len(self.chapter_levels) > 6 else WIDTH // 2 - 150
            y = 220 + row * 55
            self.level_buttons.append(Button(x, y, 300, 42, os.path.basename(lvl_path), lambda p=lvl_path: self.start_campaign_level(p)))

    def select_chapter(self, chapter_folder):
        self.current_chapter = chapter_folder
        chap_path = os.path.join(self.campaign_dir, chapter_folder)
        files = sorted([f for f in os.listdir(chap_path) if f.endswith(".json")], key=self.natural_sort_key)
        self.chapter_levels = [os.path.join(chap_path, f) for f in files]
        self.set_state("LEVEL_SELECT")

    def start_campaign_level(self, filepath):
        self.current_level_path = filepath
        self.current_level_idx = self.chapter_levels.index(filepath) if filepath in self.chapter_levels else -1
        self.load_level(filepath)
        self.set_state("PLAY")

    def load_next_campaign_level(self):
        if self.current_level_idx >= 0 and self.current_level_idx + 1 < len(self.chapter_levels):
            self.start_campaign_level(self.chapter_levels[self.current_level_idx + 1])
        else:
            self.set_state("CHAPTER_SELECT")

    def get_wall_dimensions(self):
        if self.grid_enabled:
            return self.grid_size * 4.0, max(4.0, round(self.grid_size * 0.2))
        return 120.0, 12.0

    def get_effective_vortex_mode(self):
        if self.level_force_mode == "vortex":
            return True
        if self.level_force_mode == "standard":
            return False
        return self.is_vortex_mode

    def count_player_emitters(self):
        p_att = sum(1 for e in self.emitters if e.charge > 0 and not e.is_designer_placed)
        p_rep = sum(1 for e in self.emitters if e.charge < 0 and not e.is_designer_placed)
        return p_att, p_rep

    def save_reference_solution(self):
        if not self.current_level_path or not os.path.exists(self.current_level_path):
            self.show_status("No level file loaded to save solution.")
            return
        with open(self.current_level_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        player_nodes = [
            {"x": float(e.pos[0]), "y": float(e.pos[1]), "charge": float(e.charge), "is_vortex": bool(e.is_vortex)}
            for e in self.emitters if not e.is_designer_placed
        ]
        data["reference_solution"] = player_nodes
        with open(self.current_level_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=4)
        self.show_status(f"Saved reference_solution ({len(player_nodes)} nodes)!")

    def export_level_dialog(self):
        try:
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            root.withdraw()
            root.attributes("-topmost", True)
            file_path = filedialog.asksaveasfilename(
                initialdir=os.path.abspath(self.custom_dir),
                title="Save Custom Level File",
                defaultextension=".json",
                filetypes=[("JSON Level Files", "*.json")],
            )
            root.destroy()
            if file_path:
                self.export_level(file_path)
        except Exception as e:
            self.show_status(f"Save Error: {e}")

    def export_level(self, filepath):
        data = {
            "force_mode": self.level_force_mode,
            "max_attractors": self.max_attractors,
            "max_repellers": self.max_repellers,
            "world_width": self.level_width,
            "world_height": self.level_height,
            "spawn": {
                "x": float(self.particle.start_pos[0]),
                "y": float(self.particle.start_pos[1]),
                "vx": float(self.particle.start_vel[0]),
                "vy": float(self.particle.start_vel[1]),
            },
            "hoop": {"x": float(self.hoop.pos[0]), "y": float(self.hoop.pos[1]), "angle_deg": self.hoop.angle_deg},
            "walls": [{"x": w.pos[0], "y": w.pos[1], "length": w.length, "thickness": w.thickness, "angle": w.angle_deg, "restitution": w.restitution} for w in self.walls],
            "emitters": [{"x": e.pos[0], "y": e.pos[1], "charge": e.charge, "is_vortex": e.is_vortex, "is_designer": True} for e in self.emitters],
        }
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=4)
        self.current_level_name = os.path.basename(filepath)
        self.current_level_path = filepath
        self.show_status(f"Saved level: {self.current_level_name}")

    def load_level_dialog(self, next_state="PLAY"):
        try:
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            root.withdraw()
            root.attributes("-topmost", True)
            file_path = filedialog.askopenfilename(
                initialdir=os.path.abspath(self.custom_dir),
                title="Open Level File",
                filetypes=[("JSON Level Files", "*.json")],
            )
            root.destroy()
            if file_path:
                self.current_level_path = file_path
                self.current_level_idx = -1
                self.load_level(file_path)
                self.set_state(next_state)
        except Exception as e:
            self.show_status(f"Load Error: {e}")

    def load_level(self, filepath):
        if not os.path.exists(filepath):
            return
        with open(filepath, "r", encoding="utf-8") as f:
            data = json.load(f)

        self.set_level_size(data.get("world_width", WIDTH), data.get("world_height", HEIGHT), auto_fit_zoom=True)

        self.level_force_mode = data.get("force_mode", "mixed")
        if self.level_force_mode == "vortex":
            self.is_vortex_mode = True
        elif self.level_force_mode == "standard":
            self.is_vortex_mode = False
        self.max_attractors = data.get("max_attractors", 3)
        self.max_repellers = data.get("max_repellers", 2)

        s = data["spawn"]
        self.particle = Particle(s["x"], s["y"], s.get("vx", 0.0), s.get("vy", 0.0))
        h = data["hoop"]
        self.hoop = Hoop(h["x"], h["y"], h["angle_deg"])
        self.walls = [
            Wall(w["x"], w["y"], w["length"], thickness=w.get("thickness", 12), angle_deg=w["angle"], restitution=w.get("restitution", 5.0))
            for w in data.get("walls", [])
        ]
        self.emitters = [
            Emitter(e["x"], e["y"], e["charge"], is_vortex=e.get("is_vortex", True), is_designer_placed=e.get("is_designer", True))
            for e in data.get("emitters", [])
        ]
        self.current_level_name = os.path.basename(filepath)
        self.reset_particle_only()

    def reset_particle_only(self):
        self.particle.reset()
        self.trail_surface.fill((0, 0, 0, 0))
        self.simulating = False
        self.won = False

    def clear_player_emitters(self):
        self.emitters = [e for e in self.emitters if e.is_designer_placed]
        self.reset_particle_only()

    def predict_trajectory(self, ghost_node=None, max_steps=250):
        sim_p = Particle(self.particle.start_pos[0], self.particle.start_pos[1],
                         self.particle.start_vel[0], self.particle.start_vel[1])
        sim_emitters = list(self.emitters) + ([ghost_node] if ghost_node else [])
        points = [(sim_p.pos[0], sim_p.pos[1])]
        is_success = False
        for _ in range(max_steps):
            sim_p.update(sim_emitters, self.walls, sub_steps=4)
            points.append((sim_p.pos[0], sim_p.pos[1]))
            if self.hoop.check_score(sim_p):
                is_success = True
                break
            if not (0 <= sim_p.pos[0] <= self.level_width and 0 <= sim_p.pos[1] <= self.level_height):
                break
        return points, is_success

    def find_hit(self, world_pt):
        if self.state == "EDITOR" and self.particle.contains_point(world_pt):
            return ("spawn", self.particle)
        if self.state == "EDITOR" and self.hoop.contains_point(world_pt):
            return ("hoop", self.hoop)
        for e in reversed(self.emitters):
            if e.contains_point(world_pt) and (self.state == "EDITOR" or not e.is_designer_placed):
                return ("emitter", e)
        if self.state == "EDITOR":
            for w in reversed(self.walls):
                if w.contains_point(world_pt):
                    return ("wall", w)
        return None

    def handle_events(self):
        raw_screen_pos = pygame.mouse.get_pos()
        raw_world_pos = np.array(self.screen_to_world(raw_screen_pos), dtype=float)
        m_pos = np.array(self.get_target_pos(raw_screen_pos), dtype=float)
        mods = pygame.key.get_mods()

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                self.running = False
            elif self.state == "MENU":
                for btn in self.menu_buttons:
                    if btn.handle_event(event):
                        break
            elif self.state == "CHAPTER_SELECT":
                if event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE:
                    self.set_state("MENU")
                else:
                    for btn in self.chapter_buttons:
                        if btn.handle_event(event):
                            break
            elif self.state == "LEVEL_SELECT":
                if event.type == pygame.KEYDOWN and event.key == pygame.K_ESCAPE:
                    self.set_state("CHAPTER_SELECT")
                else:
                    for btn in self.level_buttons:
                        if btn.handle_event(event):
                            break
            elif self.state in ["PLAY", "EDITOR"]:
                if event.type == pygame.MOUSEBUTTONUP and event.button == 1:
                    self.dragging_obj = None

                elif event.type == pygame.MOUSEMOTION:
                    if self.is_aiming_vel and self.state == "EDITOR":
                        wx, wy = self.screen_to_world(event.pos)
                        vx = (wx - self.particle.start_pos[0]) / 18.0
                        vy = (wy - self.particle.start_pos[1]) / 18.0
                        self.particle.set_start_vel(vx, vy)
                    elif self.dragging_obj:
                        kind, obj = self.dragging_obj
                        tx, ty = self.clamp_to_level_bounds(*self.get_target_pos(event.pos))
                        if kind == "spawn":
                            obj.set_start_pos(tx, ty)
                        elif kind == "hoop":
                            obj.pos = np.array([tx, ty], dtype=float)
                            obj.update_vectors()
                        elif kind == "emitter":
                            obj.pos = np.array([tx, ty], dtype=float)
                        elif kind == "wall":
                            obj.pos = np.array([tx, ty], dtype=float)
                            obj.update_vectors()
                        self.reset_particle_only()

                elif event.type == pygame.MOUSEWHEEL:
                    if mods & pygame.KMOD_CTRL:
                        self.set_zoom(self.zoom + event.y * 0.1)
                    elif self.state == "EDITOR":
                        hit = self.find_hit(raw_world_pos)
                        if hit:
                            kind, obj = hit
                            if kind == "emitter":
                                sign = 1.0 if obj.charge >= 0 else -1.0
                                obj.charge = sign * max(100.0, abs(obj.charge) + event.y * 100.0)
                            elif kind == "wall":
                                if mods & pygame.KMOD_SHIFT:
                                    obj.thickness = max(4.0, obj.thickness + event.y * 2.0)
                                else:
                                    obj.length = max(20.0, obj.length + event.y * 20.0)
                                obj.update_vectors()

                elif event.type == pygame.KEYDOWN:
                    if event.key == pygame.K_ESCAPE:
                        if self.is_aiming_vel:
                            self.is_aiming_vel = False
                        elif self.is_wall_placing:
                            self.is_wall_placing = False
                        elif self.drag_mode:
                            self.drag_mode = False
                            self.dragging_obj = None
                        elif self.state == "PLAY" and self.current_level_idx >= 0:
                            self.set_state("LEVEL_SELECT")
                        else:
                            self.set_state("MENU")
                    elif event.key == pygame.K_z:
                        self.set_zoom(self.zoom - 0.1)
                    elif event.key == pygame.K_x:
                        self.set_zoom(self.zoom + 0.1)
                    elif event.key == pygame.K_SPACE:
                        if self.won and self.state == "PLAY":
                            self.load_next_campaign_level()
                        else:
                            self.simulating = not self.simulating
                    elif event.key == pygame.K_RETURN and self.won and self.state == "PLAY":
                        self.load_next_campaign_level()
                    elif event.key == pygame.K_r:
                        if self.state == "EDITOR":
                            if self.is_wall_placing:
                                self.wall_preview_angle = (self.wall_preview_angle + 90) % 360
                            else:
                                hit = self.find_hit(raw_world_pos)
                                if hit and hit[0] == "wall":
                                    hit[1].rotate()
                        self.reset_particle_only()
                    elif event.key == pygame.K_c:
                        if self.state == "PLAY":
                            self.clear_player_emitters()
                        else:
                            self.emitters.clear()
                            self.walls.clear()
                            self.is_wall_placing = False
                            self.reset_particle_only()
                    elif event.key == pygame.K_v:
                        if self.level_force_mode == "mixed":
                            hit = self.find_hit(raw_world_pos)
                            if hit and hit[0] == "emitter":
                                hit[1].is_vortex = not hit[1].is_vortex
                            else:
                                self.is_vortex_mode = not self.is_vortex_mode
                        else:
                            self.show_status(f"Vortex toggle is LOCKED in {self.level_force_mode.upper()} mode.")
                    elif event.key == pygame.K_g:
                        self.grid_enabled = not self.grid_enabled
                    elif event.key == pygame.K_d:
                        hit = self.find_hit(raw_world_pos)
                        if hit:
                            if hit[0] == "emitter":
                                self.emitters.remove(hit[1])
                            elif hit[0] == "wall" and self.state == "EDITOR":
                                self.walls.remove(hit[1])
                    elif event.key == pygame.K_F6:
                        if self.state == "PLAY":
                            self.save_reference_solution()
                        elif self.state == "EDITOR":
                            if self.current_level_path and os.path.exists(self.current_level_path):
                                self.export_level(self.current_level_path)
                            else:
                                self.export_level_dialog()

                    if self.state == "EDITOR":
                        step = 0.1 if (mods & pygame.KMOD_SHIFT) else 0.5
                        if event.key == pygame.K_u:
                            self.is_aiming_vel = not self.is_aiming_vel
                        elif event.key == pygame.K_0:
                            self.particle.set_start_vel(0.0, 0.0)
                        elif event.key == pygame.K_RIGHT:
                            self.particle.set_start_vel(self.particle.start_vel[0] + step, self.particle.start_vel[1])
                        elif event.key == pygame.K_LEFT:
                            self.particle.set_start_vel(self.particle.start_vel[0] - step, self.particle.start_vel[1])
                        elif event.key == pygame.K_UP:
                            self.particle.set_start_vel(self.particle.start_vel[0], self.particle.start_vel[1] - step)
                        elif event.key == pygame.K_DOWN:
                            self.particle.set_start_vel(self.particle.start_vel[0], self.particle.start_vel[1] + step)
                        elif event.key == pygame.K_k:
                            self.set_level_size(self.level_width + 200, self.level_height, auto_fit_zoom=True)
                        elif event.key == pygame.K_l:
                            self.set_level_size(self.level_width - 200, self.level_height, auto_fit_zoom=True)
                        elif event.key == pygame.K_i:
                            self.set_level_size(self.level_width, self.level_height + 100, auto_fit_zoom=True)
                        elif event.key == pygame.K_o:
                            self.set_level_size(self.level_width, self.level_height - 100, auto_fit_zoom=True)
                        elif event.key == pygame.K_m:
                            modes = ["mixed", "vortex", "standard"]
                            self.level_force_mode = modes[(modes.index(self.level_force_mode) + 1) % len(modes)]
                            if self.level_force_mode == "vortex":
                                self.is_vortex_mode = True
                            elif self.level_force_mode == "standard":
                                self.is_vortex_mode = False
                        elif event.key == pygame.K_w:
                            if not self.is_wall_placing:
                                self.is_wall_placing = True
                            elif self.is_in_level_bounds(m_pos[0], m_pos[1]):
                                length, thickness = self.get_wall_dimensions()
                                self.walls.append(Wall(m_pos[0], m_pos[1], length=length, thickness=thickness, angle_deg=self.wall_preview_angle))
                                self.is_wall_placing = False
                            else:
                                self.show_status("Cannot place wall outside level boundary.")
                        elif event.key == pygame.K_h:
                            if self.is_in_level_bounds(m_pos[0], m_pos[1]):
                                self.hoop.pos = m_pos.copy()
                                self.hoop.update_vectors()
                            else:
                                self.show_status("Cannot place hoop outside level boundary.")
                        elif event.key == pygame.K_p:
                            if self.is_in_level_bounds(m_pos[0], m_pos[1]):
                                self.particle.set_start_pos(m_pos[0], m_pos[1])
                            else:
                                self.show_status("Cannot place spawn outside level boundary.")
                        elif event.key == pygame.K_e:
                            self.hoop.rotate()
                        elif event.key == pygame.K_1:
                            self.max_attractors = max(0, self.max_attractors - 1)
                        elif event.key == pygame.K_2:
                            self.max_attractors += 1
                        elif event.key == pygame.K_3:
                            self.max_repellers = max(0, self.max_repellers - 1)
                        elif event.key == pygame.K_4:
                            self.max_repellers += 1
                        elif event.key == pygame.K_F5:
                            self.export_level_dialog()
                        elif event.key == pygame.K_F9:
                            self.load_level_dialog("EDITOR")

                elif event.type == pygame.MOUSEBUTTONDOWN and event.button in (1, 3):
                    if self.is_aiming_vel and event.button == 1:
                        self.is_aiming_vel = False
                        continue

                    if event.button == 1:
                        now = time.time()
                        if now - self.last_left_click_time <= self.double_click_threshold:
                            self.drag_mode = not self.drag_mode
                            self.dragging_obj = None
                            self.last_left_click_time = 0.0
                            self.show_status(f"Drag Mode: {'ON' if self.drag_mode else 'OFF'}")
                            continue
                        self.last_left_click_time = now

                    if self.drag_mode and event.button == 1 and not self.is_wall_placing:
                        hit = self.find_hit(raw_world_pos)
                        if hit:
                            self.dragging_obj = hit
                        continue

                    x, y = self.get_target_pos(event.pos)
                    if not self.is_in_level_bounds(x, y):
                        self.show_status("Cannot place element outside the level boundary.")
                        continue

                    p_att, p_rep = self.count_player_emitters()
                    target_sign = 1.0 if event.button == 1 else -1.0
                    vortex_setting = self.get_effective_vortex_mode()

                    if self.active_node_sign != target_sign:
                        self.active_node_sign = target_sign
                    elif not self.drag_mode:
                        if self.state == "PLAY":
                            if target_sign > 0 and p_att < self.max_attractors:
                                self.emitters.append(Emitter(x, y, self.charge_val, is_vortex=vortex_setting, is_designer_placed=False))
                            elif target_sign < 0 and p_rep < self.max_repellers:
                                self.emitters.append(Emitter(x, y, -self.charge_val, is_vortex=vortex_setting, is_designer_placed=False))
                        elif self.state == "EDITOR":
                            self.emitters.append(Emitter(x, y, self.charge_val * target_sign, is_vortex=vortex_setting, is_designer_placed=True))

    def update(self):
        if self.state in ["PLAY", "EDITOR"] and self.simulating and not self.won:
            self.particle.update(self.emitters, self.walls, sub_steps=4)
            pygame.draw.line(
                self.trail_surface, COLOR_PARTICLE,
                (int(self.particle.prev_pos[0]), int(self.particle.prev_pos[1])),
                (int(self.particle.pos[0]), int(self.particle.pos[1])), 2,
            )
            if self.hoop.check_score(self.particle):
                self.won = True

    def draw(self):
        dt = self.clock.get_time() / 1000.0
        # Dim background outside the defined playable level boundary
        self.screen.fill(COLOR_OUT_OF_BOUNDS)
        m_screen_pos = pygame.mouse.get_pos()

        if self.state == "MENU":
            self.screen.fill(COLOR_BG)
            txt = self.title_font.render("BOSON BASKETBALL", True, COLOR_HOOP)
            self.screen.blit(txt, txt.get_rect(center=(WIDTH // 2, 180)))
            for btn in self.menu_buttons:
                btn.draw(self.screen, self.font, m_screen_pos)
        elif self.state == "CHAPTER_SELECT":
            self.screen.fill(COLOR_BG)
            txt = self.title_font.render("SELECT CAMPAIGN CHAPTER", True, COLOR_TEXT)
            self.screen.blit(txt, txt.get_rect(center=(WIDTH // 2, 120)))
            for btn in self.chapter_buttons:
                btn.draw(self.screen, self.font, m_screen_pos)
        elif self.state == "LEVEL_SELECT":
            self.screen.fill(COLOR_BG)
            chap_title = self.current_chapter.replace("_", " ") if self.current_chapter else "CAMPAIGN"
            txt = self.title_font.render(f"SELECT LEVEL: {chap_title.upper()}", True, COLOR_TEXT)
            self.screen.blit(txt, txt.get_rect(center=(WIDTH // 2, 120)))
            for btn in self.level_buttons:
                btn.draw(self.screen, self.font, m_screen_pos)
        elif self.state in ["PLAY", "EDITOR"]:
            m_target = self.get_target_pos(m_screen_pos)
            cursor_in_bounds = self.is_in_level_bounds(m_target[0], m_target[1])

            self.world_surface.fill(COLOR_BG)

            if self.grid_enabled:
                for x in range(0, self.level_width + 1, self.grid_size):
                    for y in range(0, self.level_height + 1, self.grid_size):
                        pygame.draw.circle(self.world_surface, COLOR_GRID, (x, y), 1)
                if cursor_in_bounds:
                    pygame.draw.circle(self.world_surface, COLOR_CURSOR, (int(m_target[0]), int(m_target[1])), 5, 1)

            self.world_surface.blit(self.trail_surface, (0, 0))
            draw_hoop(self.world_surface, self.hoop)
            for w in self.walls:
                draw_wall(self.world_surface, w)
            for e in self.emitters:
                draw_emitter(self.world_surface, e, time_delta=dt)

            if not self.simulating:
                draw_velocity_arrow(self.world_surface, self.particle)
            pygame.draw.circle(self.world_surface, COLOR_PARTICLE, (int(self.particle.pos[0]), int(self.particle.pos[1])), 4)

            p_att, p_rep = self.count_player_emitters()
            ghost_vortex = self.get_effective_vortex_mode()
            ghost_charge = self.charge_val * self.active_node_sign
            ghost_node = None

            if cursor_in_bounds and not self.simulating and not self.drag_mode and not self.is_aiming_vel:
                if self.state == "PLAY":
                    if (self.active_node_sign > 0 and p_att < self.max_attractors) or \
                       (self.active_node_sign < 0 and p_rep < self.max_repellers):
                        ghost_node = Emitter(m_target[0], m_target[1], ghost_charge, is_vortex=ghost_vortex)
                elif self.state == "EDITOR" and not self.is_wall_placing:
                    ghost_node = Emitter(m_target[0], m_target[1], ghost_charge, is_vortex=ghost_vortex)

            pred_points, pred_success = self.predict_trajectory(ghost_node=ghost_node)
            color = COLOR_PREDICTION_SUCCESS if pred_success else COLOR_PREDICTION
            for i in range(0, len(pred_points) - 1, 3):
                pygame.draw.line(
                    self.world_surface, color,
                    (int(pred_points[i][0]), int(pred_points[i][1])),
                    (int(pred_points[i + 1][0]), int(pred_points[i + 1][1])), 2,
                )

            if ghost_node:
                draw_emitter(self.world_surface, ghost_node, time_delta=dt, is_ghost=True)

            if self.state == "EDITOR" and self.is_wall_placing and cursor_in_bounds:
                length, thickness = self.get_wall_dimensions()
                draw_wall(self.world_surface, Wall(m_target[0], m_target[1], length=length, thickness=thickness, angle_deg=self.wall_preview_angle), is_ghost=True)

            # Scale and blit the defined level field centered in the window
            scaled_w = max(1, int(self.level_width * self.zoom))
            scaled_h = max(1, int(self.level_height * self.zoom))
            scaled_surf = pygame.transform.smoothscale(self.world_surface, (scaled_w, scaled_h))
            offset_x = (WIDTH - scaled_w) // 2
            offset_y = (HEIGHT - scaled_h) // 2
            self.screen.blit(scaled_surf, (offset_x, offset_y))

            # Draw crisp visual boundary box around the defined level size
            border_rect = pygame.Rect(offset_x, offset_y, scaled_w, scaled_h)
            pygame.draw.rect(self.screen, COLOR_WORLD_BORDER, border_rect, 2)

            # Show blocked indicator if cursor is outside the playable boundary
            if not cursor_in_bounds and not self.simulating and not self.drag_mode:
                pygame.draw.circle(self.screen, COLOR_CURSOR_BLOCKED, m_screen_pos, 7, 2)

            # Draw HUD in crisp unscaled screen coordinates
            v_str = "VORTEX" if ghost_vortex else "STANDARD (RADIAL)"
            active_str = "ATTRACTOR (+)" if self.active_node_sign > 0 else "REPELLER (-)"
            mode_tag = "AIM VEL" if self.is_aiming_vel else ("DRAG MODE" if self.drag_mode else "PLACE MODE")
            toggle_str = "[V] Toggle" if self.level_force_mode == "mixed" else "LOCKED"
            vx, vy = self.particle.start_vel[0], self.particle.start_vel[1]

            if self.state == "PLAY":
                ui_text = [
                    f"LEVEL: {self.current_level_name} | BOUNDS {self.level_width}x{self.level_height} (Zoom {self.zoom:.2f}x [Z/X]) | {mode_tag} | {'SIMULATING' if self.simulating else 'PAUSED'} [SPACE]",
                    f"PREVIEW: {active_str} | FORCE: {v_str} ({toggle_str}) | v0=({vx:.1f}, {vy:.1f}) | Inventory: {p_att}/{self.max_attractors}A {p_rep}/{self.max_repellers}R",
                    "L/R-Click: Place | Double L-Click: Drag | [R] Reset | [C] Clear | [D] Delete | [F6] Save Solution",
                ]
            else:
                ui_text = [
                    f"EDITOR: {self.current_level_name} | [M] {self.level_force_mode.upper()} | Bounds {self.level_width}x{self.level_height} ([K/L] W, [I/O] H) | Zoom {self.zoom:.2f}x [Z/X] | {mode_tag}",
                    f"PREVIEW: {active_str} | FORCE: {v_str} ({toggle_str}) | v0=({vx:.1f}, {vy:.1f}) ([U] Aim, Arrows, [0] Zero) | Budget: {self.max_attractors}A [1/2]/{self.max_repellers}R [3/4]",
                    "L/R-Click: Place | Double L-Click: Drag | [W] Wall | [H] Hoop | [E] Rot | [F5] Save As | [F6] Quick Save | [F9] Load",
                ]

            if self.won:
                ui_text.insert(0, ">>> GOAL SCORED! [SPACE/ENTER] Next Level | [F6] Save Solution <<<")
            if self.status_msg and time.time() < self.status_msg_until:
                ui_text.append(f">> {self.status_msg}")

            for i, line in enumerate(ui_text):
                line_color = (100, 255, 100) if "GOAL" in line else (COLOR_CURSOR if line.startswith(">>") else COLOR_TEXT)
                self.screen.blit(self.font.render(line, True, line_color), (15, 15 + i * 20))

        pygame.display.flip()

    def run(self):
        while self.running:
            self.handle_events()
            self.update()
            self.draw()
            self.clock.tick(FPS)
        pygame.quit()
        sys.exit(0)


if __name__ == "__main__":
    Engine().run()
