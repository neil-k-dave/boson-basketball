export const WIDTH = 1200;
export const HEIGHT = 800;

export class Wall {
  constructor(x, y, length = 120, thickness = 12, angleDeg = 0, restitution = 5.0) {
    this.pos = { x: Number(x), y: Number(y) };
    this.length = Number(length);
    this.thickness = Number(thickness);
    this.angleDeg = ((angleDeg % 360) + 360) % 360;
    this.restitution = Number(restitution);
    this.updateVectors();
  }

  updateVectors() {
    const rad = (this.angleDeg * Math.PI) / 180;
    this.dir = { x: Math.cos(rad), y: Math.sin(rad) };
    this.normal = { x: -Math.sin(rad), y: Math.cos(rad) };
    this.p1 = {
      x: this.pos.x - this.dir.x * (this.length / 2),
      y: this.pos.y - this.dir.y * (this.length / 2),
    };
    this.p2 = {
      x: this.pos.x + this.dir.x * (this.length / 2),
      y: this.pos.y + this.dir.y * (this.length / 2),
    };
  }

  rotate(step = 90) {
    this.angleDeg = (this.angleDeg + step) % 360;
    this.updateVectors();
  }

  containsPoint(px, py) {
    if (
      Math.abs(px - this.pos.x) > this.length + this.thickness ||
      Math.abs(py - this.pos.y) > this.length + this.thickness
    ) return false;
    const vx = this.p2.x - this.p1.x;
    const vy = this.p2.y - this.p1.y;
    const lenSq = vx * vx + vy * vy;
    if (lenSq === 0) return false;
    const t = Math.max(0, Math.min(1, ((px - this.p1.x) * vx + (py - this.p1.y) * vy) / lenSq));
    const cx = this.p1.x + t * vx;
    const cy = this.p1.y + t * vy;
    return Math.hypot(px - cx, py - cy) <= this.thickness / 2 + 6;
  }

  resolveCollision(particle) {
    const vx = this.p2.x - this.p1.x;
    const vy = this.p2.y - this.p1.y;
    const lenSq = vx * vx + vy * vy;
    if (lenSq === 0) return false;

    const t = Math.max(0, Math.min(1, ((particle.pos.x - this.p1.x) * vx + (particle.pos.y - this.p1.y) * vy) / lenSq));
    const cx = this.p1.x + t * vx;
    const cy = this.p1.y + t * vy;

    const dx = particle.pos.x - cx;
    const dy = particle.pos.y - cy;
    const dist = Math.hypot(dx, dy);
    const minDist = this.thickness / 2 + 4;

    if (dist < minDist) {
      const nx = dist > 0 ? dx / dist : this.normal.x;
      const ny = dist > 0 ? dy / dist : this.normal.y;
      particle.pos.x = cx + nx * minDist;
      particle.pos.y = cy + ny * minDist;

      const velDotN = particle.vel.x * nx + particle.vel.y * ny;
      if (velDotN < 0) {
        const vnx = velDotN * nx;
        const vny = velDotN * ny;
        const vtx = particle.vel.x - vnx;
        const vty = particle.vel.y - vny;
        particle.vel.x = vtx - this.restitution * vnx;
        particle.vel.y = vty - this.restitution * vny;
        return true;
      }
    }
    return false;
  }
}

export class Hoop {
  constructor(x, y, angleDeg = 180, radius = 40) {
    this.pos = { x: Number(x), y: Number(y) };
    this.angleDeg = ((angleDeg % 360) + 360) % 360;
    this.radius = radius;
    this.updateVectors();
  }

  updateVectors() {
    const rad = (this.angleDeg * Math.PI) / 180;
    this.tangent = { x: -Math.sin(rad), y: Math.cos(rad) };
    this.inwardNormal = { x: -Math.cos(rad), y: -Math.sin(rad) };
    this.rimLeft = { x: this.pos.x - this.tangent.x * this.radius, y: this.pos.y - this.tangent.y * this.radius };
    this.rimRight = { x: this.pos.x + this.tangent.x * this.radius, y: this.pos.y + this.tangent.y * this.radius };
  }

