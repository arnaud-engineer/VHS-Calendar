import { cameraDepth } from './shaders.js';
import { clamp, lerp } from './vecteurs.js';

// Les listes découpent les maillages selon leur rôle dans les passes de rendu.
export function createSceneMeshes({
  scene,
  raw,
  rawIndices,
  geometryStride,
  hangingStars,
  garlandMaterials,
  nonCasters,
}) {
  const mouldedPlastic = new Set([
    'tape_erase_tab',
    'tv_case',
    'tv_bezel',
    'tv_fascia',
    'tv_panel',
    'tape_shell',
    'tape_grip',
    'tape_bottom_grip',
    'tape_shutter_end',
    'tape_lid',
    'tape_lid_end',
    'tape_lid_cheek',
    'tape_lid_inner',
    'tape_label_pad',
    'tape_release',
    'tape_release_left',
  ]);
  const terrainMeshes = scene.ranges.filter(([, material]) => material === 'winter_snow');
  const treeHidden = scene.treeSpots.map(() => false);
  function updateTreeVisibility({ eye, mag }) {
    const clearance = cameraDepth.near * Math.hypot(1, 1 / mag[0], 1 / mag[1]);
    scene.treeSpots.forEach(([x, z, height, width], index) => {
      const margin = clearance + (treeHidden[index] ? 0.18 : 0);
      const tier = clamp(Math.floor(((eye[1] - margin) / height) * 4), 0, 3);
      const radius = width * (1.22 - 0.24 * tier);
      treeHidden[index] =
        eye[1] >= -margin &&
        eye[1] <= height + 0.68 + margin &&
        Math.hypot(eye[0] - x, eye[2] - z) <= radius + margin;
    });
  }
  const meshPositions = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const meshIndices = new DataView(rawIndices.buffer, rawIndices.byteOffset, rawIndices.byteLength);
  const sceneMeshes = [];
  const treeBounds = scene.treeSpots.map(() => [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ]);
  for (const range of scene.ranges) {
    const [group, material, start, count, offset] = range;
    if (
      material === 'winter_snow' ||
      (group >= scene.stickerGroup && !hangingStars.has(group) && !scene.creditGroups.includes(group))
    )
      continue;
    if (group !== scene.winterGroup) {
      sceneMeshes.push(range);
      continue;
    }
    // Existing winter batches share materials. Split their draw ranges by pine.
    let previous;
    for (let first = start; first < start + count; first += 3) {
      const vertex = offset + meshIndices.getUint16(first * 2, true) * geometryStride;
      const x = meshPositions.getFloat32(vertex, true),
        z = meshPositions.getFloat32(vertex + 8, true);
      let tree = 0,
        distance = Infinity;
      scene.treeSpots.forEach(([tx, tz], index) => {
        const squared = (tx - x) ** 2 + (tz - z) ** 2;
        if (squared < distance) {
          tree = index;
          distance = squared;
        }
      });
      const [min, max] = treeBounds[tree];
      for (let index = first; index < first + 3; index++) {
        const address = offset + meshIndices.getUint16(index * 2, true) * geometryStride;
        for (let axis = 0; axis < 3; axis++) {
          const value = meshPositions.getFloat32(address + axis * 4, true);
          min[axis] = Math.min(min[axis], value);
          max[axis] = Math.max(max[axis], value);
        }
      }
      if (previous?.[7] === tree) previous[3] += 3;
      else {
        previous = [group, material, first, 3, offset, undefined, undefined, tree];
        sceneMeshes.push(previous);
      }
    }
  }
  const isGlassMesh = ([, material]) => material === 'tape_clear' || material === 'tape_reel_clear';
  const glassMeshes = sceneMeshes.filter(isGlassMesh);
  const opaqueMeshes = sceneMeshes.filter((range) => !isGlassMesh(range));
  const emissionMeshes = opaqueMeshes.filter(
    ([, material]) =>
      ['crt', 'tv_display', 'light', 'tv_standby', 'tv_record', 'tv_timer'].includes(material) ||
      garlandMaterials.includes(material)
  );
  const shadowMeshes = [];
  for (const [group, material, start, count, offset] of opaqueMeshes) {
    if (
      scene.creditGroups.includes(group) ||
      hangingStars.has(group) ||
      nonCasters.has(material) ||
      material.startsWith('foil_') ||
      material.startsWith('tape_day_') ||
      material.startsWith('sticker_art_')
    )
      continue;
    const previous = shadowMeshes.at(-1);
    if (previous && previous[0] === group && previous[3] === offset && previous[1] + previous[2] === start) {
      previous[2] += count;
    } else shadowMeshes.push([group, start, count, offset]);
  }
  const stickerMeshes = new Map();
  for (const range of scene.ranges) {
    const [group] = range;
    if (group < scene.stickerGroup || hangingStars.has(group) || scene.creditGroups.includes(group)) continue;
    if (!stickerMeshes.has(group)) stickerMeshes.set(group, []);
    stickerMeshes.get(group).push(range);
  }
  const noHoverShadow = [0, 0, 0, 0];
  const noDrawerCenter = [0, 0];
  function windingScale(side, progress) {
    const [empty, full] = scene.tapeWindingRadii;
    const fill = side < 0 ? 1 - progress : progress;
    return Math.sqrt(lerp(empty * empty, full * full, fill)) / (side < 0 ? full : empty);
  }
  // Only reject drawers fully outside a camera plane. They still participate
  // in the shadow pass, since even an offscreen drawer can cast a visible shadow.
  function boundsToCullVolume(min, max) {
    return [
      min.map((value, axis) => (value + max[axis]) * 0.5),
      min.map((value, axis) => (max[axis] - value) * 0.5 + 0.015),
    ];
  }
  const shelfTapeCullVolume = boundsToCullVolume(...scene.shelfTapeBounds);
  const shelfRemoteCullVolume = boundsToCullVolume(...scene.shelfRemoteBounds);
  const drawerCullVolumes = Object.entries(scene.drawerBounds).map(([day, [min, max]]) => [
    Number(day),
    boundsToCullVolume(min, max),
  ]);
  return {
    mouldedPlastic,
    terrainMeshes,
    treeHidden,
    treeCullVolumes: treeBounds.map(([min, max]) =>
      Number.isFinite(min[0]) ? boundsToCullVolume(min, max) : null
    ),
    updateTreeVisibility,
    glassMeshes,
    opaqueMeshes,
    emissionMeshes,
    shadowMeshes,
    stickerMeshes,
    noHoverShadow,
    noDrawerCenter,
    windingScale,
    drawerCullVolumes,
    shelfTapeCullVolume,
    shelfRemoteCullVolume,
  };
}
