import math
import numpy as np

WIDTH, HEIGHT = 1200, 800


class Wall:
    def __init__(self, x, y, length=120, thickness=12, angle_deg=0, restitution=5.0):
        self.pos = np.array([float(x), float(y)])
        self.length = float(length)
        self.thickness = float(thickness)
        self.angle_deg = angle_deg % 360
        self.restitution = float(restitution)
        self.update_vectors()

    def update_vectors(self):
        rad = math.radians(self.angle_deg)
        self.dir = np.array([math.cos(rad), math.sin(rad)])
        self.normal = np.array([-math.sin(rad), math.cos(rad)])
        self.p1 = self.pos - self.dir * (self.length / 2.0)
        self.p2 = self.pos + self.dir * (self.length / 2.0)

    def rotate(self, step=90):
        self.angle_deg = (self.angle_deg + step) % 360
        self.update_vectors()

    def contains_point(self, pt):
        if abs(pt[0] - self.pos[0]) > (self.length + self.thickness) or \
           abs(pt[1] - self.pos[1]) > (self.length + self.thickness):
            return False
        p1_to_pt = pt - self.p1
        wall_vec = self.p2 - self.p1
        wall_len_sq = np.dot(wall_vec, wall_vec)
        if wall_len_sq == 0:
            return False
        t = np.clip(np.dot(p1_to_pt, wall_vec) / wall_len_sq, 0.0, 1.0)
        closest_point = self.p1 + t * wall_vec
        return np.linalg.norm(pt - closest_point) <= (self.thickness / 2.0 + 6.0)

    def resolve_collision(self, particle):
        p1_to_part = particle.pos - self.p1
        wall_vec = self.p2 - self.p1
        wall_len_sq = np.dot(wall_vec, wall_vec)
        if wall_len_sq == 0:
            return False

        t = np.clip(np.dot(p1_to_part, wall_vec) / wall_len_sq, 0.0, 1.0)
        closest_point = self.p1 + t * wall_vec

        diff = particle.pos - closest_point
        dist = np.linalg.norm(diff)
        min_dist = self.thickness / 2.0 + 4.0

        if dist < min_dist:
            normal = diff / dist if dist > 0 else self.normal
            particle.pos = closest_point + normal * min_dist

            vel_dot_n = np.dot(particle.vel, normal)
            if vel_dot_n < 0:
                v_normal = vel_dot_n * normal
                v_tangent = particle.vel - v_normal
                particle.vel = v_tangent - self.restitution * v_normal
                return True
        return False


class Hoop:
    def __init__(self, x, y, angle_deg=180, radius=40):
        self.pos = np.array([float(x), float(y)])
        self.angle_deg = angle_deg % 360
        self.radius = radius
        self.update_vectors()

    def update_vectors(self):
        self.angle = math.radians(self.angle_deg)
        self.tangent = np.array([-math.sin(self.angle), math.cos(self.angle)])
        self.inward_normal = np.array([-math.cos(self.angle), -math.sin(self.angle)])
        self.rim_left = self.pos - self.tangent * self.radius
        self.rim_right = self.pos + self.tangent * self.radius

    def rotate(self, step=90):
        self.angle_deg = (self.angle_deg + step) % 360
        self.update_vectors()

    def contains_point(self, pt):
        return np.linalg.norm(pt - self.pos) <= self.radius + 8.0

    def _segments_intersect(self, p1, p2, p3, p4):
        def ccw(A, B, C):
            return (C[1] - A[1]) * (B[0] - A[0]) > (B[1] - A[1]) * (C[0] - A[0])
        return (ccw(p1, p3, p4) != ccw(p2, p3, p4)) and (ccw(p1, p2, p3) != ccw(p1, p2, p4))

    def check_score(self, particle):
        if self._segments_intersect(particle.prev_pos, particle.pos, self.rim_left, self.rim_right):
            if np.dot(particle.pos - particle.prev_pos, self.inward_normal) > 0:
                return True
        return False


class Emitter:
    def __init__(self, x, y, charge=1500.0, is_vortex=True, is_designer_placed=False):
        self.pos = np.array([float(x), float(y)])
        self.charge = float(charge)
        self.is_vortex = bool(is_vortex)
        self.is_designer_placed = bool(is_designer_placed)
        self.anim_angle = 0.0

    def visual_radius(self):
        return int(np.clip(abs(self.charge) / 200.0 + 4, 6, 20))

    def contains_point(self, pt):
        return np.linalg.norm(pt - self.pos) <= self.visual_radius() + 6.0