  rotate(step = 90) {
    this.angleDeg = (this.angleDeg + step) % 360;
    this.updateVectors();
  }

  containsPoint(px, py) {
    return Math.hypot(px - this.pos.x, py - this.pos.y) <= this.radius + 8;
  }

  _segmentsIntersect(p1, p2, p3, p4) {
    const ccw = (A, B, C) => (C.y - A.y) * (B.x - A.x) > (B.y - A.y) * (C.x - A.x);
    return ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4);
  }

  checkScore(particle) {
    if (this._segmentsIntersect(particle.prevPos, particle.pos, this.rimLeft, this.rimRight)) {
      const mx = particle.pos.x - particle.prevPos.x;
      const my = particle.pos.y - particle.prevPos.y;
      return mx * this.inwardNormal.x + my * this.inwardNormal.y > 0;
    }
    return false;
  }
}

export class Emitter {
  constructor(x, y, charge = 1500, isVortex = true, isDesigner = false) {
    this.pos = { x: Number(x), y: Number(y) };
    this.charge = Number(charge);
    this.isVortex = Boolean(isVortex);
    this.isDesigner = Boolean(isDesigner);
    this.animAngle = 0;
  }

  visualRadius() {
    return Math.floor(Math.max(6, Math.min(20, Math.abs(this.charge) / 200 + 4)));
  }

  containsPoint(px, py) {
    return Math.hypot(px - this.pos.x, py - this.pos.y) <= this.visualRadius() + 6;
  }
}

export class Particle {
  constructor(x, y, vx = 0, vy = 0) {
    this.startPos = { x: Number(x), y: Number(y) };
    this.startVel = { x: Number(vx), y: Number(vy) };
    this.maxSpeed = 12.0;
    this.reset();
  }

  setStartPos(x, y) {
    this.startPos = { x: Number(x), y: Number(y) };
    this.reset();
  }

  setStartVel(vx, vy) {
    let sx = Number(vx), sy = Number(vy);
    const spd = Math.hypot(sx, sy);
    if (spd > this.maxSpeed) {
      sx = (sx / spd) * this.maxSpeed;
      sy = (sy / spd) * this.maxSpeed;
    }
    this.startVel = { x: sx, y: sy };
    this.reset();
  }

  containsPoint(px, py) {
    return Math.hypot(px - this.startPos.x, py - this.startPos.y) <= 12;
  }

  reset() {
    this.pos = { ...this.startPos };
    this.prevPos = { ...this.startPos };
    this.vel = { ...this.startVel };
  }

  update(emitters, walls, dt = 1.0, softening = 25.0, subSteps = 4) {
    this.prevPos = { ...this.pos };
    const subDt = dt / subSteps;
    let bounced = false;

    for (let s = 0; s < subSteps; s++) {
      let ax = 0, ay = 0;
      for (const e of emitters) {
        const rx = e.pos.x - this.pos.x;
        const ry = e.pos.y - this.pos.y;
        const distSq = rx * rx + ry * ry + softening * softening;
        const dist = Math.sqrt(distSq);
        const forceMag = (e.charge * 100.0) / distSq;
        const ux = rx / dist;
        const uy = ry / dist;

        if (e.isVortex) {
          ax += -uy * forceMag;
          ay += ux * forceMag;
        } else {
          ax += ux * forceMag;
          ay += uy * forceMag;
        }
      }

      this.vel.x += ax * subDt;
      this.vel.y += ay * subDt;
      const spd = Math.hypot(this.vel.x, this.vel.y);
      if (spd > this.maxSpeed) {
        this.vel.x = (this.vel.x / spd) * this.maxSpeed;
        this.vel.y = (this.vel.y / spd) * this.maxSpeed;
      }
      this.pos.x += this.vel.x * subDt;
      this.pos.y += this.vel.y * subDt;

      for (const w of walls) {
        if (w.resolveCollision(this)) bounced = true;
      }
    }
    return bounced;
  }

}
