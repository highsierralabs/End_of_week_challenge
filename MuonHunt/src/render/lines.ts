// Lines with a width in screen pixels. The kit keeps every material's resolution current.
import { Color, Vector2 } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';

export interface FatLine {
  mesh: LineSegments2;
  material: LineMaterial;
  /** the width asked for, in CSS pixels */
  width: number;
  dispose(): void;
}

export interface LineKit {
  make(positions: number[], color: string, intensity: number, widthPx: number, opacity?: number): FatLine;
  resize(width: number, height: number, pixelRatio: number): void;
}

export function createLineKit(): LineKit {
  const live = new Set<FatLine>();
  const size = new Vector2(1, 1);
  let ratio = 1;
  return {
    make(positions, color, intensity, widthPx, opacity = 1) {
      const geometry = new LineSegmentsGeometry();
      geometry.setPositions(positions);
      const material = new LineMaterial({
        color: new Color(color).multiplyScalar(intensity).getHex(),
        linewidth: widthPx * ratio,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      // keep values above 1 (for bloom), which a hex colour cannot carry
      material.color.set(color).multiplyScalar(intensity);
      material.resolution.copy(size);
      const mesh = new LineSegments2(geometry, material);
      mesh.frustumCulled = false;
      const line: FatLine = {
        mesh,
        material,
        width: widthPx,
        dispose() {
          live.delete(line);
          mesh.removeFromParent();
          geometry.dispose();
          material.dispose();
        },
      };
      live.add(line);
      return line;
    },
    resize(width, height, pixelRatio) {
      ratio = pixelRatio;
      size.set(width * pixelRatio, height * pixelRatio);
      for (const l of live) {
        l.material.resolution.copy(size);
        l.material.linewidth = l.width * ratio;
      }
    },
  };
}
