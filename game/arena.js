// Ember Clash — the arena: a dusk duelling ground drawn fresh every frame.
// Sky, low sun, mountain ridges, a wooden gate, paper lanterns, a cracked
// stone platform and drifting embers. Everything is a function of the frame
// count, so the same frame always draws the same stage.

export const VIEW_W = 960;
export const VIEW_H = 540;
export const GROUND_Y = 470;

export function drawArena(ctx, frame) {
  // Dusk sky.
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#2b1b4d');
  sky.addColorStop(0.45, '#7a2d5e');
  sky.addColorStop(0.72, '#e2603c');
  sky.addColorStop(1, '#f7a54a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // The low sun, hazed.
  const glow = ctx.createRadialGradient(700, 300, 10, 700, 300, 190);
  glow.addColorStop(0, 'rgba(255, 220, 160, 0.9)');
  glow.addColorStop(0.35, 'rgba(255, 180, 110, 0.45)');
  glow.addColorStop(1, 'rgba(255, 160, 90, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(480, 80, 440, 440);
  ctx.fillStyle = '#ffd9a0';
  ctx.beginPath();
  ctx.arc(700, 300, 62, 0, Math.PI * 2);
  ctx.fill();

  // A few early stars above the dusk.
  ctx.fillStyle = 'rgba(255, 244, 214, 0.8)';
  for (let i = 0; i < 24; i++) {
    const sx = (i * 173.1 + 41) % VIEW_W;
    const sy = (i * 89.7 + 23) % 150;
    const tw = 0.4 + 0.35 * Math.sin(frame * 0.03 + i * 2.1);
    ctx.globalAlpha = tw;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Two mountain ridges, far and near.
  ctx.fillStyle = '#4a2a5e';
  ridge(ctx, 0, 330, 150, 90);
  ctx.fillStyle = '#33203f';
  ridge(ctx, 0, 380, 110, 70);

  // A wooden gate standing behind the fighters.
  ctx.fillStyle = '#3a1f2e';
  ctx.fillRect(392, 250, 18, 220);
  ctx.fillRect(550, 250, 18, 220);
  ctx.fillRect(360, 236, 240, 16);
  ctx.fillRect(376, 262, 208, 10);
  ctx.fillStyle = '#57293a';
  ctx.fillRect(360, 228, 240, 8);

  // Paper lanterns on their posts, warm against the dusk.
  drawLantern(ctx, 108, 470);
  drawLantern(ctx, 852, 470);

  // The stone platform: a pale top edge, dark stone, a few cracks.
  ctx.fillStyle = '#6d5b4c';
  ctx.fillRect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y);
  ctx.fillStyle = '#8a7561';
  ctx.fillRect(0, GROUND_Y, VIEW_W, 6);
  ctx.strokeStyle = 'rgba(40, 26, 18, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(180, GROUND_Y + 6);
  ctx.lineTo(196, GROUND_Y + 26);
  ctx.lineTo(188, GROUND_Y + 44);
  ctx.moveTo(620, GROUND_Y + 6);
  ctx.lineTo(640, GROUND_Y + 30);
  ctx.moveTo(760, GROUND_Y + 6);
  ctx.lineTo(748, GROUND_Y + 38);
  ctx.stroke();

  // Drifting embers: fixed seeds, rising with the frame count, so a given
  // frame always shows the same motes.
  for (let i = 0; i < 26; i++) {
    const x = (i * 97.3 + frame * 0.35) % VIEW_W;
    const y = 500 - ((i * 57.7 + frame * 0.55) % 500);
    const tw = 0.35 + 0.3 * Math.sin(frame * 0.05 + i * 1.7);
    ctx.fillStyle = `rgba(255, ${150 + (i % 3) * 20}, 60, ${tw})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.6 + (i % 3) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function ridge(ctx, x0, baseY, peakH, step) {
  ctx.beginPath();
  ctx.moveTo(x0, baseY + 120);
  ctx.lineTo(x0, baseY);
  let x = x0;
  let up = true;
  while (x < VIEW_W) {
    x += step + ((x * 37) % 50);
    ctx.lineTo(Math.min(x, VIEW_W), up ? baseY - peakH * (0.5 + ((x * 13) % 50) / 100) : baseY - 12);
    up = !up;
  }
  ctx.lineTo(VIEW_W, baseY + 120);
  ctx.closePath();
  ctx.fill();
}

function drawLantern(ctx, x, groundY) {
  ctx.fillStyle = '#241420';
  ctx.fillRect(x - 3, groundY - 120, 6, 120);
  ctx.fillStyle = '#ffcf8a';
  ctx.beginPath();
  ctx.ellipse(x, groundY - 138, 20, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 120, 40, 0.85)';
  ctx.beginPath();
  ctx.ellipse(x, groundY - 138, 12, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  const halo = ctx.createRadialGradient(x, groundY - 138, 4, x, groundY - 138, 52);
  halo.addColorStop(0, 'rgba(255, 190, 110, 0.35)');
  halo.addColorStop(1, 'rgba(255, 190, 110, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, groundY - 138, 52, 0, Math.PI * 2);
  ctx.fill();
}
