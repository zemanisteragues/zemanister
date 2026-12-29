/**
 * The small projector beside the start pad. The gate already carries the name,
 * role and tagline. Keep the two extra facts big enough to read from the rover
 * and leave the full introduction on the pad's interactive card.
 */
import * as THREE from 'three';
import { FONTS, PALETTE } from '../../../config';
import { InkTexture } from '../../../render/lettering';
import type { PortfolioContent } from '../../../content';

export function makeWelcomeTexture(owner: PortfolioContent['owner']): THREE.CanvasTexture {
  // Match the 3 × 1.7 m projector. At 210 px wide the facts are about 20 px.
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 510;
  const g = canvas.getContext('2d', { alpha: false });
  if (!g) throw new Error('2D canvas is unavailable');

  const { uiBg, uiInk, accent2 } = PALETTE;
  const sky = g.createLinearGradient(0, 0, canvas.width, 0);
  sky.addColorStop(0, uiBg);
  sky.addColorStop(1, PALETTE.skyMid);
  g.fillStyle = sky;
  g.fillRect(0, 0, canvas.width, canvas.height);

  // One large heading and the same monogram as the flag on the pad.
  g.fillStyle = accent2;
  g.font = `700 122px ${FONTS.mono}`;
  g.fillText('PROFILE', 48, 145);
  g.fillRect(54, 196, 792, 6);
  g.beginPath();
  g.arc(779, 101, 66, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = uiBg;
  g.font = `700 70px ${FONTS.display}`;
  g.textAlign = 'center';
  g.fillText(owner.initials.trim().toUpperCase(), 779, 126, 102);
  g.textAlign = 'left';

  const location = owner.location.trim();
  const status = owner.status.trim();
  g.fillStyle = uiInk;
  g.strokeStyle = accent2;
  g.lineWidth = 10;
  g.font = `700 86px ${FONTS.display}`;
  if (location) {
    const y = status ? 288 : 346;
    // Location pin.
    g.beginPath();
    g.arc(88, y - 8, 29, Math.PI * 0.8, Math.PI * 2.2);
    g.lineTo(88, y + 36);
    g.closePath();
    g.stroke();
    g.beginPath();
    g.arc(88, y - 8, 5, 0, 2 * Math.PI);
    g.stroke();
    g.fillText(location, 158, y + 30, 688);
  }
  if (status) {
    const y = location ? 406 : 346;
    g.beginPath();
    g.arc(88, y, 29, 0, 2 * Math.PI);
    g.stroke();
    g.fillText(status, 158, y + 30, 688);
    g.fillStyle = accent2;
    g.beginPath();
    g.arc(88, y, 13, 0, 2 * Math.PI);
    g.fill();
  }

  return new InkTexture(canvas);
}
