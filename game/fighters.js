// Ember Clash — the fighters: move data, the state machine, hit resolution
// and the vector drawing of each fighter. No sprites, no images: every limb
// is drawn from the fighter's current state, so a punch, a block and a
// knockout all read at a glance.

import { GROUND_Y } from './arena.js';

// One row per move: how long it takes to come out (startup), how long it can
// connect (active), how long it leaves you open (recover), how far it
// reaches, how hard it hits, how long both fighters freeze on a clean hit
// (hitstop) and how long the victim cannot act (hitstun).
export const MOVES = {
  punch: {
    startup: 5, active: 3, recover: 9, range: 66, damage: 6,
    hitstop: 4, hitstun: 12, knockback: 3, energy: 12,
  },
  kick: {
    startup: 9, active: 4, recover: 15, range: 96, damage: 10,
    hitstop: 7, hitstun: 18, knockback: 6, energy: 16,
  },
  special: {
    startup: 12, active: 2, recover: 18, range: 0, damage: 8,
    hitstop: 5, hitstun: 16, knockback: 4, energy: -40, projectile: true,
  },
};

export const SPECIAL_COST = 40;
export const WALK_SPEED = 3.2;
export const JUMP_SPEED = -15;
export const GRAVITY = 0.9;

function overlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export class Fighter {
  constructor(def) {
    this.name = def.name;
    this.color = def.color; // gi colour
    this.trim = def.trim; // belt / headband colour
    this.skin = def.skin;
    this.hair = def.hair;
    this.style = def.style; // 'band' (headband tails) or 'knot' (topknot)
    this.reset(480, 1);
    this.roundWins = 0;
  }

  reset(x, facing) {
    this.x = x;
    this.y = GROUND_Y;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    this.hp = 100;
    this.energy = 0;
    this.state = 'idle';
    this.stateFrame = 0;
    this.stunFrames = 0;
    this.attack = null;
    this.qPunch = false;
    this.qKick = false;
    this.qSpecial = false;
    this.walkPhase = 0;
    this.prev = { punch: false, kick: false, special: false, jump: false };
  }

  get bodyBox() {
    return { x: this.x - 22, y: this.y - 108, w: 44, h: 108 };
  }

  // The fist / foot box while an attack is active, in stage coordinates.
  attackBox() {
    if (!this.attack || this.attack.kind === 'special') return null;
    const kind = this.attack.kind;
    const reach = kind === 'punch' ? 30 : 40;
    const w = kind === 'punch' ? 46 : 62;
    const h = kind === 'punch' ? 26 : 24;
    const yOff = kind === 'punch' ? 92 : 66;
    return {
      x: this.facing > 0 ? this.x + reach : this.x - reach - w,
      y: this.y - yOff,
      w,
      h,
    };
  }

  canAct() {
    return (
      this.state === 'idle' ||
      this.state === 'walk' ||
      this.state === 'block' ||
      this.state === 'jump'
    );
  }

  startAttack(kind) {
    if (!this.canAct()) return;
    if (kind === 'special' && this.energy < SPECIAL_COST) return;
    if (kind === 'special') this.energy -= SPECIAL_COST;
    this.state = 'attack';
    this.stateFrame = 0;
    this.attack = { kind, frame: 0, hasHit: false };
  }

  // A strike connected. A foe holding block (and standing) takes one chip
  // damage and a short blockstun; anything else takes the full hit.
  landHit(foe, move, world) {
    const blocked = foe.state === 'block' && foe.y >= GROUND_Y;
    if (blocked) {
      foe.hp = Math.max(0, foe.hp - 1);
      foe.state = 'blockstun';
      foe.stateFrame = 0;
      foe.stunFrames = 8;
      foe.x += this.facing * 4;
      world.sparks(foe.x - this.facing * 26, foe.y - 80, '#9fd8ff', 8);
      world.sounds.block();
      world.shake(2);
      return;
    }
    foe.hp = Math.max(0, foe.hp - move.damage);
    foe.state = 'hit';
    foe.stateFrame = 0;
    foe.stunFrames = move.hitstun;
    foe.x += this.facing * move.knockback;
    this.energy = Math.min(100, this.energy + move.energy);
    foe.energy = Math.min(100, foe.energy + 6);
    world.sparks(foe.x - this.facing * 20, foe.y - 80, '#ffd23e', move.damage >= 10 ? 14 : 9);
    world.sounds[move === MOVES.kick ? 'kick' : 'punch']();
    world.shake(move.damage >= 10 ? 5 : 3);
    world.hitstop(move.hitstop);
    if (foe.hp <= 0) foe.state = 'ko';
  }

  // An ember bolt connected. Same rules as a strike, tuned for a projectile.
  takeBolt(damage, fromX, world) {
    const blocked = this.state === 'block' && this.y >= GROUND_Y;
    const dir = fromX < this.x ? 1 : -1;
    if (blocked) {
      this.hp = Math.max(0, this.hp - 1);
      this.state = 'blockstun';
      this.stateFrame = 0;
      this.stunFrames = 8;
      this.x += dir * 4;
      world.sparks(this.x - dir * 26, this.y - 80, '#9fd8ff', 8);
      world.sounds.block();
      return;
    }
    this.hp = Math.max(0, this.hp - damage);
    this.state = 'hit';
    this.stateFrame = 0;
    this.stunFrames = 16;
    this.x += dir * 4;
    this.energy = Math.min(100, this.energy + 6);
    world.sparks(this.x - dir * 20, this.y - 80, '#ff9a3e', 12);
    world.sounds.punch();
    world.shake(4);
    world.hitstop(5);
    if (this.hp <= 0) this.state = 'ko';
  }

  update(intent, foe, world) {
    this.stateFrame++;
    const onGround = this.y >= GROUND_Y;

    // Fighters always turn to face each other while they can act.
    if ((this.state === 'idle' || this.state === 'walk' || this.state === 'block') && foe) {
      this.facing = foe.x >= this.x ? 1 : -1;
    }

    // Holding block: enter the guard, leave it when the button is released.
    if (intent.block && onGround && (this.state === 'idle' || this.state === 'walk' || this.state === 'block')) {
      if (this.state !== 'block') {
        this.state = 'block';
        this.stateFrame = 0;
      }
    } else if (this.state === 'block') {
      this.state = 'idle';
      this.stateFrame = 0;
    }

    // Jump on the rising edge of the jump button.
    if (intent.jump && !this.prev.jump && onGround && this.canAct()) {
      this.vy = JUMP_SPEED;
      this.state = 'jump';
      this.stateFrame = 0;
      world.sounds.jump();
      world.dust(this.x, this.y);
    }

    // Attacks fire on the rising edge of their button, buffered: a press
    // made while the fighter cannot act (hitstun, recovery) is held and
    // fires the moment they can act again, while the button stays down.
    // This is what makes inputs feel responsive in a real match.
    if (intent.punch && !this.prev.punch) this.qPunch = true;
    if (intent.kick && !this.prev.kick) this.qKick = true;
    if (intent.special && !this.prev.special) this.qSpecial = true;
    if (!intent.punch) this.qPunch = false;
    if (!intent.kick) this.qKick = false;
    if (!intent.special) this.qSpecial = false;
    if (this.qPunch && this.canAct()) {
      this.startAttack('punch');
      this.qPunch = false;
    }
    if (this.qKick && this.canAct()) {
      this.startAttack('kick');
      this.qKick = false;
    }
    if (this.qSpecial && this.canAct()) {
      this.startAttack('special');
      this.qSpecial = false;
    }

    // Walking, screen-relative: left always walks left.
    if (this.state === 'idle' || this.state === 'walk') {
      let move = 0;
      if (intent.left) move -= 1;
      if (intent.right) move += 1;
      if (move !== 0) {
        this.state = 'walk';
        this.walkPhase += 0.28;
        this.x += move * WALK_SPEED;
      } else if (this.state === 'walk') {
        this.state = 'idle';
      }
    }

    // An attack in progress: launch the bolt at the end of startup, test the
    // strike box through its active frames, then recover.
    if (this.state === 'attack' && this.attack) {
      const move = MOVES[this.attack.kind];
      const f = this.attack.frame++;
      if (this.attack.kind === 'special' && f === move.startup) {
        world.spawnBolt(this);
      }
      if (
        f >= move.startup &&
        f < move.startup + move.active &&
        !this.attack.hasHit &&
        this.attack.kind !== 'special'
      ) {
        const box = this.attackBox();
        if (box && overlap(box, foe.bodyBox)) {
          this.attack.hasHit = true;
          this.landHit(foe, move, world);
        }
      }
      if (f >= move.startup + move.active + move.recover) {
        this.state = onGround ? 'idle' : 'jump';
        this.stateFrame = 0;
        this.attack = null;
      }
    }

    // Stun wears off on its own clock.
    if (this.state === 'hit' && this.stateFrame >= this.stunFrames) {
      this.state = 'idle';
      this.stateFrame = 0;
    }
    if (this.state === 'blockstun' && this.stateFrame >= this.stunFrames) {
      this.state = 'idle';
      this.stateFrame = 0;
    }

    // Gravity and landing.
    if (!onGround || this.vy < 0) {
      this.vy += GRAVITY;
      this.y += this.vy;
      if (this.y >= GROUND_Y) {
        this.y = GROUND_Y;
        this.vy = 0;
        if (this.state === 'jump') {
          this.state = 'idle';
          this.stateFrame = 0;
          world.dust(this.x, this.y);
          world.sounds.land();
        }
      }
    }

    // The arena walls stop both fighters.
    this.x = Math.max(40, Math.min(920, this.x));

    this.prev = {
      punch: intent.punch,
      kick: intent.kick,
      special: intent.special,
      jump: intent.jump,
    };
  }
}