class Particle:
    def __init__(self, x, y, vx=0.0, vy=0.0):
        self.start_pos = np.array([float(x), float(y)])
        self.start_vel = np.array([float(vx), float(vy)])
        self.max_speed = 12.0
        self.reset()

    def set_start_pos(self, x, y):
        self.start_pos = np.array([float(x), float(y)])
        self.reset()

    def set_start_vel(self, vx, vy):
        self.start_vel = np.array([float(vx), float(vy)])
        speed = np.linalg.norm(self.start_vel)
        if speed > self.max_speed:
            self.start_vel = (self.start_vel / speed) * self.max_speed
        self.reset()

    def contains_point(self, pt):
        return np.linalg.norm(pt - self.start_pos) <= 12.0

    def reset(self):
        self.pos = self.start_pos.copy()
        self.prev_pos = self.start_pos.copy()
        self.vel = self.start_vel.copy()
        self.acc = np.array([0.0, 0.0])

    def update(self, emitters, walls, dt=1.0, softening=25.0, sub_steps=4):
        self.prev_pos = self.pos.copy()
        sub_dt = dt / sub_steps
        bounces = 0

        for _ in range(sub_steps):
            self.acc = np.array([0.0, 0.0])
            for emitter in emitters:
                r_vec = emitter.pos - self.pos
                dist_sq = np.dot(r_vec, r_vec) + softening**2
                dist = np.sqrt(dist_sq)
                force_mag = (emitter.charge * 100.0) / dist_sq
                dir_unit = r_vec / dist

                if emitter.is_vortex:
                    force_vec = np.array([-dir_unit[1], dir_unit[0]]) * force_mag
                else:
                    force_vec = dir_unit * force_mag

                self.acc += force_vec

            self.vel += self.acc * sub_dt
            speed = np.linalg.norm(self.vel)
            if speed > self.max_speed:
                self.vel = (self.vel / speed) * self.max_speed
            self.pos += self.vel * sub_dt

            for wall in walls:
                if wall.resolve_collision(self):
                    bounces += 1

        return bounces


def simulate_level(level_data, player_nodes=None, max_steps=250, sub_steps=4):
    """Headless simulation runner respecting optional world_width/world_height and spawn vx/vy."""
    world_w = float(level_data.get("world_width", WIDTH))
    world_h = float(level_data.get("world_height", HEIGHT))

    s = level_data["spawn"]
    h = level_data["hoop"]
    particle = Particle(s["x"], s["y"], s.get("vx", 0.0), s.get("vy", 0.0))
    hoop = Hoop(h["x"], h["y"], h["angle_deg"])
    walls = [
        Wall(w["x"], w["y"], w["length"], thickness=w.get("thickness", 12),
             angle_deg=w["angle"], restitution=w.get("restitution", 5.0))
        for w in level_data.get("walls", [])
    ]
    emitters = [
        Emitter(e["x"], e["y"], e["charge"], is_vortex=e.get("is_vortex", True), is_designer_placed=True)
        for e in level_data.get("emitters", [])
    ]
    for e in (player_nodes or []):
        emitters.append(
            Emitter(e["x"], e["y"], e["charge"], is_vortex=e.get("is_vortex", True), is_designer_placed=False)
        )

    min_dist = float("inf")
    total_bounces = 0
    for step in range(1, max_steps + 1):
        total_bounces += particle.update(emitters, walls, sub_steps=sub_steps)
        d = float(np.linalg.norm(particle.pos - hoop.pos))
        if d < min_dist:
            min_dist = d
        if hoop.check_score(particle):
            return {
                "scored": True,
                "steps": step,
                "min_dist": 0.0,
                "final_pos": (float(particle.pos[0]), float(particle.pos[1])),
                "bounces": total_bounces,
            }
        if not (-100 <= particle.pos[0] <= world_w + 100 and -100 <= particle.pos[1] <= world_h + 100):
            break

    return {
        "scored": False,
        "steps": max_steps,
        "min_dist": min_dist,
        "final_pos": (float(particle.pos[0]), float(particle.pos[1])),
        "bounces": total_bounces,
    }