// Draw one fighter at the origin of its own transform: feet at (0, 0),
// facing +x. The caller translates to (f.x, f.y) and mirrors by f.facing.
export function drawFighter(ctx, f, time) {
  // Ground shadow, drawn in stage space before the body transform.
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(f.x, GROUND_Y + 8, 34, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.scale(f.facing, 1);

  // A knocked-out fighter lies flat: rotate the whole figure down.
  if (f.state === 'ko') {
    ctx.translate(0, -10);
    ctx.rotate(Math.PI / 2 * 0.92);
  }

  const lean = f.state === 'hit' ? -0.16 : f.state === 'block' ? 0.06 : 0;
  ctx.rotate(lean);

  const step = Math.sin(f.walkPhase) * (f.state === 'walk' ? 10 : 0);
  const air = f.y < GROUND_Y;

  // Legs: dark trousers, swinging while walking, tucked in the air.
  ctx.strokeStyle = '#2a2118';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (f.attack && f.attack.kind === 'kick' && f.state === 'attack') {
    // The kicking leg shoots straight forward.
    ctx.moveTo(0, -56);
    ctx.lineTo(58, -72);
    ctx.moveTo(0, -56);
    ctx.lineTo(-8, 0);
  } else if (air) {
    ctx.moveTo(0, -56);
    ctx.lineTo(12, -22);
    ctx.moveTo(0, -56);
    ctx.lineTo(-12, -28);
  } else {
    ctx.moveTo(0, -56);
    ctx.lineTo(-8 + step, 0);
    ctx.moveTo(0, -56);
    ctx.lineTo(10 - step, 0);
  }
  ctx.stroke();

  // Torso: the gi top, belted at the waist.
  ctx.fillStyle = f.color;
  roundRect(ctx, -17, -106, 34, 54, 8);
  ctx.fill();
  ctx.fillStyle = f.trim;
  ctx.fillRect(-17, -62, 34, 7);

  // Back arm, always behind the torso.
  ctx.strokeStyle = f.color;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-8, -96);
  ctx.lineTo(-20, -70);
  ctx.stroke();

  // Head: skin, hair, and the fighter's mark.
  ctx.fillStyle = f.skin;
  ctx.beginPath();
  ctx.arc(2, -120, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = f.hair;
  if (f.style === 'band') {
    // Spiky hair under a knotted headband, tails fluttering behind.
    ctx.beginPath();
    ctx.moveTo(-11, -122);
    ctx.lineTo(-6, -138);
    ctx.lineTo(-1, -126);
    ctx.lineTo(4, -140);
    ctx.lineTo(9, -126);
    ctx.lineTo(14, -134);
    ctx.lineTo(15, -120);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = f.trim;
    ctx.fillRect(-11, -124, 26, 4);
    ctx.beginPath();
    ctx.moveTo(-11, -122);
    ctx.lineTo(-24, -112 + Math.sin(time * 0.12) * 3);
    ctx.lineTo(-22, -118);
    ctx.closePath();
    ctx.fill();
  } else {
    // A topknot and a plain band.
    ctx.beginPath();
    ctx.arc(2, -131, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(2, -120, 13, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = f.trim;
    ctx.fillRect(-11, -126, 26, 4);
  }
  // The eye, a single determined dot.
  ctx.fillStyle = '#1c1210';
  ctx.beginPath();
  ctx.arc(8, -121, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Front arm: the one that punches, blocks and braces.
  ctx.strokeStyle = f.color;
  ctx.lineWidth = 8;
  ctx.beginPath();
  if (f.state === 'win') {
    // The winner's fist in the air.
    ctx.moveTo(8, -96);
    ctx.lineTo(16, -132);
  } else if (f.attack && f.attack.kind === 'punch' && f.state === 'attack') {
    const ext = f.attack.frame < MOVES.punch.startup ? 18 : 46;
    ctx.moveTo(8, -96);
    ctx.lineTo(8 + ext, -92);
  } else if (f.state === 'block' || f.state === 'blockstun') {
    ctx.moveTo(8, -96);
    ctx.lineTo(24, -104);
    ctx.moveTo(8, -96);
    ctx.lineTo(24, -84);
  } else if (f.state === 'hit') {
    ctx.moveTo(8, -96);
    ctx.lineTo(-14, -108);
  } else {
    ctx.moveTo(8, -96);
    ctx.lineTo(18, -72);
  }
  ctx.stroke();

  // Fists: skin-coloured circles at the end of each arm.
  ctx.fillStyle = f.skin;
  ctx.beginPath();
  if (f.state === 'win') {
    ctx.arc(16, -132, 6, 0, Math.PI * 2);
  } else if (f.attack && f.attack.kind === 'punch' && f.state === 'attack') {
    const ext = f.attack.frame < MOVES.punch.startup ? 18 : 46;
    ctx.arc(10 + ext, -92, 6, 0, Math.PI * 2);
  } else if (f.state === 'block' || f.state === 'blockstun') {
    ctx.arc(24, -104, 5, 0, Math.PI * 2);
    ctx.arc(24, -84, 5, 0, Math.PI * 2);
  } else {
    ctx.arc(18, -72, 5, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-20, -70, 5, 0, Math.PI * 2);
  ctx.fill();

  // A fighter with a full ember meter glows faintly at the feet.
  if (f.energy >= SPECIAL_COST && f.state !== 'ko') {
    ctx.fillStyle = 'rgba(255, 160, 60, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 30, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
