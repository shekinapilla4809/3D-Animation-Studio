import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Canvas,
  useFrame,
  useThree,
} from "@react-three/fiber";

import {
  Grid,
  OrbitControls,
  TransformControls,
  Sky,
} from "@react-three/drei";

import * as THREE from "three";

import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";

import { FFmpeg } from "@ffmpeg/ffmpeg";
import {
  toBlobURL,
  fetchFile,
} from "@ffmpeg/util";

import "./App.css";

/* =========================================================
   CONSTANTS
========================================================= */

const MODEL_EXTENSIONS = [
  ".glb",
  ".gltf",
  ".fbx",
];

const VIDEO_EXTENSIONS = [".mp4", ".webm", ".ogg", ".ogv", ".mov"];

const uid = (
  prefix = "id"
) =>
  `${prefix}_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 10)}`;

const clamp = (
  value,
  min,
  max
) =>
  THREE.MathUtils.clamp(
    Number(value) || 0,
    min,
    max
  );

const extensionOf = (
  file
) =>
  file?.name
    ?.toLowerCase()
    .split(".")
    .pop() || "";

const stripExt = (
  name = ""
) =>
  name.replace(
    /\.[^/.]+$/,
    ""
  );

const isModelFile = (
  file
) =>
  MODEL_EXTENSIONS.includes(
    `.${extensionOf(file)}`
  );

const isVideoFile = (file) => VIDEO_EXTENSIONS.includes(`.${extensionOf(file)}`);

const formatTime = (
  value
) => {
  const total =
    Math.max(
      0,
      Number(value) || 0
    );

  const minutes =
    Math.floor(
      total / 60
    );

  const seconds =
    Math.floor(
      total % 60
    );

  return `${String(
    minutes
  ).padStart(
    2,
    "0"
  )}:${String(
    seconds
  ).padStart(
    2,
    "0"
  )}`;
};

function downloadBlob(
  blob,
  filename
) {
  const url =
    URL.createObjectURL(
      blob
    );

  const anchor =
    document.createElement(
      "a"
    );

  anchor.href = url;
  anchor.download =
    filename;

  document.body.appendChild(
    anchor
  );

  anchor.click();

  anchor.remove();

  setTimeout(
    () =>
      URL.revokeObjectURL(
        url
      ),
    3000
  );
}

/* =========================================================
   FILE LOADING
========================================================= */

function load3DFile(
  file
) {
  return new Promise(
    (
      resolve,
      reject
    ) => {
      if (!file) {
        reject(
          new Error(
            "No file selected."
          )
        );
        return;
      }

      const url =
        URL.createObjectURL(
          file
        );

      const fail = (
        error
      ) => {
        URL.revokeObjectURL(
          url
        );

        reject(
          error ||
            new Error(
              "3D file loading failed."
            )
        );
      };

      if (
        extensionOf(
          file
        ) === "fbx"
      ) {
        const loader =
          new FBXLoader();

        loader.load(
          url,
          (object) => {
            URL.revokeObjectURL(
              url
            );

            resolve({
              object,
              animations:
                object.animations ||
                [],
              type:
                "fbx",
            });
          },
          undefined,
          fail
        );

        return;
      }

      const loader =
        new GLTFLoader();

      loader.load(
        url,
        (gltf) => {
          URL.revokeObjectURL(
            url
          );

          resolve({
            object:
              gltf.scene,
            animations:
              gltf.animations ||
              [],
            type:
              "gltf",
          });
        },
        undefined,
        fail
      );
    }
  );
}

/* =========================================================
   RIG INFORMATION
========================================================= */

function getRigInfo(
  object
) {
  const bones = [];
  const skinnedMeshes = [];

  object?.traverse(
    (child) => {
      if (child.isBone) {
        bones.push(child);
      }

      if (
        child.isSkinnedMesh
      ) {
        skinnedMeshes.push(
          child
        );
      }
    }
  );

  return {
    bones,
    skinnedMeshes,
    rigged:
      bones.length > 0 &&
      skinnedMeshes.length > 0,
  };
}

/* =========================================================
   NORMALIZE BONE
========================================================= */

function normalizeBoneName(
  name = ""
) {
  return String(name)
    .replace(
      /^.*\[/,
      ""
    )
    .replace(
      /\].*$/,
      ""
    )
    .replace(
      /^.*\//,
      ""
    )
    .toLowerCase()
    .replace(
      /mixamorig/g,
      ""
    )
    .replace(
      /mixamo/g,
      ""
    )
    .replace(
      /armature/g,
      ""
    )
    .replace(
      /metarig/g,
      ""
    )
    .replace(
      /bip01/g,
      ""
    )
    .replace(
      /bip/g,
      ""
    )
    .replace(
      /joint/g,
      ""
    )
    .replace(
      /bone/g,
      ""
    )
    .replace(
      /left/g,
      "l"
    )
    .replace(
      /right/g,
      "r"
    )
    .replace(
      /upper/g,
      ""
    )
    .replace(
      /lower/g,
      ""
    )
    .replace(
      /[\s_\-.:/\\]/g,
      ""
    );
}

const BONE_ALIASES = {
  hips: [
    "hips",
    "hip",
    "pelvis",
    "root",
    "rootbone",
    "master",
    "center",
  ],

  spine: [
    "spine",
    "spine1",
    "spine01",
  ],

  spine2: [
    "spine2",
    "spine02",
    "chest",
    "upperchest",
  ],

  neck: [
    "neck",
  ],

  head: [
    "head",
  ],

  leftupperarm: [
    "leftupperarm",
    "upperarml",
    "lupperarm",
    "leftarm",
    "arml",
  ],

  leftlowerarm: [
    "leftlowerarm",
    "lowerarml",
    "lforearm",
    "leftforearm",
    "forearml",
  ],

  lefthand: [
    "lefthand",
    "handl",
    "lhand",
  ],

  rightupperarm: [
    "rightupperarm",
    "upperarmr",
    "rupperarm",
    "rightarm",
    "armr",
  ],

  rightlowerarm: [
    "rightlowerarm",
    "lowerarmr",
    "rforearm",
    "rightforearm",
    "forearmr",
  ],

  righthand: [
    "righthand",
    "handr",
    "rhand",
  ],

  leftupperleg: [
    "leftupperleg",
    "thighl",
    "lthigh",
    "leftthigh",
  ],

  leftlowerleg: [
    "leftlowerleg",
    "calfl",
    "lcalf",
    "leftcalf",
    "shinl",
  ],

  leftfoot: [
    "leftfoot",
    "footl",
    "lfoot",
  ],

  rightupperleg: [
    "rightupperleg",
    "thighr",
    "rthigh",
    "rightthigh",
  ],

  rightlowerleg: [
    "rightlowerleg",
    "calfr",
    "rcalf",
    "rightcalf",
    "shinr",
  ],

  rightfoot: [
    "rightfoot",
    "footr",
    "rfoot",
  ],
};

function findTargetBone(
  sourceName,
  targetBones
) {
  const source =
    normalizeBoneName(
      sourceName
    );

  if (!source) {
    return null;
  }

  const exact =
    targetBones.find(
      (bone) =>
        normalizeBoneName(
          bone.name
        ) === source
    );

  if (exact) {
    return exact;
  }

  for (const aliases of Object.values(
    BONE_ALIASES
  )) {
    const normalized =
      aliases.map(
        normalizeBoneName
      );

    if (
      !normalized.includes(
        source
      )
    ) {
      continue;
    }

    const found =
      targetBones.find(
        (bone) =>
          normalized.includes(
            normalizeBoneName(
              bone.name
            )
          )
      );

    if (found) {
      return found;
    }
  }

  return (
    targetBones.find(
      (bone) => {
        const target =
          normalizeBoneName(
            bone.name
          );

        return (
          target &&
          (target.includes(
            source
          ) ||
            source.includes(
              target
            ))
        );
      }
    ) || null
  );
}

/* =========================================================
   TRACK HELPERS
========================================================= */

function getTrackNodeName(
  trackName
) {
  const index =
    trackName.lastIndexOf(
      "."
    );

  if (index < 0) {
    return "";
  }

  return trackName
    .slice(
      0,
      index
    )
    .replace(
      /^.*\[/,
      ""
    )
    .replace(
      /\].*$/,
      ""
    )
    .replace(
      /^.*\//,
      ""
    );
}

function getTrackProperty(
  trackName
) {
  const index =
    trackName.lastIndexOf(
      "."
    );

  return index < 0
    ? ""
    : trackName.slice(
        index + 1
      );
}

/* =========================================================
   ROOT MOTION
========================================================= */

function isRootLikeBone(
  name
) {
  const n =
    normalizeBoneName(
      name
    );

  return (
    [
      "root",
      "rootbone",
      "hips",
      "hip",
      "pelvis",
      "master",
      "center",
    ].includes(n) ||
    n.includes("root")
  );
}

function findRootMotionTrack(
  sourceClip
) {
  const tracks =
    sourceClip?.tracks ||
    [];

  const positionTracks =
    tracks.filter(
      (track) => {
        const property =
          getTrackProperty(
            track.name
          );

        return (
          track instanceof
            THREE.VectorKeyframeTrack &&
          [
            "position",
            "translation",
          ].includes(
            property
          )
        );
      }
    );

  if (
    !positionTracks.length
  ) {
    return null;
  }

  return (
    positionTracks.find(
      (track) =>
        isRootLikeBone(
          getTrackNodeName(
            track.name
          )
        )
    ) ||
    positionTracks[0]
  );
}

function buildRootMotionData(
  sourceObject,
  targetCharacter,
  sourceClip
) {
  const track =
    findRootMotionTrack(
      sourceClip
    );

  if (
    !track?.times?.length
  ) {
    return null;
  }

  const valueSize =
    track.getValueSize();

  const first =
    new THREE.Vector3(
      track.values[0],
      track.values[1],
      track.values[2]
    );

  const lastIndex =
    (track.times.length - 1) *
    valueSize;

  const last =
    new THREE.Vector3(
      track.values[
        lastIndex
      ],
      track.values[
        lastIndex + 1
      ],
      track.values[
        lastIndex + 2
      ]
    );

  const sourceBox =
    new THREE.Box3().setFromObject(
      sourceObject
    );

  const targetBox =
    new THREE.Box3().setFromObject(
      targetCharacter
    );

  const sourceHeight =
    Math.max(
      0.001,
      sourceBox.max.y -
        sourceBox.min.y
    );

  const targetHeight =
    Math.max(
      0.001,
      targetBox.max.y -
        targetBox.min.y
    );

  return {
    track,

    times:
      Array.from(
        track.times
      ),

    values:
      Array.from(
        track.values
      ),

    valueSize,

    duration:
      Math.max(
        0.001,
        sourceClip.duration ||
          track.times[
            track.times.length -
              1
          ] ||
          0.001
      ),

    first,

    last,

    delta:
      last
        .clone()
        .sub(first),

    scale:
      clamp(
        targetHeight /
          sourceHeight,
        0.01,
        100
      ),

    boneName:
      getTrackNodeName(
        track.name
      ),
  };
}

function sampleRootMotion(
  data,
  time
) {
  if (!data) {
    return new THREE.Vector3();
  }

  const duration =
    data.duration;

  const elapsed =
    Math.max(
      0,
      Number(time) || 0
    );

  const cycle =
    Math.floor(
      elapsed / duration
    );

  const localTime =
    Math.min(
      elapsed -
        cycle *
          duration,
      duration
    );

  const interpolant =
    data.track.createInterpolant(
      new Float32Array(
        data.valueSize
      )
    );

  const sampled =
    interpolant.evaluate(
      localTime
    );

  return new THREE.Vector3(
    sampled[0],
    sampled[1],
    sampled[2]
  )
    .sub(data.first)
    .add(
      data.delta
        .clone()
        .multiplyScalar(
          cycle
        )
    )
    .multiplyScalar(
      data.scale
    );
}

/* =========================================================
   RETARGET
========================================================= */

function createRetargetedClip(
  targetCharacter,
  sourceObject,
  sourceClip
) {
  const targetRig = getRigInfo(targetCharacter);
  const sourceRig = getRigInfo(sourceObject);

  if (!targetRig.bones.length) {
    throw new Error("Target character has no bones.");
  }

  if (!sourceRig.bones.length) {
    throw new Error("Animation source has no bones.");
  }

  targetCharacter.updateMatrixWorld(true);
  sourceObject.updateMatrixWorld(true);

  const rootTrack = findRootMotionTrack(sourceClip);
  const targetBySource = new Map();
  const sourceRest = new Map();
  const targetRest = new Map();

  sourceRig.bones.forEach((bone) => {
    sourceRest.set(bone, bone.quaternion.clone());
  });

  targetRig.bones.forEach((bone) => {
    targetRest.set(bone, bone.quaternion.clone());
  });

  const getMappedTarget = (sourceBoneName) => {
    const key = normalizeBoneName(sourceBoneName);
    if (!key) return null;
    if (targetBySource.has(key)) return targetBySource.get(key);

    const target = findTargetBone(sourceBoneName, targetRig.bones);
    targetBySource.set(key, target || null);
    return target || null;
  };

  const outputTracks = [];

  for (const sourceTrack of sourceClip.tracks) {
    const property = getTrackProperty(sourceTrack.name);
    const sourceBoneName = getTrackNodeName(sourceTrack.name);
    if (!sourceBoneName) continue;

    const target = getMappedTarget(sourceBoneName);
    if (!target) continue;

    /*
      Mixamo/FBX animation quaternions are relative to the SOURCE bind pose.
      The old implementation copied those quaternions directly to the target
      bone. That works only when both rigs have identical rest rotations.
      VRM/AccuRIG/other rigs often do not, which is why imported clips could
      stay in T-pose or bend incorrectly.

      Convert:
        source animated rotation -> source rest space -> target rest space

      targetAnimated = targetRest * inverse(sourceRest) * sourceAnimated
    */
    if (
      sourceTrack instanceof THREE.QuaternionKeyframeTrack &&
      property === "quaternion"
    ) {
      const sourceBone = sourceRig.bones.find(
        (bone) => normalizeBoneName(bone.name) === normalizeBoneName(sourceBoneName)
      );

      const sourceRestQuat = sourceBone
        ? sourceRest.get(sourceBone)?.clone() || new THREE.Quaternion()
        : new THREE.Quaternion();

      const targetRestQuat =
        targetRest.get(target)?.clone() || new THREE.Quaternion();

      const correction = targetRestQuat
        .clone()
        .multiply(sourceRestQuat.clone().invert());

      const values = Array.from(sourceTrack.values);
      const converted = new Array(values.length);
      const sourceQ = new THREE.Quaternion();
      const outputQ = new THREE.Quaternion();

      for (let i = 0; i < values.length; i += 4) {
        sourceQ.set(
          values[i],
          values[i + 1],
          values[i + 2],
          values[i + 3]
        ).normalize();

        outputQ.copy(correction).multiply(sourceQ).normalize();

        converted[i] = outputQ.x;
        converted[i + 1] = outputQ.y;
        converted[i + 2] = outputQ.z;
        converted[i + 3] = outputQ.w;
      }

      outputTracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${target.name}.quaternion`,
          Array.from(sourceTrack.times),
          converted
        )
      );

      continue;
    }

    /*
      Keep normal scale tracks when present. Usually Mixamo does not need
      them, but preserving them makes non-Mixamo clips more compatible.
    */
    if (
      sourceTrack instanceof THREE.VectorKeyframeTrack &&
      property === "scale"
    ) {
      outputTracks.push(
        new THREE.VectorKeyframeTrack(
          `${target.name}.scale`,
          Array.from(sourceTrack.times),
          Array.from(sourceTrack.values)
        )
      );
      continue;
    }

    /*
      Root/hips translation is special. We do NOT copy X/Z translation into
      the character object because that makes an animation walk away from the
      exact location selected in the editor.

      When rootMotion is enabled later, the separate root-motion system handles
      X/Z. When it is disabled (the default), we still keep the Y movement so
      footsteps, crouches and jumps can animate without moving the character
      around the scene.
    */
    if (
      sourceTrack instanceof THREE.VectorKeyframeTrack &&
      ["position", "translation"].includes(property) &&
      sourceTrack === rootTrack
    ) {
      const values = Array.from(sourceTrack.values);
      const firstX = values[0] ?? 0;
      const firstY = values[1] ?? 0;
      const firstZ = values[2] ?? 0;
      const sourceBox = new THREE.Box3().setFromObject(sourceObject);
      const targetBox = new THREE.Box3().setFromObject(targetCharacter);
      const sourceHeight = Math.max(0.001, sourceBox.max.y - sourceBox.min.y);
      const targetHeight = Math.max(0.001, targetBox.max.y - targetBox.min.y);
      const heightScale = clamp(targetHeight / sourceHeight, 0.01, 100);
      const targetBase = target.position.clone();

      for (let i = 0; i < values.length; i += 3) {
        /* Keep the target rig's bind position and only transfer animation delta. */
        values[i] = targetBase.x + (values[i] - firstX) * heightScale;
        values[i + 1] = targetBase.y + (values[i + 1] - firstY) * heightScale;
        values[i + 2] = targetBase.z + (values[i + 2] - firstZ) * heightScale;
      }

      outputTracks.push(
        new THREE.VectorKeyframeTrack(
          `${target.name}.position`,
          Array.from(sourceTrack.times),
          values
        )
      );
    }
  }

  if (!outputTracks.length) {
    throw new Error(
      "No compatible animation tracks found. Check the source and target skeletons."
    );
  }

  const clip = new THREE.AnimationClip(
    `${sourceClip.name || "Animation"}_Retargeted`,
    sourceClip.duration,
    outputTracks
  );

  clip.userData = {
    rootMotion: buildRootMotionData(
      sourceObject,
      targetCharacter,
      sourceClip
    ),
  };

  return clip;
}

/* =========================================================
   PREPARE MODEL
========================================================= */

function prepareModel(
  object,
  targetSize = 3
) {
  if (!object) {
    return object;
  }

  object.traverse(
    (child) => {
      if (!child.isMesh) {
        return;
      }

      child.castShadow = true;
      child.receiveShadow = true;

      const materials =
        Array.isArray(
          child.material
        )
          ? child.material
          : [child.material];

      materials.forEach(
        (material) => {
          if (
            material?.map
          ) {
            material.map.colorSpace =
              THREE.SRGBColorSpace;
          }
        }
      );
    }
  );

  makeFBXMaterialPreviewFriendly(object);

  object.updateMatrixWorld(
    true
  );

  const box =
    new THREE.Box3().setFromObject(
      object
    );

  const size =
    box.getSize(
      new THREE.Vector3()
    );

  const maxDimension =
    Math.max(
      size.x,
      size.y,
      size.z
    );

  if (
    maxDimension > 0 &&
    Number.isFinite(
      maxDimension
    )
  ) {
    object.scale.multiplyScalar(
      targetSize /
        maxDimension
    );
  }

  object.updateMatrixWorld(
    true
  );

  const centered =
    new THREE.Box3().setFromObject(
      object
    );

  const center =
    centered.getCenter(
      new THREE.Vector3()
    );

  object.position.x -=
    center.x;

  object.position.z -=
    center.z;

  object.updateMatrixWorld(
    true
  );

  const ground =
    new THREE.Box3().setFromObject(
      object
    );

  object.position.y -=
    ground.min.y;

  object.updateMatrixWorld(
    true
  );

  return object;
}

/* =========================================================
   DISPOSE
========================================================= */

function disposeObject(
  object
) {
  if (!object) {
    return;
  }

  object.traverse(
    (child) => {
      child.geometry?.dispose?.();

      const materials =
        Array.isArray(
          child.material
        )
          ? child.material
          : [child.material];

      materials.forEach(
        (material) => {
          material?.map?.dispose?.();
          material?.normalMap?.dispose?.();
          material?.roughnessMap?.dispose?.();
          material?.metalnessMap?.dispose?.();
          material?.dispose?.();
        }
      );
    }
  );
}

/* =========================================================
   FBX MATERIAL / TEXTURE SUPPORT
========================================================= */

function getMeshMaterials(object) {
  const result = [];

  object?.traverse?.((child) => {
    if (!child.isMesh || !child.material) return;

    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];

    materials.forEach((material, materialIndex) => {
      if (!material) return;

      /*
        IMPORTANT: do not deduplicate shared Material objects here.
        Many FBX files reuse one material instance on several meshes. If we
        deduplicate it, one or more body-part meshes disappear from the
        texture mapping list. Each mesh/material slot must be independently
        addressable so an uploaded skin can be applied correctly.
      */
      result.push({
        mesh: child,
        material,
        materialIndex,
        hasUV: Boolean(child.geometry?.attributes?.uv),
        hasUV1: Boolean(child.geometry?.attributes?.uv1),
        hasVertexColors: Boolean(child.geometry?.attributes?.color),
      });
    });
  });

  return result;
}

function ensureUniqueTargetMaterial(target) {
  if (!target?.mesh || !target?.material) return target?.material || null;

  const mesh = target.mesh;
  const materials = Array.isArray(mesh.material)
    ? mesh.material
    : [mesh.material];

  const current = materials[target.materialIndex];
  if (!current) return target.material;

  /*
    FBXLoader may share a Material object between multiple meshes. Clone it
    before overriding the map so changing one body part cannot change another
    body part at the same time.
  */
  if (current.userData?.__textureStudioUnique) {
    target.material = current;
    return current;
  }

  const cloned = current.clone();
  cloned.userData = {
    ...(cloned.userData || {}),
    __textureStudioUnique: true,
  };
  cloned.name = `${current.name || "Material"}__TextureStudio`;

  if (Array.isArray(mesh.material)) {
    const next = materials.slice();
    next[target.materialIndex] = cloned;
    mesh.material = next;
  } else {
    mesh.material = cloned;
  }

  target.material = cloned;
  return cloned;
}

function getFileBaseName(value = "") {
  return String(value || "")
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    .replace(/\.[^.]+$/i, "");
}

function normalizeAssetName(name = "") {
  return getFileBaseName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(
      /(basecolor|basecolour|albedo|diffuse|diff|texture|textures|tex|map|color|colour|material|materials|mat)$/g,
      ""
    );
}

function getAssetNameTokens(name = "") {
  const raw = getFileBaseName(name).toLowerCase();

  const ignored = new Set([
    "basecolor", "basecolour", "albedo", "diffuse", "diff",
    "texture", "textures", "tex", "map", "color", "colour",
    "material", "materials", "mat", "png", "jpg", "jpeg", "webp",
    "1001", "1002", "1003", "1004", "1005", "1006", "1007", "1008",
    "final", "new", "copy", "export", "fbx", "obj",
  ]);

  return raw
    .split(/[^a-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token && !ignored.has(token) && token.length > 1);
}

function getTextureReferenceNames(material) {
  const names = [];
  const add = (value) => {
    if (value == null) return;
    const stringValue = String(value).trim();
    if (stringValue) names.push(stringValue);
  };

  const map = material?.map;
  add(map?.name);
  add(map?.sourceFile);
  add(map?.userData?.fileName);
  add(map?.userData?.filename);
  add(map?.userData?.name);

  const image = map?.image;
  add(image?.name);
  add(image?.src);
  add(image?.currentSrc);

  const userData = material?.userData || {};
  add(userData.name);
  add(userData.fileName);
  add(userData.filename);
  add(userData.textureName);
  add(userData.diffuseTexture);
  add(userData.diffuseMap);
  add(userData.baseColorTexture);

  return [...new Set(names)];
}

function classifyTextureFile(file) {
  const name = String(file?.name || "").toLowerCase();
  const tokens = getAssetNameTokens(name);
  const has = (...values) => values.some((value) =>
    tokens.includes(value) || name.includes(value)
  );

  if (has("normal", "normalmap", "norm", "nrm")) return "normal";
  if (has("roughness", "rough", "roughmap")) return "roughness";
  if (has("metallic", "metalness", "metal", "metalmap")) return "metalness";
  if (has("ambientocclusion", "occlusion", "ao", "aomap")) return "ao";
  if (has("height", "displacement", "bump")) return "height";
  if (has("opacity", "alpha", "alphamap", "transparent")) return "alpha";
  if (has("emissive", "emission")) return "emissive";
  if (has("specular", "spec")) return "specular";

  return "color";
}

function scoreTextureTarget(file, target) {
  const fileName = normalizeAssetName(file?.name || "");
  if (!fileName || !target) return 0;

  const targetNames = [
    target?.mesh?.name,
    target?.material?.name,
    ...getTextureReferenceNames(target?.material),
  ].filter(Boolean);

  let score = 0;

  targetNames.forEach((name) => {
    const targetName = normalizeAssetName(name);
    if (!targetName) return;

    if (fileName === targetName) score = Math.max(score, 1200);
    else if (targetName.includes(fileName) || fileName.includes(targetName)) {
      score = Math.max(score, 550);
    }
  });

  const fileTokens = getAssetNameTokens(file?.name || "");
  const targetTokens = [
    ...getAssetNameTokens(target?.mesh?.name || ""),
    ...getAssetNameTokens(target?.material?.name || ""),
    ...targetNames.flatMap((name) => getAssetNameTokens(name)),
  ];
  const uniqueTargetTokens = [...new Set(targetTokens)];

  fileTokens.forEach((token) => {
    if (uniqueTargetTokens.includes(token)) score += 120;
    else if (uniqueTargetTokens.some((targetToken) =>
      targetToken.includes(token) || token.includes(targetToken)
    )) {
      score += 40;
    }
  });

  return score;
}

function copyTextureTransform(source, target) {
  if (!source || !target) return;

  if (source.offset && target.offset) target.offset.copy(source.offset);
  if (source.repeat && target.repeat) target.repeat.copy(source.repeat);
  if (source.center && target.center) target.center.copy(source.center);
  if ("rotation" in source && "rotation" in target) target.rotation = source.rotation;
  if ("channel" in source && "channel" in target) target.channel = source.channel;
  if ("matrixAutoUpdate" in source && "matrixAutoUpdate" in target) {
    target.matrixAutoUpdate = source.matrixAutoUpdate;
  }

  target.updateMatrix?.();
}

function prepareUploadedTexture(texture, file, originalMap = null, type = "color") {
  if (!texture) return texture;

  texture.colorSpace = type === "color" || type === "emissive"
    ? THREE.SRGBColorSpace
    : THREE.NoColorSpace;

  texture.wrapS = originalMap?.wrapS ?? THREE.ClampToEdgeWrapping;
  texture.wrapT = originalMap?.wrapT ?? THREE.ClampToEdgeWrapping;
  texture.minFilter = originalMap?.minFilter ?? THREE.LinearMipmapLinearFilter;
  texture.magFilter = originalMap?.magFilter ?? THREE.LinearFilter;
  texture.anisotropy = Math.max(1, originalMap?.anisotropy || 4);

  /*
    FBX/Blender-style image textures normally use Three.js' regular
    TextureLoader orientation. If the FBX already supplied a map, preserve
    exactly that map's flipY value instead of guessing.
  */
  texture.flipY = typeof originalMap?.flipY === "boolean"
    ? originalMap.flipY
    : true;

  copyTextureTransform(originalMap, texture);

  texture.needsUpdate = true;
  return texture;
}

function makeFBXMaterialPreviewFriendly(object) {
  object?.traverse?.((child) => {
    if (!child.isMesh) return;

    child.castShadow = true;
    child.receiveShadow = true;
    child.frustumCulled = true;

    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];

    materials.forEach((material) => {
      if (!material) return;

      material.wireframe = false;
      material.flatShading = false;
      material.transparent = false;
      material.opacity = 1;
      material.depthWrite = true;
      material.needsUpdate = true;

      if (material.color) material.color.setRGB(1, 1, 1);

      if (material.map) {
        material.map.colorSpace = THREE.SRGBColorSpace;
        material.map.needsUpdate = true;
      }

      if (material.normalMap) material.normalMap.needsUpdate = true;
      if (material.roughnessMap) material.roughnessMap.needsUpdate = true;
      if (material.metalnessMap) material.metalnessMap.needsUpdate = true;
      if (material.aoMap) material.aoMap.needsUpdate = true;

      if ("roughness" in material) {
        material.roughness = Math.min(1, Math.max(0.35, Number(material.roughness) || 0.55));
      }

      if ("metalness" in material) {
        material.metalness = Math.min(0.35, Math.max(0, Number(material.metalness) || 0));
      }
    });
  });

  object?.updateMatrixWorld?.(true);
  return object;
}

function loadImageTexture(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("No texture selected."));
      return;
    }

    const url = URL.createObjectURL(file);
    const loader = new THREE.TextureLoader();

    loader.load(
      url,
      (texture) => {
        URL.revokeObjectURL(url);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.anisotropy = 4;
        texture.flipY = true;
        texture.needsUpdate = true;
        resolve(texture);
      },
      undefined,
      (error) => {
        URL.revokeObjectURL(url);
        reject(error || new Error("Texture image could not be loaded."));
      }
    );
  });
}

function applyTextureToMaterial(material, texture, type = "color", options = {}) {
  if (!material || !texture) return;

  const originalMap = options.originalMap || material.map || null;
  prepareUploadedTexture(texture, options.file, originalMap, type);

  if (type === "normal") {
    material.normalMap = texture;
    material.needsUpdate = true;
    return;
  }

  if (type === "roughness") {
    material.roughnessMap = texture;
    if ("roughness" in material) material.roughness = 1;
    material.needsUpdate = true;
    return;
  }

  if (type === "metalness") {
    material.metalnessMap = texture;
    if ("metalness" in material) material.metalness = 1;
    material.needsUpdate = true;
    return;
  }

  if (type === "ao") {
    material.aoMap = texture;
    material.aoMapIntensity = 1;
    material.needsUpdate = true;
    return;
  }

  if (type === "alpha") {
    material.alphaMap = texture;
    material.transparent = true;
    material.depthWrite = false;
    material.needsUpdate = true;
    return;
  }

  if (type === "emissive") {
    material.emissiveMap = texture;
    if (material.emissive) material.emissive.setRGB(1, 1, 1);
    material.needsUpdate = true;
    return;
  }

  if (type === "specular" && "specularMap" in material) {
    material.specularMap = texture;
    material.needsUpdate = true;
    return;
  }

  /* Base Color / Diffuse. */
  material.map = texture;
  material.wireframe = false;
  material.flatShading = false;
  material.opacity = originalMap?.userData?.opacity ?? material.opacity ?? 1;
  material.depthWrite = originalMap ? material.depthWrite : true;

  if (material.color) material.color.setRGB(1, 1, 1);

  /*
    Some FBX files carry vertex-color data even though the visible character
    is supposed to be driven by its diffuse texture. Keeping those colors can
    multiply/tint the uploaded image and make it look "wrong". Disable them
    only for the material receiving a user texture.
  */
  /*
    Some FBX files contain vertex-color attributes that multiply the uploaded
    image. For a user-supplied skin/diffuse image, the image itself should be
    the base color, so disable vertex-color multiplication on that material.
  */
  if ("vertexColors" in material) {
    material.vertexColors = false;
  }

  if ("roughness" in material && !material.roughnessMap) {
    material.roughness = Math.min(1, Math.max(0.35, Number(material.roughness) || 0.55));
  }
  if ("metalness" in material && !material.metalnessMap) {
    material.metalness = Math.min(0.35, Math.max(0, Number(material.metalness) || 0));
  }

  material.needsUpdate = true;
}

function applyTextureSetToObject(object, textureFiles) {
  const targets = getMeshMaterials(object);
  if (!targets.length || !textureFiles.length) return [];

  const slots = textureFiles.map((file, index) => ({
    file,
    index,
    type: classifyTextureFile(file),
    texture: null,
    matchedTargets: [],
  }));

  return Promise.all(
    slots.map(async (slot) => {
      slot.texture = await loadImageTexture(slot.file);
      return slot;
    })
  ).then((loadedSlots) => {
    const assignments = [];
    const targetKey = (target) =>
      `${target.mesh?.uuid || "mesh"}:${target.material?.uuid || "material"}`;

    const addAssignment = (slot, target) => {
      if (!target || !slot?.texture) return;

      const originalMaterial = target.material;
      const originalMap = originalMaterial?.map || null;
      const material = ensureUniqueTargetMaterial(target);

      applyTextureToMaterial(
        material,
        slot.texture,
        slot.type,
        {
          file: slot.file,
          mesh: target.mesh,
          originalMap,
        }
      );

      assignments.push({
        file: slot.file.name,
        type: slot.type,
        targetIndex: targets.indexOf(target),
        material: target.material.name || `Material ${target.materialIndex + 1}`,
        mesh: target.mesh.name || "Mesh",
        hasUV: target.hasUV,
      });
    };

    const colorSlots = loadedSlots.filter((slot) => slot.type === "color");
    const mapSlots = loadedSlots.filter((slot) => slot.type !== "color");

    /* Non-color maps: match to the most likely material, but never use them
       as the visible diffuse texture. */
    mapSlots.forEach((slot) => {
      const scored = targets
        .map((target) => ({
          target,
          score: scoreTextureTarget(slot.file, target),
        }))
        .sort((a, b) => b.score - a.score);

      const best = scored[0];
      if (best && best.score >= 100) {
        addAssignment(slot, best.target);
      } else if (targets.length === 1) {
        addAssignment(slot, targets[0]);
      }
    });

    /*
      ONE base-color image = texture atlas / single-skin mode.
      Apply it to every material, which is the behaviour that already worked
      for many AccuRIG characters.
    */
    if (colorSlots.length === 1) {
      const slot = colorSlots[0];
      targets.forEach((target) => addAssignment(slot, target));
    } else if (colorSlots.length > 1) {
      const assignedTargets = new Set();
      const assignedSlots = new Set();

      /*
        Pass A: use the FBX material/mesh name AND any original diffuse-map
        filename/path that FBXLoader exposed. This is much more reliable than
        looking only at the uploaded filename.
      */
      colorSlots.forEach((slot) => {
        const scored = targets
          .map((target) => ({
            target,
            score: scoreTextureTarget(slot.file, target),
          }))
          .sort((a, b) => b.score - a.score);

        const best = scored[0];
        const second = scored[1];

        if (
          best &&
          best.score >= 100 &&
          (!second || best.score > second.score)
        ) {
          const key = targetKey(best.target);
          if (!assignedTargets.has(key)) {
            addAssignment(slot, best.target);
            assignedTargets.add(key);
            assignedSlots.add(slot.index);
          }
        }
      });

      /*
        Pass B: if names are completely unrelated, use the actual FBX material
        order. This is the only deterministic fallback when filenames contain
        no information about which body part they belong to.
      */
      const remainingSlots = colorSlots.filter(
        (slot) => !assignedSlots.has(slot.index)
      );
      const remainingTargets = targets.filter(
        (target) => !assignedTargets.has(targetKey(target))
      );

      remainingSlots.forEach((slot, index) => {
        const target = remainingTargets[index];
        if (!target) return;
        addAssignment(slot, target);
        assignedTargets.add(targetKey(target));
      });

      /*
        If there are more materials than uploaded diffuse images, keep the
        remaining material slots visible by using the first diffuse image.
        This is especially useful for FBX files that split one UV atlas across
        several material slots.
      */
      if (colorSlots.length < targets.length) {
        const fallback = colorSlots[0];
        targets.forEach((target) => {
          const key = targetKey(target);
          if (!assignedTargets.has(key)) {
            addAssignment(fallback, target);
            assignedTargets.add(key);
          }
        });
      }
    }

    object?.traverse?.((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;

      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => {
        if (material) material.needsUpdate = true;
      });
    });

    object?.updateMatrixWorld?.(true);

    return loadedSlots.map((slot) => ({
      id: uid("texture"),
      name: slot.file.name,
      type: slot.type,
      url: URL.createObjectURL(slot.file),
      texture: slot.texture,
      assignments: assignments.filter((item) => item.file === slot.file.name),
    }));
  });
}

function MaterialPreviewLighting({ enabled }) {
  if (!enabled) return null;

  return (
    <>
      <hemisphereLight
        skyColor="#ffffff"
        groundColor="#4b5563"
        intensity={1.35}
      />
      <directionalLight
        position={[4, 8, 5]}
        intensity={3.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.00015}
        shadow-normalBias={0.025}
      />
      <directionalLight
        position={[-5, 4, 2]}
        intensity={1.45}
      />
      <directionalLight
        position={[0, 5, -6]}
        intensity={1.15}
      />
    </>
  );
}

/* =========================================================
   MANUAL RIG SYSTEM
========================================================= */

function getManualBones(
  character
) {
  return getRigInfo(
    character
  ).bones;
}

function getBoneCategory(
  bone
) {
  const n =
    normalizeBoneName(
      bone.name
    );

  if (
    n.includes("head")
  ) {
    return "Head";
  }

  if (
    n.includes("neck")
  ) {
    return "Neck";
  }

  if (
    n.includes("spine") ||
    n.includes("chest")
  ) {
    return "Spine";
  }

  if (
    n.includes("shoulder") ||
    n.includes("clav")
  ) {
    return "Shoulders";
  }

  if (
    n.includes("upperarm") ||
    n.includes("arm")
  ) {
    return "Arms";
  }

  if (
    n.includes("forearm") ||
    n.includes("lowerarm")
  ) {
    return "Forearms";
  }

  if (
    n.includes("hand")
  ) {
    return "Hands";
  }

  if (
    n.includes("thigh") ||
    n.includes("upperleg")
  ) {
    return "Upper Legs";
  }

  if (
    n.includes("calf") ||
    n.includes("lowerleg") ||
    n.includes("shin")
  ) {
    return "Lower Legs";
  }

  if (
    n.includes("foot") ||
    n.includes("toe")
  ) {
    return "Feet";
  }

  if (
    isRootLikeBone(
      bone.name
    )
  ) {
    return "Root / Hips";
  }

  return "Other";
}

/*
  Capture every bone.

  This is intentionally full-pose capture:
  if the user changes LEFT LEG + RIGHT HAND
  at 1.0 seconds, both are stored in the same
  keyframe.

  Previous frames remain independent.
*/

function captureManualKeyframe(
  character,
  time
) {
  const bones =
    getManualBones(
      character
    );

  const pose = {
    id: uid("kf"),
    time:
      Math.max(
        0,
        Number(time) || 0
      ),

    character: {
      position:
        character.position.toArray(),

      quaternion:
        character.quaternion.toArray(),

      scale:
        character.scale.toArray(),
    },

    bones: {},
  };

  bones.forEach(
    (bone) => {
      pose.bones[
        bone.name
      ] = {
        position:
          bone.position.toArray(),

        quaternion:
          bone.quaternion.toArray(),

        scale:
          bone.scale.toArray(),
      };
    }
  );

  return pose;
}

function restoreManualKeyframe(
  character,
  keyframe
) {
  if (
    !character ||
    !keyframe
  ) {
    return;
  }

  if (
    keyframe.character
  ) {
    character.position.fromArray(
      keyframe.character
        .position
    );

    character.quaternion.fromArray(
      keyframe.character
        .quaternion
    );

    character.scale.fromArray(
      keyframe.character
        .scale
    );
  }

  const bones =
    getManualBones(
      character
    );

  bones.forEach(
    (bone) => {
      const state =
        keyframe.bones?.[
          bone.name
        ];

      if (!state) {
        return;
      }

      bone.position.fromArray(
        state.position
      );

      bone.quaternion.fromArray(
        state.quaternion
      );

      bone.scale.fromArray(
        state.scale
      );
    }
  );

  character.updateMatrixWorld(
    true
  );
}

/* =========================================================
   MANUAL POSE SAMPLING / INTERPOLATION
========================================================= */

function lerpArray3(a, b, t) {
  return [THREE.MathUtils.lerp(a?.[0] ?? 0, b?.[0] ?? 0, t), THREE.MathUtils.lerp(a?.[1] ?? 0, b?.[1] ?? 0, t), THREE.MathUtils.lerp(a?.[2] ?? 0, b?.[2] ?? 0, t)];
}
function sampleManualPose(keyframes, time) {
  if (!keyframes?.length) return null;
  const sorted = [...keyframes].sort((a,b)=>a.time-b.time); const t=Math.max(0,Number(time)||0);
  if(t<=sorted[0].time)return sorted[0]; if(t>=sorted.at(-1).time)return sorted.at(-1);
  let l=sorted[0],r=sorted.at(-1); for(let i=0;i<sorted.length-1;i++){if(t>=sorted[i].time&&t<=sorted[i+1].time){l=sorted[i];r=sorted[i+1];break;}}
  const a=THREE.MathUtils.clamp((t-l.time)/Math.max(.000001,r.time-l.time),0,1); const pose={time:t,character:{position:lerpArray3(l.character.position,r.character.position,a),quaternion:[0,0,0,1],scale:lerpArray3(l.character.scale,r.character.scale,a)},bones:{}};
  const cq=new THREE.Quaternion().fromArray(l.character.quaternion); cq.slerp(new THREE.Quaternion().fromArray(r.character.quaternion),a); pose.character.quaternion=cq.toArray();
  new Set([...Object.keys(l.bones||{}),...Object.keys(r.bones||{})]).forEach(name=>{const x=l.bones?.[name]||r.bones?.[name],y=r.bones?.[name]||l.bones?.[name];if(!x||!y)return;const q=new THREE.Quaternion().fromArray(x.quaternion);q.slerp(new THREE.Quaternion().fromArray(y.quaternion),a);pose.bones[name]={position:lerpArray3(x.position,y.position,a),quaternion:q.toArray(),scale:lerpArray3(x.scale,y.scale,a)};});
  return pose;
}
function restoreManualPoseAtTime(character,keyframes,time){const pose=sampleManualPose(keyframes,time);if(pose)restoreManualKeyframe(character,pose);}
function captureCharacterPose(character){return character?captureManualKeyframe(character,0):null;}

/* =========================================================
   MANUAL CLIP
========================================================= */

function makeManualClip(
  character,
  keyframes,
  name
) {
  if (
    !keyframes ||
    keyframes.length <
      2
  ) {
    return null;
  }

  const sorted =
    [...keyframes].sort(
      (a, b) =>
        a.time - b.time
    );

  const times =
    sorted.map(
      (frame) =>
        frame.time
    );

  const tracks =
    [];

  /*
    Whole character position.
  */

  const positionValues =
    [];

  const quaternionValues =
    [];

  const scaleValues =
    [];

  sorted.forEach(
    (frame) => {
      positionValues.push(
        ...frame
          .character
          .position
      );

      quaternionValues.push(
        ...frame
          .character
          .quaternion
      );

      scaleValues.push(
        ...frame
          .character
          .scale
      );
    }
  );

  tracks.push(
    new THREE.VectorKeyframeTrack(
      ".position",
      times,
      positionValues
    )
  );

  tracks.push(
    new THREE.QuaternionKeyframeTrack(
      ".quaternion",
      times,
      quaternionValues
    )
  );

  tracks.push(
    new THREE.VectorKeyframeTrack(
      ".scale",
      times,
      scaleValues
    )
  );

  /*
    Bone tracks.
  */

  const bones =
    getManualBones(
      character
    );

  bones.forEach(
    (bone) => {
      const positionValues =
        [];

      const quaternionValues =
        [];

      const scaleValues =
        [];

      sorted.forEach(
        (frame) => {
          const state =
            frame.bones?.[
              bone.name
            ];

          if (!state) {
            const current =
              bone;

            positionValues.push(
              ...current.position.toArray()
            );

            quaternionValues.push(
              ...current.quaternion.toArray()
            );

            scaleValues.push(
              ...current.scale.toArray()
            );
          } else {
            positionValues.push(
              ...state.position
            );

            quaternionValues.push(
              ...state.quaternion
            );

            scaleValues.push(
              ...state.scale
            );
          }
        }
      );

      tracks.push(
        new THREE.VectorKeyframeTrack(
          `${bone.name}.position`,
          times,
          positionValues
        )
      );

      tracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${bone.name}.quaternion`,
          times,
          quaternionValues
        )
      );

      tracks.push(
        new THREE.VectorKeyframeTrack(
          `${bone.name}.scale`,
          times,
          scaleValues
        )
      );
    }
  );

  const duration =
    Math.max(
      0.001,
      sorted[
        sorted.length - 1
      ].time
    );

  return new THREE.AnimationClip(
    name ||
      "Manual Animation",
    duration,
    tracks
  );
}

/* =========================================================
   EXTEND CLIP
========================================================= */

function extendClipForDuration(
  clip,
  duration
) {
  if (!clip) {
    return null;
  }

  const source =
    Math.max(
      0.001,
      clip.duration
    );

  if (
    duration <=
    source + 0.0001
  ) {
    return clip.clone();
  }

  const repetitions =
    Math.ceil(
      duration / source
    );

  const resultTracks =
    [];

  for (
    const track of
      clip.tracks
  ) {
    const valueSize =
      track.getValueSize();

    const times = [];
    const values = [];

    for (
      let repeat = 0;
      repeat <
        repetitions;
      repeat++
    ) {
      const offset =
        repeat * source;

      for (
        let i = 0;
        i <
          track.times.length;
        i++
      ) {
        const t =
          track.times[i];

        const absolute =
          offset + t;

        if (
          absolute >
          duration +
            0.0001
        ) {
          continue;
        }

        if (
          repeat > 0 &&
          i === 0 &&
          t === 0
        ) {
          continue;
        }

        times.push(
          absolute
        );

        const base =
          i *
          valueSize;

        for (
          let k = 0;
          k <
            valueSize;
          k++
        ) {
          values.push(
            track.values[
              base + k
            ]
          );
        }
      }
    }

    const NewTrack =
      track.constructor;

    resultTracks.push(
      new NewTrack(
        track.name,
        times,
        values
      )
    );
  }

  return new THREE.AnimationClip(
    `${
      clip.name
    }_Extended`,
    duration,
    resultTracks
  );
}

/* =========================================================
   ENVIRONMENT
========================================================= */

function SceneEnvironment({
  environment,
}) {
  const { scene } =
    useThree();

  useEffect(
    () => {
      let cancelled =
        false;

      let texture = null;

      scene.background =
        new THREE.Color(
          "#15171c"
        );

      scene.environment =
        null;

      if (!environment) {
        return undefined;
      }

      if (
        environment.type ===
        "preset"
      ) {
        scene.background =
          new THREE.Color(
            environment.color
          );

        return undefined;
      }

      if (
        environment.type ===
        "image"
      ) {
        new THREE.TextureLoader().load(
          environment.url,
          (loaded) => {
            if (cancelled) {
              loaded.dispose();
              return;
            }

            texture =
              loaded;

            loaded.colorSpace =
              THREE.SRGBColorSpace;

            scene.background =
              loaded;

            scene.environment =
              loaded;
          }
        );
      }

      if (
        environment.type ===
        "hdr"
      ) {
        new RGBELoader().load(
          environment.url,
          (loaded) => {
            if (cancelled) {
              loaded.dispose();
              return;
            }

            texture =
              loaded;

            loaded.mapping =
              THREE.EquirectangularReflectionMapping;

            scene.background =
              loaded;

            scene.environment =
              loaded;
          }
        );
      }

      return () => {
        cancelled =
          true;

        scene.environment =
          null;

        texture?.dispose?.();
      };
    },
    [
      environment,
      scene,
    ]
  );

  return null;
}

function SkyEnvironment({
  type,
}) {
  if (
    ![
      "sky",
      "sunset",
      "cloudy",
    ].includes(type)
  ) {
    return null;
  }

  const sun =
    type ===
    "sunset"
      ? [10, 2, -10]
      : type ===
        "cloudy"
      ? [0, 10, 0]
      : [100, 20, 100];

  return (
    <Sky
      distance={450000}
      sunPosition={sun}
      inclination={
        type ===
        "sunset"
          ? 0.55
          : 0.49
      }
      azimuth={0.25}
      turbidity={
        type ===
        "cloudy"
          ? 12
          : 8
      }
      rayleigh={
        type ===
        "sunset"
          ? 5
          : 2
      }
    />
  );
}

/* =========================================================
   ANIMATION RUNTIME
========================================================= */

function CharacterAnimationRuntime({
  character,
  assignment,
  animation,
  onProgress,
  onFinished,
  transformSignal = 0,
}) {
  const mixerRef =
    useRef(null);

  const actionRef =
    useRef(null);

  const clipRef =
    useRef(null);

  const rootMotionRef =
    useRef(null);

  const basePositionRef =
    useRef(
      new THREE.Vector3()
    );

  const elapsedRef =
    useRef(0);

  const finishedRef =
    useRef(false);

  const finishedCallbackRef =
    useRef(onFinished);

  useEffect(() => {
    finishedCallbackRef.current =
      onFinished;
  }, [
    onFinished,
  ]);

  const captureUserPositionAfterTransform =
    useCallback(() => {
      if (!character) {
        return;
      }

      /*
        IMPORTANT:
        character.position can already contain animation/root-motion
        displacement. If the user moves the character while an animation
        is playing, we must store ONLY the new editor position, not:

          editor position + current animation displacement

        Otherwise the next animation frame adds the root motion twice and
        the character appears to jump back toward its old starting point.
      */
      const currentPosition =
        character.position.clone();

      const rootMotion =
        rootMotionRef.current;

      if (
        rootMotion &&
        assignment?.rootMotion !== false
      ) {
        const displacement =
          sampleRootMotion(
            rootMotion,
            elapsedRef.current
          );

        displacement.applyQuaternion(
          character.quaternion
        );

        /*
          The user has just changed the transform. Remove the displacement
          that belongs to the current animation time, leaving the actual
          editor/world location chosen by the user as the new base.
        */
        basePositionRef.current.set(
          currentPosition.x - displacement.x,
          currentPosition.y,
          currentPosition.z - displacement.z
        );
      } else {
        basePositionRef.current.copy(
          currentPosition
        );
      }

      character.updateMatrixWorld(true);
    }, [
      character,
      assignment?.rootMotion,
    ]);

  useEffect(() => {
    if (!character) return;

    /*
      transformSignal changes when TransformControls/vector editors change
      the character transform. Capture the user's NEW location while keeping
      animation root motion relative to that location.
    */
    captureUserPositionAfterTransform();
  }, [
    character,
    transformSignal,
    captureUserPositionAfterTransform,
  ]);

  const getClip =
    useCallback(() => {
      if (
        animation?.manual
      ) {
        return (
          animation.clips?.[0]
            ?.clip ||
          null
        );
      }

      const source =
        animation?.clips?.[
          Number.isInteger(
            assignment?.clipIndex
          )
            ? assignment.clipIndex
            : 0
        ]?.clip;

      if (!source) {
        return null;
      }

      return createRetargetedClip(
        character,
        animation.loaded.object,
        source
      );
    }, [
      animation,
      assignment?.clipIndex,
      character,
    ]);

  useEffect(
    () => {
      if (
        !character ||
        !assignment?.animationId ||
        !animation
      ) {
        return undefined;
      }

      try {
        mixerRef.current?.stopAllAction();

        mixerRef.current?.uncacheRoot(
          character
        );

        mixerRef.current =
          null;

        actionRef.current =
          null;

        clipRef.current =
          null;

        rootMotionRef.current =
          null;

        /*
          Animation change starts from
          current character world location.
        */

        basePositionRef.current.copy(
          character.position
        );

        elapsedRef.current =
          0;

        finishedRef.current =
          false;

        const clip =
          getClip();

        if (!clip) {
          return undefined;
        }

        const mixer =
          new THREE.AnimationMixer(
            character
          );

        const action =
          mixer.clipAction(
            clip
          );

        const continuous =
          assignment.continuous ??
          assignment.loop ??
          true;

        const cycles =
          Math.max(
            1,
            Math.floor(
              Number(
                assignment.cycles
              ) || 1
            )
          );

        action.setLoop(
          THREE.LoopRepeat,
          continuous
            ? Infinity
            : cycles
        );

        action.clampWhenFinished =
          true;

        action.timeScale =
          clamp(
            assignment.speed ||
              1,
            0.05,
            4
          );

        action.reset();
        action.play();

        action.paused =
          assignment.playing !==
          true;

        rootMotionRef.current =
          clip.userData
            ?.rootMotion ||
          null;

        mixer.update(0);

        mixerRef.current =
          mixer;

        actionRef.current =
          action;

        clipRef.current =
          clip;

        const initialSeek =
          Number(
            assignment.seekTime
          ) || 0;

        if (
          initialSeek >
          0
        ) {
          action.time =
            initialSeek %
            Math.max(
              0.001,
              clip.duration
            );

          elapsedRef.current =
            initialSeek;

          if (
            rootMotionRef.current &&
            assignment.rootMotion !==
              false
          ) {
            const displacement =
              sampleRootMotion(
                rootMotionRef.current,
                initialSeek
              );

            displacement.applyQuaternion(
              character.quaternion
            );

            character.position.copy(
              basePositionRef.current
            );

            character.position.add(
              new THREE.Vector3(
                displacement.x,
                0,
                displacement.z
              )
            );

            character.updateMatrixWorld(
              true
            );
          }
        }
      } catch (error) {
        console.error(
          "Animation runtime error:",
          error
        );
      }

      return () => {
        mixerRef.current?.stopAllAction();

        mixerRef.current?.uncacheRoot(
          character
        );

        mixerRef.current =
          null;

        actionRef.current =
          null;

        clipRef.current =
          null;

        rootMotionRef.current =
          null;
      };
    },
    [
      character,
      animation,
      assignment?.animationId,
      assignment?.clipIndex,
      assignment?.applyToken,
      getClip,
    ]
  );

  /* -------------------------------------------------------
     LIVE CONTROLS
  ------------------------------------------------------- */

  useEffect(
    () => {
      const action =
        actionRef.current;

      const clip =
        clipRef.current;

      if (
        !action ||
        !clip
      ) {
        return;
      }

      const continuous =
        assignment?.continuous ??
        assignment?.loop ??
        true;

      const cycles =
        Math.max(
          1,
          Math.floor(
            Number(
              assignment?.cycles
            ) || 1
          )
        );

      action.timeScale =
        clamp(
          assignment?.speed ||
            1,
          0.05,
          4
        );

      action.setLoop(
        THREE.LoopRepeat,
        continuous
          ? Infinity
          : cycles
      );

      action.paused =
        assignment?.playing !==
        true;
    },
    [
      assignment?.playing,
      assignment?.speed,
      assignment?.continuous,
      assignment?.loop,
      assignment?.cycles,
    ]
  );

  /* -------------------------------------------------------
     SEEK
  ------------------------------------------------------- */

  useEffect(
    () => {
      const action =
        actionRef.current;

      const mixer =
        mixerRef.current;

      const clip =
        clipRef.current;

      if (
        !action ||
        !mixer ||
        !clip
      ) {
        return;
      }

      const value =
        Number(
          assignment?.seekTime
        );

      if (
        !Number.isFinite(
          value
        )
      ) {
        return;
      }

      const duration =
        Math.max(
          0.001,
          clip.duration
        );

      action.time =
        value % duration;

      elapsedRef.current =
        Math.max(
          0,
          value
        );

      finishedRef.current =
        false;

      mixer.update(0);

      if (
        rootMotionRef.current &&
        assignment?.rootMotion !==
          false
      ) {
        const displacement =
          sampleRootMotion(
            rootMotionRef.current,
            value
          );

        displacement.applyQuaternion(
          character.quaternion
        );

        character.position.copy(
          basePositionRef.current
        );

        character.position.add(
          new THREE.Vector3(
            displacement.x,
            0,
            displacement.z
          )
        );

        character.updateMatrixWorld(
          true
        );
      }
    },
    [
      assignment?.seekTime,
      assignment?.rootMotion,
      character,
    ]
  );

  /* -------------------------------------------------------
     FRAME
  ------------------------------------------------------- */

  useFrame(
    (_, delta) => {
      const mixer =
        mixerRef.current;

      const action =
        actionRef.current;

      const clip =
        clipRef.current;

      if (
        !mixer ||
        !action ||
        !clip
      ) {
        return;
      }

      const dt =
        Math.min(
          delta,
          0.05
        );

      const speed =
        clamp(
          assignment?.speed ||
            1,
          0.05,
          4
        );

      const continuous =
        assignment?.continuous ??
        assignment?.loop ??
        true;

      const cycles =
        Math.max(
          1,
          Math.floor(
            Number(
              assignment?.cycles
            ) || 1
          )
        );

      const duration =
        Math.max(
          0.001,
          clip.duration
        );

      const end =
        duration * cycles;

      if (
        assignment?.playing
      ) {
        mixer.update(
          dt
        );

        elapsedRef.current +=
          dt * speed;

        if (
          rootMotionRef.current &&
          assignment?.rootMotion !==
            false
        ) {
          const rootTime =
            continuous
              ? elapsedRef.current
              : Math.min(
                  elapsedRef.current,
                  end
                );

          const displacement =
            sampleRootMotion(
              rootMotionRef.current,
              rootTime
            );

          displacement.applyQuaternion(
            character.quaternion
          );

          character.position.copy(
            basePositionRef.current
          );

          character.position.add(
            new THREE.Vector3(
              displacement.x,
              0,
              displacement.z
            )
          );

          character.updateMatrixWorld(
            true
          );
        }
      }

      if (
        !continuous &&
        elapsedRef.current >=
          end
      ) {
        elapsedRef.current =
          end;

        action.paused =
          true;

        action.time =
          duration;

        mixer.update(0);

        if (
          rootMotionRef.current &&
          assignment?.rootMotion !==
            false
        ) {
          const displacement =
            sampleRootMotion(
              rootMotionRef.current,
              end
            );

          displacement.applyQuaternion(
            character.quaternion
          );

          character.position.copy(
            basePositionRef.current
          );

          character.position.add(
            new THREE.Vector3(
              displacement.x,
              0,
              displacement.z
            )
          );

          character.updateMatrixWorld(
            true
          );
        }

        if (
          !finishedRef.current
        ) {
          finishedRef.current =
            true;

          finishedCallbackRef.current?.();
        }
      }

      const timelineDuration =
        continuous
          ? Math.max(
              duration,
              Number(
                assignment?.timelineDuration
              ) || 30
            )
          : end;

      const current =
        Math.min(
          elapsedRef.current,
          timelineDuration
        );

      onProgress?.({
        current,
        duration:
          timelineDuration,
        progress:
          timelineDuration
            ? current /
              timelineDuration
            : 0,
      });
    }
  );

  return null;
}

/* =========================================================
   CAMERA
========================================================= */

function CameraController({
  target,
  resetKey,
}) {
  const { camera } =
    useThree();

  const controls =
    useThree(
      (state) =>
        state.controls
    );

  const initialized =
    useRef(false);

  const lastReset =
    useRef(resetKey);

  useEffect(
    () => {
      if (!target) {
        return;
      }

      if (
        initialized.current &&
        lastReset.current ===
          resetKey
      ) {
        return;
      }

      initialized.current =
        true;

      lastReset.current =
        resetKey;

      const box =
        new THREE.Box3().setFromObject(
          target
        );

      const size =
        box.getSize(
          new THREE.Vector3()
        );

      const center =
        box.getCenter(
          new THREE.Vector3()
        );

      const distance =
        Math.max(
          Math.max(
            size.x,
            size.y,
            size.z
          ) * 2.8,
          5
        );

      camera.position.set(
        center.x +
          distance,
        center.y +
          distance * 0.55,
        center.z +
          distance
      );

      camera.lookAt(
        center
      );

      controls?.target.copy(
        center
      );

      controls?.update();
    },
    [
      target,
      resetKey,
      camera,
      controls,
    ]
  );

  return null;
}

function CameraFollowController({
  target,
  enabled,
  followSide = "back",
}) {
  const { camera } = useThree();
  const controls = useThree((state) => state.controls);

  const initializedRef = useRef(false);
  const lastTargetPositionRef = useRef(new THREE.Vector3());
  const followOffsetRef = useRef(new THREE.Vector3(0, 3.5, 7));
  const followModeRef = useRef(true);
  const userCameraActionRef = useRef(false);
  const presetSignatureRef = useRef("");

  const calculatePresetOffset = useCallback((targetObject, side, distance, height) => {
    const targetQuaternion = new THREE.Quaternion();
    targetObject.getWorldQuaternion(targetQuaternion);

    const forward = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(targetQuaternion)
      .setY(0);

    if (forward.lengthSq() < 0.000001) {
      forward.set(0, 0, -1);
    } else {
      forward.normalize();
    }

    let offset = new THREE.Vector3();

    if (side === "front") {
      offset.copy(forward).multiplyScalar(distance);
    } else if (side === "left") {
      offset.set(-forward.z, 0, forward.x).multiplyScalar(distance);
    } else if (side === "right") {
      offset.set(forward.z, 0, -forward.x).multiplyScalar(distance);
    } else {
      offset.copy(forward).multiplyScalar(-distance);
    }

    offset.y = height;
    return offset;
  }, []);

  useEffect(() => {
    if (!enabled || !target) {
      initializedRef.current = false;
      userCameraActionRef.current = false;
      if (controls) {
        controls.enabled = true;
      }
      return undefined;
    }

    target.updateMatrixWorld(true);

    const targetPosition = new THREE.Vector3();
    target.getWorldPosition(targetPosition);

    const currentOffset = camera.position.clone().sub(targetPosition);
    const horizontalDistance = Math.hypot(currentOffset.x, currentOffset.z);
    const distance = clamp(horizontalDistance || 7, 2, 80);
    const height = currentOffset.y;

    followOffsetRef.current.copy(
      calculatePresetOffset(target, followSide, distance, height)
    );

    lastTargetPositionRef.current.copy(targetPosition);
    initializedRef.current = true;
    followModeRef.current = true;
    presetSignatureRef.current = `${followSide}|${distance.toFixed(3)}|${height.toFixed(3)}`;

    /*
      IMPORTANT:
      OrbitControls stays enabled while recording so the user can
      rotate, zoom and pan the camera live. CameraFollowController only
      moves the camera together with the selected target; it does not
      lock the camera direction after the user changes it.
    */
    if (controls) {
      controls.enabled = true;
    }

    return undefined;
  }, [
    enabled,
    target,
    camera,
    controls,
    followSide,
    calculatePresetOffset,
  ]);

  useEffect(() => {
    if (!enabled || !target || !initializedRef.current) {
      return undefined;
    }

    const onStart = () => {
      userCameraActionRef.current = true;
      followModeRef.current = false;
    };

    const onEnd = () => {
      userCameraActionRef.current = false;

      /*
        Save the camera's new manual position relative to the target.
        From the next frame onward this custom camera direction is
        carried along with the target's movement.
      */
      target.updateMatrixWorld(true);
      const targetPosition = new THREE.Vector3();
      target.getWorldPosition(targetPosition);
      followOffsetRef.current.copy(
        camera.position.clone().sub(targetPosition)
      );
      followModeRef.current = false;
    };

    controls?.addEventListener("start", onStart);
    controls?.addEventListener("end", onEnd);

    return () => {
      controls?.removeEventListener("start", onStart);
      controls?.removeEventListener("end", onEnd);
    };
  }, [enabled, target, controls, camera]);

  useEffect(() => {
    if (!enabled || !target || !initializedRef.current || userCameraActionRef.current) {
      return;
    }

    /*
      Changing Front / Back / Left / Right during recording immediately
      changes the camera's relative offset. The next animation frame then
      follows the target from the newly selected direction.
    */
    const targetPosition = new THREE.Vector3();
    target.updateMatrixWorld(true);
    target.getWorldPosition(targetPosition);

    const currentOffset = camera.position.clone().sub(targetPosition);
    const distance = clamp(
      Math.hypot(currentOffset.x, currentOffset.z) || 7,
      2,
      80
    );

    followOffsetRef.current.copy(
      calculatePresetOffset(
        target,
        followSide,
        distance,
        currentOffset.y
      )
    );

    presetSignatureRef.current = `${followSide}|${distance.toFixed(3)}|${currentOffset.y.toFixed(3)}`;
    followModeRef.current = true;
  }, [
    enabled,
    target,
    camera,
    followSide,
    calculatePresetOffset,
  ]);

  useFrame((_, delta) => {
    if (!enabled || !target || !initializedRef.current) {
      return;
    }

    target.updateMatrixWorld(true);

    const targetPosition = new THREE.Vector3();
    target.getWorldPosition(targetPosition);

    const movement = targetPosition
      .clone()
      .sub(lastTargetPositionRef.current);

    /*
      During manual camera interaction, OrbitControls owns the camera.
      We do not fight the user's mouse movement.
    */
    if (userCameraActionRef.current) {
      lastTargetPositionRef.current.copy(targetPosition);
      return;
    }

    /*
      When the target moves, move the camera by exactly the same world
      displacement. This is the key difference from the old controller:
      the camera direction is NOT forcibly reset every frame.
    */
    if (movement.lengthSq() > 0.0000000001) {
      camera.position.add(movement);
      if (controls) {
        controls.target.add(movement);
      }
    }

    /*
      Follow the selected preset direction only when follow mode is active.
      Manual camera rotation switches followModeRef to false, so the user's
      direction remains exactly as chosen while the target keeps moving.
    */
    if (followModeRef.current) {
      const desiredCameraPosition = targetPosition
        .clone()
        .add(followOffsetRef.current);

      const smooth = 1 - Math.pow(0.0005, delta);
      camera.position.lerp(desiredCameraPosition, smooth);

      const desiredLookAt = targetPosition.clone();
      desiredLookAt.y += Math.max(0.5, Math.abs(followOffsetRef.current.y) * 0.35);

      const lookDirection = desiredLookAt
        .clone()
        .sub(camera.position);

      if (lookDirection.lengthSq() > 0.000001) {
        const desiredQuaternion = new THREE.Quaternion();
        const lookMatrix = new THREE.Matrix4();
        lookMatrix.lookAt(
          camera.position,
          desiredLookAt,
          camera.up
        );
        desiredQuaternion.setFromRotationMatrix(lookMatrix);
        camera.quaternion.slerp(
          desiredQuaternion,
          smooth
        );
      }

      if (controls) {
        controls.target.lerp(desiredLookAt, smooth);
      }
    }

    lastTargetPositionRef.current.copy(targetPosition);
  });

  return null;
}

/* =========================================================
   GREEN-SCREEN VIDEO PLANE
========================================================= */
function GreenScreenVideo({ object, onSelect }) {
  const videoRef = useRef(null);
  const onSelectRef = useRef(onSelect);
  const materialRef = useRef(null);
  const lastVideoCommandRef = useRef(
    Number(object?.userData?.videoStopToken || 0)
  );

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!object?.userData?.videoSrc) return undefined;
    const video = document.createElement("video");
    video.src = object.userData.videoSrc;
    video.muted = true;
    video.loop = object.userData.videoLoop !== false;
    video.playsInline = true;
    video.preload = "auto";
    videoRef.current = video;

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: null },
        useChroma: { value: object.userData.greenScreen !== false ? 1 : 0 },
        keyColor: { value: new THREE.Color(object.userData.keyColor || "#00ff00") },
        similarity: { value: Number(object.userData.similarity ?? 0.38) },
        smoothness: { value: Number(object.userData.smoothness ?? 0.12) },
        spill: { value: Number(object.userData.spill ?? 0.18) },
      },
      vertexShader: `varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader: `
        uniform sampler2D map; uniform int useChroma; uniform vec3 keyColor;
        uniform float similarity; uniform float smoothness; uniform float spill; varying vec2 vUv;
        void main(){
          vec4 tex=texture2D(map,vUv);
          if(useChroma==0){gl_FragColor=tex;return;}
          float d=distance(tex.rgb,keyColor);
          float a=smoothstep(similarity, similarity+max(smoothness,0.001), d);
          float g=max(tex.g-max(tex.r,tex.b),0.0);
          float gray=dot(tex.rgb,vec3(0.299,0.587,0.114));
          vec3 rgb=mix(tex.rgb,vec3(gray),smoothstep(0.0,0.65,g)*spill*a);
          if(a<0.015) discard;
          gl_FragColor=vec4(rgb,tex.a*a);
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      toneMapped: false,
      blending: THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    materialRef.current = material;
    mesh.name = `${object.name || "Video"} Surface`;
    mesh.renderOrder = 20;
    object.add(mesh);

    const updateAspect = () => {
      const w=video.videoWidth||16, h=video.videoHeight||9, aspect=w/Math.max(h,1);
      mesh.geometry.dispose();
      mesh.geometry=new THREE.PlaneGeometry(2*aspect,2);
      object.userData.videoAspect=aspect;
      object.userData.videoWidth=w; object.userData.videoHeight=h;
      object.updateMatrixWorld(true);
    };
    const loaded=()=>{
      updateAspect();
      video.currentTime=0;
      video.play().catch(()=>{});
    };
    const canPlay=()=>{
      updateAspect();
      video.play().catch(()=>{});
    };
    video.addEventListener("loadedmetadata",loaded);
    video.addEventListener("canplay",canPlay);
    const texture=new THREE.VideoTexture(video);
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.minFilter=THREE.LinearFilter; texture.magFilter=THREE.LinearFilter; texture.generateMipmaps=false;
    material.uniforms.map.value=texture;
    const click=(e)=>{e.stopPropagation(); onSelectRef.current?.(object);};
    mesh.addEventListener("click",click);
    video.load();

    return () => {
      video.pause();
      video.removeEventListener("loadedmetadata",loaded);
      video.removeEventListener("canplay",canPlay);
      mesh.removeEventListener("click",click);
      texture.dispose(); material.dispose(); mesh.geometry.dispose();
      if(mesh.parent===object) object.remove(mesh);
      video.removeAttribute("src"); video.load(); videoRef.current=null; materialRef.current=null;
    };
  }, [object]);

  useFrame(() => {
    const material = materialRef.current;
    if (material?.uniforms) {
      material.uniforms.useChroma.value = object.userData.greenScreen !== false ? 1 : 0;
      material.uniforms.similarity.value = Number(object.userData.similarity ?? 0.38);
      material.uniforms.smoothness.value = Number(object.userData.smoothness ?? 0.12);
      material.uniforms.spill.value = Number(object.userData.spill ?? 0.18);
    }
    const video=videoRef.current;
    if (!video) return;

    video.loop =
      object.userData.videoLoop !== false;

    const command =
      Number(
        object.userData.videoStopToken || 0
      );

    if (
      command !==
      lastVideoCommandRef.current
    ) {
      lastVideoCommandRef.current =
        command;

      try {
        video.currentTime = 0;
      } catch {}

      if (
        object.userData.videoPlaying !==
        false
      ) {
        video.play().catch(() => {});
      }
    }

    if (
      object.userData.videoPlaying ===
      false
    ) {
      if (!video.paused) {
        video.pause();
      }
    } else if (
      video.paused &&
      !document.hidden
    ) {
      video.play().catch(() => {});
    }
  });
  return null;
}

/* =========================================================
   TRANSFORM SYSTEM
========================================================= */

function RecordingRenderPass({
  recording,
}) {
  const {
    gl,
    scene,
    camera,
  } = useThree();

  /*
    R3F normally renders the whole scene automatically.
    We take over the final render so the editor TransformControls
    can stay fully interactive while their arrows/gizmo are hidden
    ONLY for the actual recorded video frame.
  */
  useFrame(() => {
    const hiddenGizmos = [];

    if (recording) {
      scene.traverse((child) => {
        if (
          child.userData?.isEditorTransformGizmo &&
          child.visible
        ) {
          hiddenGizmos.push(child);
          child.visible = false;
        }
      });
    }

    gl.render(scene, camera);

    hiddenGizmos.forEach((child) => {
      child.visible = true;
    });
  }, 1);

  return null;
}

function TransformSystem({
  object,
  bone,
  mode,
  hidden,
  onChanged,
  onTransformStart,
  onTransformEnd,
}) {
  const orbitRef =
    useRef(null);

  const transformRef =
    useRef(null);

  const target =
    bone || object;

  useEffect(() => {
    const controls =
      transformRef.current;

    const helper =
      controls?.getHelper?.();

    if (helper) {
      helper.userData.isEditorTransformGizmo = true;
    }

    return () => {
      if (helper) {
        helper.userData.isEditorTransformGizmo = false;
      }
    };
  }, [target, hidden]);

  return (
    <>
      <OrbitControls
        ref={orbitRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.75}
        zoomSpeed={1}
        panSpeed={1}
        minDistance={0.2}
        maxDistance={200}
      />

      {target &&
        !hidden && (
          <TransformControls
            ref={transformRef}
            object={
              target
            }
            mode={mode}
            size={1.15}
            onChange={
              onChanged
            }
            onDraggingChanged={(
              event
            ) => {
              if (
                orbitRef.current
              ) {
                orbitRef.current.enabled =
                  !event.value;
              }
              if (event.value) {
                onTransformStart?.();
              } else {
                onTransformEnd?.();
              }
            }}
          />
        )}
    </>
  );
}

/* =========================================================
   VECTOR INSPECTOR
========================================================= */

function VectorEditor({
  title,
  object,
  type,
  onChange,
}) {
  if (!object) {
    return null;
  }

  return (
    <div className="inspector-section">
      <h3>
        {title}
      </h3>

      <div className="vector-grid">
        {[
          "x",
          "y",
          "z",
        ].map(
          (axis) => (
            <React.Fragment
              key={
                axis
              }
            >
              <label>
                {axis.toUpperCase()}
              </label>

              <input
                type="number"
                step="0.01"
                value={Number(
                  object[
                    type
                  ][axis]
                ).toFixed(
                  3
                )}
                onChange={(
                  event
                ) => {
                  const value =
                    Number(
                      event
                        .target
                        .value
                    );

                  if (
                    !Number.isFinite(
                      value
                    )
                  ) {
                    return;
                  }

                  object[
                    type
                  ][axis] =
                    type ===
                    "rotation"
                      ? THREE.MathUtils.degToRad(
                          value
                        )
                      : value;

                  object.updateMatrixWorld(
                    true
                  );

                  onChange?.();
                }}
              />
            </React.Fragment>
          )
        )}
      </div>
    </div>
  );
}

/* =========================================================
   3D BODY-PART PICKING
========================================================= */

/*
  When the user clicks a visible part of a skinned character,
  Three.js gives us the world-space hit point. We use that point
  to find the closest rig bone. This keeps the existing UI and
  TransformControls, while making body-part animation possible.
*/
function findNearestBoneFromHit(character, hitPoint) {
  if (!character || !hitPoint) {
    return null;
  }

  const bones = getManualBones(character);

  if (!bones.length) {
    return null;
  }

  let nearest = null;
  let nearestDistance = Infinity;

  bones.forEach((bone) => {
    const worldPosition = new THREE.Vector3();
    bone.getWorldPosition(worldPosition);

    const distance = worldPosition.distanceToSquared(hitPoint);

    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = bone;
    }
  });

  return nearest;
}

/* =========================================================
   RIG TREE
========================================================= */

function RigTree({
  character,
  selectedBoneName,
  onBoneSelect,
}) {
  const bones =
    getManualBones(
      character
    );

  if (!bones.length) {
    return (
      <div className="rig-box bad">
        No bones found.
      </div>
    );
  }

  const grouped =
    bones.reduce(
      (
        result,
        bone
      ) => {
        const category =
          getBoneCategory(
            bone
          );

        if (
          !result[
            category
          ]
        ) {
          result[
            category
          ] = [];
        }

        result[
          category
        ].push(
          bone
        );

        return result;
      },
      {}
    );

  const order = [
    "Root / Hips",
    "Spine",
    "Neck",
    "Head",
    "Shoulders",
    "Arms",
    "Forearms",
    "Hands",
    "Upper Legs",
    "Lower Legs",
    "Feet",
    "Other",
  ];

  return (
    <div className="rig-tree">
      <button
        type="button"
        className={
          selectedBoneName ===
          ""
            ? "rig-root selected"
            : "rig-root"
        }
        onClick={() =>
          onBoneSelect(
            ""
          )
        }
      >
        🧍 Whole Character
      </button>

      {order.map(
        (category) => {
          const list =
            grouped[
              category
            ];

          if (
            !list?.length
          ) {
            return null;
          }

          return (
            <div
              className="rig-group"
              key={
                category
              }
            >
              <div className="rig-group-title">
                {category}
              </div>

              {list.map(
                (bone) => (
                  <button
                    type="button"
                    key={
                      bone.uuid
                    }
                    className={
                      selectedBoneName ===
                      bone.name
                        ? "rig-bone selected"
                        : "rig-bone"
                    }
                    onClick={() =>
                      onBoneSelect(
                        bone.name
                      )
                    }
                  >
                    🦴{" "}
                    {
                      bone.name
                    }
                  </button>
                )
              )}
            </div>
          );
        }
      )}
    </div>
  );
}

/* =========================================================
   MANUAL TIMELINE
========================================================= */

function ManualTimeline({
  character,
  keyframes,
  currentTime,
  duration,
  selectedBoneName,
  onTimeChange,
  onRestore,
  onDelete,
  onMoveKeyframe,
  timelineWidth = 720,
  onWidthChange,
}) {
  if (!character) {
    return (
      <div className="manual-timeline-empty">
        Select a character to use
        the rig timeline.
      </div>
    );
  }

  const bones =
    getManualBones(
      character
    );

  const timelineDuration =
    Math.max(
      1,
      duration ||
        5,
      keyframes.length
        ? Math.max(
            ...keyframes.map(
              (k) =>
                k.time
            )
          )
        : 0
    );

  const timeToX = (
    time
  ) =>
    Math.max(
      0,
      Math.min(
        timelineWidth,
        (time /
          timelineDuration) *
          timelineWidth
      )
    );

  const rows = [
    {
      name:
        "Whole Character",
      kind:
        "character",
    },
    ...bones.map(
      (bone) => ({
        name:
          bone.name,
        kind:
          "bone",
      })
    ),
  ];

  const visibleRows =
    selectedBoneName
      ? rows.filter(
          (row) =>
            row.kind ===
              "character" ||
            row.name ===
              selectedBoneName
        )
      : rows;

  return (
    <div className="manual-timeline">
      <div className="manual-timeline-toolbar">
        <strong>
          Keyframe Timeline
        </strong>

        <span>
          {formatTime(
            currentTime
          )}{" "}
          /{" "}
          {formatTime(
            timelineDuration
          )}
        </span>
      </div>

      <div
        className="timeline-scroll"
      >
        <div
          className="timeline-content"
          style={{
            width:
              timelineWidth +
              150,
          }}
        >
          <div className="timeline-ruler">
            <div className="timeline-label">
              Track
            </div>

            <div
              className="timeline-ruler-track"
              style={{
                width:
                  timelineWidth,
              }}
              onClick={(
                event
              ) => {
                const rect =
                  event.currentTarget.getBoundingClientRect();

                const x =
                  event.clientX -
                  rect.left;

                const time =
                  (x /
                    timelineWidth) *
                  timelineDuration;

                onTimeChange(
                  time
                );
              }}
            >
              {Array.from(
                {
                  length:
                    Math.ceil(
                      timelineDuration
                    ) + 1,
                }
              ).map(
                (_, index) => {
                  const time =
                    Math.min(
                      index,
                      timelineDuration
                    );

                  return (
                    <div
                      key={
                        index
                      }
                      className="timeline-tick"
                      style={{
                        left:
                          `${timeToX(
                            time
                          )}px`,
                      }}
                    >
                      <span>
                        {time.toFixed(
                          0
                        )}s
                      </span>
                    </div>
                  );
                }
              )}

              <div
                className="timeline-playhead"
                style={{
                  left:
                    `${timeToX(
                      currentTime
                    )}px`,
                }}
              />
            </div>
          </div>

          {visibleRows.map(
            (
              row
            ) => (
              <div
                className="timeline-row"
                key={
                  row.name
                }
              >
                <div className="timeline-label">
                  {row.kind ===
                  "character"
                    ? "🧍 Whole"
                    : `🦴 ${row.name}`}
                </div>

                <div
                  className="timeline-track"
                  style={{
                    width:
                      timelineWidth,
                  }}
                  onClick={(
                    event
                  ) => {
                    const rect =
                      event.currentTarget.getBoundingClientRect();

                    const x =
                      event.clientX -
                      rect.left;

                    const time =
                      (x /
                        timelineWidth) *
                      timelineDuration;

                    onTimeChange(
                      time
                    );
                  }}
                >
                  {keyframes.map(
                    (
                      keyframe,
                      index
                    ) => {
                      const hasBone =
                        row.kind ===
                        "character"
                          ? true
                          : !!keyframe
                              .bones?.[
                                row.name
                              ];

                      if (
                        !hasBone
                      ) {
                        return null;
                      }

                      return (
                        <button
                          type="button"
                          key={
                            keyframe.id ||
                            index
                          }
                          className={
                            Math.abs(
                              currentTime -
                                keyframe.time
                            ) <
                            0.03
                              ? "timeline-key active"
                              : "timeline-key"
                          }
                          style={{
                            left:
                              `${timeToX(
                                keyframe.time
                              )}px`,
                          }}
                          title={`Keyframe ${formatTime(
                            keyframe.time
                          )}`}
                          onClick={(
                            event
                          ) => {
                            event.stopPropagation();
                            onRestore(
                              keyframe
                            );
                          }}
                          onPointerDown={(event) => {
                            event.stopPropagation();
                            event.preventDefault();

                            const track =
                              event.currentTarget.parentElement;

                            if (!track) return;

                            const rect =
                              track.getBoundingClientRect();

                            const move = (moveEvent) => {
                              const x =
                                clamp(
                                  moveEvent.clientX - rect.left,
                                  0,
                                  timelineWidth
                                );

                              const nextTime =
                                (x / timelineWidth) *
                                timelineDuration;

                              onMoveKeyframe?.(
                                keyframe.id,
                                nextTime
                              );
                            };

                            const up = () => {
                              window.removeEventListener(
                                "pointermove",
                                move
                              );
                              window.removeEventListener(
                                "pointerup",
                                up
                              );
                            };

                            window.addEventListener(
                              "pointermove",
                              move
                            );
                            window.addEventListener(
                              "pointerup",
                              up,
                              { once: true }
                            );
                          }}
                        >
                          ◆
                        </button>
                      );
                    }
                  )}

                  <div
                    className="timeline-playhead"
                    style={{
                      left:
                        `${timeToX(
                          currentTime
                        )}px`,
                    }}
                  />
                </div>
              </div>
            )
          )}

          {!keyframes.length && (
            <div className="timeline-no-keys">
              No keyframes yet.
              Move/rotate a part and
              press Add Keyframe.
            </div>
          )}
        </div>
      </div>

      <div className="timeline-resize-handle" title="Drag to resize timeline" onPointerDown={(event) => {
        event.preventDefault(); event.stopPropagation();
        const startX=event.clientX, startWidth=timelineWidth;
        const move=(e)=>onWidthChange?.(clamp(startWidth + e.clientX-startX, 520, 2400));
        const up=()=>{window.removeEventListener("pointermove",move); window.removeEventListener("pointerup",up);};
        window.addEventListener("pointermove",move); window.addEventListener("pointerup",up, {once:true});
      }} />

      <div className="manual-timeline-footer">
        <span>
          {bones.length} bones
        </span>

        <span>
          {keyframes.length} keyframes
        </span>

        <button
          type="button"
          onClick={() =>
            onTimeChange(0)
          }
        >
          Jump 0s
        </button>

        <button
          type="button"
          onClick={() =>
            onTimeChange(
              timelineDuration
            )
          }
        >
          End
        </button>
      </div>
    </div>
  );
}

/* =========================================================
   PLAYBACK MODE
========================================================= */

function PlaybackModeButtons({
  continuous,
  onChange,
}) {
  return (
    <div className="playback-mode-buttons">
      <button
        type="button"
        className={
          continuous
            ? "apply-large"
            : ""
        }
        onClick={() =>
          onChange(true)
        }
      >
        🔁 Continuous ∞
      </button>

      <button
        type="button"
        className={
          !continuous
            ? "apply-large"
            : ""
        }
        onClick={() =>
          onChange(false)
        }
      >
        🔢 Cycles
      </button>
    </div>
  );
}

/* =========================================================
   APP
========================================================= */

export default function App() {
  const [
    characters,
    setCharacters,
  ] = useState([]);

  const [
    animations,
    setAnimations,
  ] = useState([]);

  const [
    animationImportMode,
    setAnimationImportMode,
  ] = useState("animationOnly");

  const [
    sceneObjects,
    setSceneObjects,
  ] = useState([]);

  const [
    assignments,
    setAssignments,
  ] = useState({});

  const [
    progressByCharacter,
    setProgressByCharacter,
  ] = useState({});

  const [
    selectedCharacterId,
    setSelectedCharacterId,
  ] = useState(null);

  const [
    selectedAnimationId,
    setSelectedAnimationId,
  ] = useState(null);

  const [
    selectedObject,
    setSelectedObject,
  ] = useState(null);

  const [
    selectedBoneName,
    setSelectedBoneName,
  ] = useState("");

  const [
    activePanel,
    setActivePanel,
  ] = useState(
    "characters"
  );

  const [
    transformMode,
    setTransformMode,
  ] = useState(
    "rotate"
  );

  const [
    transformVersion,
    setTransformVersion,
  ] = useState(0);

  const [
    resetCameraKey,
    setResetCameraKey,
  ] = useState(0);

  const [
    environment,
    setEnvironment,
  ] = useState({
    type:
      "preset",
    name:
      "Day",
    color:
      "#79a9dc",
  });

  const [
    materialPreview,
    setMaterialPreview,
  ] = useState(true);

  /* -------------------------------------------------------
     MANUAL ANIMATION STATE
  ------------------------------------------------------- */

  const [
    manualKeyframes,
    setManualKeyframes,
  ] = useState({});

  const [
    manualTime,
    setManualTime,
  ] = useState(0);

  const [
    manualDuration,
    setManualDuration,
  ] = useState(5);

  const [timelineWidth, setTimelineWidth] = useState(720);

  const [
    manualName,
    setManualName,
  ] = useState(
    "Manual Animation"
  );

  const [
    manualPlaying,
    setManualPlaying,
  ] = useState(false);

  /* -------------------------------------------------------
     UNDO / REDO HISTORY
  ------------------------------------------------------- */
  const historyRef=useRef({past:[],future:[],limit:100});
  const historyBusyRef=useRef(false);
  const cloneSerializable=(v)=>{try{return JSON.parse(JSON.stringify(v));}catch{return v;}};
  const captureEditorSnapshot=useCallback(()=>({characters:[...characters],sceneObjects:[...sceneObjects],animations:[...animations],assignments:cloneSerializable(assignments),manualKeyframes:cloneSerializable(manualKeyframes),selectedCharacterId,selectedObject,selectedBoneName,manualTime,manualDuration,timelineWidth,transformStates:[...characters.map(item=>({id:item.id,position:item.object.position.toArray(),quaternion:item.object.quaternion.toArray(),scale:item.object.scale.toArray(),bones:Object.fromEntries(getManualBones(item.object).map(b=>[b.name,{position:b.position.toArray(),quaternion:b.quaternion.toArray(),scale:b.scale.toArray()}]))})),...sceneObjects.map(o=>({objectUuid:o.uuid,position:o.position.toArray(),quaternion:o.quaternion.toArray(),scale:o.scale.toArray()}))]}),[characters,sceneObjects,animations,assignments,manualKeyframes,selectedCharacterId,selectedObject,selectedBoneName,manualTime,manualDuration,timelineWidth]);
  const restoreEditorSnapshot=useCallback((snap)=>{if(!snap)return;historyBusyRef.current=true;setCharacters(snap.characters||[]);setSceneObjects(snap.sceneObjects||[]);setAnimations(snap.animations||[]);setAssignments(snap.assignments||{});setManualKeyframes(snap.manualKeyframes||{});setSelectedCharacterId(snap.selectedCharacterId||null);setSelectedObject(snap.selectedObject||null);setSelectedBoneName(snap.selectedBoneName||'');setManualTime(Number(snap.manualTime)||0);setManualDuration(Math.max(1,Number(snap.manualDuration)||5));setTimelineWidth(clamp(snap.timelineWidth||720,520,2400));(snap.transformStates||[]).forEach(st=>{const c=(snap.characters||[]).find(x=>x.id===st.id);if(c?.object){c.object.position.fromArray(st.position);c.object.quaternion.fromArray(st.quaternion);c.object.scale.fromArray(st.scale);getManualBones(c.object).forEach(b=>{const bs=st.bones?.[b.name];if(!bs)return;b.position.fromArray(bs.position);b.quaternion.fromArray(bs.quaternion);b.scale.fromArray(bs.scale);});c.object.updateMatrixWorld(true);}const o=(snap.sceneObjects||[]).find(x=>x.uuid===st.objectUuid);if(o){o.position.fromArray(st.position);o.quaternion.fromArray(st.quaternion);o.scale.fromArray(st.scale);o.updateMatrixWorld(true);}});setTransformVersion(v=>v+1);requestAnimationFrame(()=>historyBusyRef.current=false);},[]);
  const pushHistory=useCallback(()=>{if(historyBusyRef.current)return;const h=historyRef.current;h.past.push(captureEditorSnapshot());if(h.past.length>h.limit)h.past.shift();h.future=[];},[captureEditorSnapshot]);
  const undo=useCallback(()=>{if(historyBusyRef.current||!historyRef.current.past.length)return;historyRef.current.future.push(captureEditorSnapshot());restoreEditorSnapshot(historyRef.current.past.pop());},[captureEditorSnapshot,restoreEditorSnapshot]);
  const redo=useCallback(()=>{if(historyBusyRef.current||!historyRef.current.future.length)return;historyRef.current.past.push(captureEditorSnapshot());restoreEditorSnapshot(historyRef.current.future.pop());},[captureEditorSnapshot,restoreEditorSnapshot]);
  useEffect(()=>{const f=e=>{if(!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();if(k==='z'&&!e.shiftKey){e.preventDefault();undo();}else if(k==='y'||(k==='z'&&e.shiftKey)){e.preventDefault();redo();}};window.addEventListener('keydown',f);return()=>window.removeEventListener('keydown',f);},[undo,redo]);

  /* -------------------------------------------------------
     VIDEO
  ------------------------------------------------------- */

  const [
    recording,
    setRecording,
  ] = useState(false);

  const [
    recordSeconds,
    setRecordSeconds,
  ] = useState(8);

  const [
    autoStop,
    setAutoStop,
  ] = useState(true);

  const [
    cameraFollowRecording,
    setCameraFollowRecording,
  ] = useState(true);

  const [
    cameraFollowSide,
    setCameraFollowSide,
  ] = useState("back");

  const [
    recordingStatus,
    setRecordingStatus,
  ] = useState("");

  const [
    ffmpegLoaded,
    setFfmpegLoaded,
  ] = useState(false);

  const [
    ffmpegProgress,
    setFfmpegProgress,
  ] = useState(0);

  const [
    fullscreen,
    setFullscreen,
  ] = useState(false);

  const canvasRef =
    useRef(null);

  const recorderRef =
    useRef(null);

  const recorderTimerRef =
    useRef(null);

  const recordingRef =
    useRef(false);

  const ffmpegRef =
    useRef(new FFmpeg());

  /* =======================================================
     SELECTED
  ======================================================= */

  const selectedCharacter =
    useMemo(
      () =>
        characters.find(
          (item) =>
            item.id ===
            selectedCharacterId
        ) || null,
      [
        characters,
        selectedCharacterId,
      ]
    );

  const selectedAnimation =
    useMemo(
      () =>
        animations.find(
          (item) =>
            item.id ===
            selectedAnimationId
        ) || null,
      [
        animations,
        selectedAnimationId,
      ]
    );

  const selectedBone =
    useMemo(
      () => {
        if (
          !selectedCharacter ||
          !selectedBoneName
        ) {
          return null;
        }

        return getManualBones(
          selectedCharacter.object
        ).find(
          (bone) =>
            bone.name ===
            selectedBoneName
        ) || null;
      },
      [
        selectedCharacter,
        selectedBoneName,
      ]
    );

  const selectedTransformObject =
    selectedBone ||
    (selectedCharacter
      ? selectedCharacter.object
      : selectedObject);

  const assignment =
    selectedCharacterId
      ? assignments[
          selectedCharacterId
        ]
      : null;

  const progress =
    selectedCharacterId
      ? progressByCharacter[
          selectedCharacterId
        ] || {
          current: 0,
          duration: 0,
          progress: 0,
        }
      : {
          current: 0,
          duration: 0,
          progress: 0,
        };

  const currentManualFrames =
    selectedCharacterId
      ? manualKeyframes[
          selectedCharacterId
        ] || []
      : [];

  /* =======================================================
     HELPERS
  ======================================================= */

  const updateAssignment =
    useCallback(
      (
        id,
        patch
      ) => {
        setAssignments(
          (old) => ({
            ...old,
            [id]: {
              ...(old[id] ||
                {}),
              ...patch,
            },
          })
        );
      },
      []
    );

  const notifyTransform =
    useCallback(
      () => {
        setTransformVersion(
          (value) =>
            value + 1
        );
      },
      []
    );

  const uploadCharacterTextures =
    async (
      characterId,
      event
    ) => {
      const files = Array.from(event.target.files || []).filter((file) =>
        /\.(png|jpe?g|webp)$/i.test(file.name)
      );

      event.target.value = "";

      const character = characters.find(
        (item) => item.id === characterId
      );

      if (!character || !files.length) return;

      try {
        const slots = await applyTextureSetToObject(
          character.object,
          files
        );

        setCharacters((old) =>
          old.map((item) =>
            item.id === characterId
              ? {
                  ...item,
                  textureSlots: [
                    ...(item.textureSlots || []),
                    ...slots,
                  ],
                  textureAssignments: [
                    ...(item.textureAssignments || []),
                    ...slots.flatMap((slot) =>
                      (slot.assignments || []).map((assignment) => ({
                        targetIndex: assignment.targetIndex,
                        slotId: slot.id,
                      }))
                    ),
                  ],
                  textureCount:
                    (item.textureCount || 0) + slots.length,
                }
              : item
          )
        );

        notifyTransform();
      } catch (error) {
        console.error(error);
        alert(
          `Texture load failed.\\n${
            error?.message || "Invalid texture image."
          }`
        );
      }
    };

  const applyManualTextureToCharacter = useCallback(
    (characterId, targetIndex, slotId) => {
      const character = characters.find((item) => item.id === characterId);
      if (!character) return;

      const targets = getMeshMaterials(character.object);
      const target = targets[targetIndex];
      const slot = (character.textureSlots || []).find((item) => item.id === slotId);

      if (!target || !slot?.texture) return;

      const originalMap = target.material?.map || null;
      const material = ensureUniqueTargetMaterial(target);
      applyTextureToMaterial(
        material,
        slot.texture,
        slot.type || "color",
        {
          file: null,
          mesh: target.mesh,
          originalMap,
        }
      );

      setCharacters((old) =>
        old.map((item) => {
          if (item.id !== characterId) return item;
          const nextAssignments = (item.textureAssignments || []).filter(
            (assignment) => assignment.targetIndex !== targetIndex
          );
          return {
            ...item,
            textureAssignments: [
              ...nextAssignments,
              { targetIndex, slotId },
            ],
          };
        })
      );

      notifyTransform();
    },
    [characters, notifyTransform]
  );

  const clearManualTextureFromCharacter = useCallback(
    (characterId, targetIndex) => {
      const character = characters.find((item) => item.id === characterId);
      if (!character) return;

      const targets = getMeshMaterials(character.object);
      const target = targets[targetIndex];
      if (!target) return;

      target.material.map = null;
      target.material.needsUpdate = true;

      setCharacters((old) =>
        old.map((item) =>
          item.id === characterId
            ? {
                ...item,
                textureAssignments: (item.textureAssignments || []).filter(
                  (assignment) => assignment.targetIndex !== targetIndex
                ),
              }
            : item
        )
      );

      notifyTransform();
    },
    [characters, notifyTransform]
  );

  /* =======================================================
     UPLOAD CHARACTER
  ======================================================= */

  const uploadCharacter =
    async (
      event
    ) => {
      const files =
        Array.from(
          event.target.files ||
            []
        );

      event.target.value =
        "";

      for (
        const file of files
      ) {
        if (
          !isModelFile(
            file
          )
        ) {
          alert(
            `${file.name}: use GLB, GLTF or FBX.`
          );

          continue;
        }

        try {
          const result =
            await load3DFile(
              file
            );

          const model =
            prepareModel(
              result.object,
              3
            );

          model.name =
            stripExt(
              file.name
            );

          const rig =
            getRigInfo(
              model
            );

          const id =
            uid(
              "character"
            );

          setCharacters(
            (old) => [
              ...old,
              {
                id,
                file,
                object:
                  model,
                rigged:
                  rig.rigged,
                bones:
                  rig
                    .bones
                    .length,
                textureSlots: [],
                textureAssignments: [],
                textureCount: 0,
                originalPose: captureCharacterPose(model),
              },
            ]
          );

          setSelectedCharacterId(
            id
          );

          setSelectedObject(
            null
          );

          setSelectedBoneName(
            ""
          );

          setActivePanel(
            "characters"
          );

          setResetCameraKey(
            (value) =>
              value + 1
          );
        } catch (
          error
        ) {
          console.error(
            error
          );

          alert(
            `${file.name}: character load failed.\n${
              error.message ||
              "Invalid file."
            }`
          );
        }
      }
    };

  /* =======================================================
     UPLOAD ANIMATION
  ======================================================= */

  const uploadAnimation =
    async (
      event
    ) => {
      const files =
        Array.from(
          event.target.files ||
            []
        );

      event.target.value =
        "";

      for (
        const file of files
      ) {
        if (
          !isModelFile(
            file
          )
        ) {
          alert(
            `${file.name}: use FBX, GLB or GLTF.`
          );
          continue;
        }

        try {
          const result =
            await load3DFile(
              file
            );

          if (
            !result.animations?.length
          ) {
            throw new Error(
              "No animation clip found in this file."
            );
          }

          const clips =
            result.animations.map(
              (
                clip,
                index
              ) => ({
                name:
                  clip.name ||
                  `${stripExt(file.name)} Clip ${index + 1}`,
                clip,
                duration:
                  clip.duration || 0,
              })
            );

          const item = {
            id: uid("animation"),
            file,
            name: file.name,
            loaded: result,
            clips,
            manual: false,
          };

          setAnimations(
            (old) => [
              ...old,
              item,
            ]
          );

          setSelectedAnimationId(
            item.id
          );

          if (
            animationImportMode ===
            "characterAnimation"
          ) {
            const model =
              prepareModel(
                result.object,
                3
              );

            model.name =
              stripExt(
                file.name
              );

            const rig =
              getRigInfo(
                model
              );

            if (!rig.rigged) {
              alert(
                `${file.name}: animation was added to the library, but no usable character rig was detected in the uploaded file.`
              );
            } else {
              const characterId =
                uid("character");

              const characterRecord = {
                id: characterId,
                file,
                object: model,
                rigged: true,
                bones: rig.bones.length,
                textureSlots: [],
                textureAssignments: [],
                textureCount: 0,
                originalPose:
                  captureCharacterPose(
                    model
                  ),
                sourceAnimationId:
                  item.id,
              };

              setCharacters(
                (old) => [
                  ...old,
                  characterRecord,
                ]
              );

              setAssignments(
                (old) => ({
                  ...old,
                  [characterId]: {
                    animationId:
                      item.id,
                    clipIndex: 0,
                    applyToken:
                      uid("apply"),
                    playing: true,
                    continuous: true,
                    loop: true,
                    cycles: 5,
                    timelineDuration:
                      Math.max(
                        1,
                        Number(
                          clips[0]?.duration
                        ) || 30
                      ),
                    speed: 1,
                    rootMotion: false,
                    seekTime: 0,
                  },
                })
              );

              setSelectedCharacterId(
                characterId
              );
              setSelectedObject(null);
              setSelectedBoneName("");
              setResetCameraKey(
                (value) =>
                  value + 1
              );
            }
          }

          setActivePanel(
            animationImportMode ===
              "characterAnimation"
              ? "characters"
              : "animations"
          );
        } catch (
          error
        ) {
          console.error(
            error
          );

          alert(
            `${file.name}: animation load failed.
${
              error.message ||
              "Invalid animation."
            }`
          );
        }
      }
    };

  /* =======================================================
     APPLY ANIMATION
  ======================================================= */

  const applyAnimationToCharacter =
    (
      characterId,
      animationId,
      clipIndex = 0
    ) => {
      const character =
        characters.find(
          (item) =>
            item.id ===
            characterId
        );

      const animation =
        animations.find(
          (item) =>
            item.id ===
            animationId
        );

      if (!character) {
        alert(
          "Select a character first."
        );

        return;
      }

      if (
        !character.rigged
      ) {
        alert(
          "Character has no detected rig."
        );

        return;
      }

      if (!animation) {
        alert(
          "Select an animation first."
        );

        return;
      }

      if (
        !animation.manual &&
        !animation.clips?.[
          clipIndex
        ]?.clip
      ) {
        alert(
          "Animation clip not found."
        );

        return;
      }

      pushHistory();

      const previous =
        assignments[
          characterId
        ] || {};

      updateAssignment(
        characterId,
        {
          animationId,

          clipIndex,

          applyToken:
            uid(
              "apply"
            ),

          playing:
            true,

          continuous:
            previous.continuous ??
            previous.loop ??
            true,

          loop:
            previous.continuous ??
            previous.loop ??
            true,

          cycles:
            Math.max(
              1,
              Math.floor(
                Number(
                  previous.cycles
                ) || 5
              )
            ),

          timelineDuration:
            Math.max(
              1,
              Number(
                previous.timelineDuration
              ) || 30
            ),

          speed:
            clamp(
              previous.speed ||
                1,
              0.1,
              3
            ),

          rootMotion:
            previous.rootMotion ??
            false,

          seekTime:
            0,
        }
      );

      setSelectedCharacterId(
        characterId
      );

      setSelectedAnimationId(
        animationId
      );

      setSelectedBoneName(
        ""
      );

      setSelectedObject(
        null
      );

      setActivePanel(
        "animations"
      );
    };

  const removeAnimationFromCharacter=useCallback((characterId)=>{const character=characters.find(c=>c.id===characterId);if(!character)return;pushHistory();setAssignments(old=>{const next={...old};delete next[characterId];return next;});if(character.originalPose)restoreManualKeyframe(character.object,character.originalPose);else{character.object.position.set(0,0,0);character.object.rotation.set(0,0,0);character.object.scale.set(1,1,1);}character.object.updateMatrixWorld(true);setManualKeyframes(old=>({...old,[characterId]:[]}));setManualTime(0);setProgressByCharacter(old=>({...old,[characterId]:{current:0,duration:0,progress:0}}));notifyTransform();},[characters,pushHistory,notifyTransform]);
  const duplicateSelectedCharacter=useCallback(()=>{if(!selectedCharacter)return;pushHistory();const clone=SkeletonUtils.clone(selectedCharacter.object);clone.name=`${selectedCharacter.object.name||'Character'} Copy`;clone.position.x+=1.5;clone.position.z+=1.5;clone.updateMatrixWorld(true);const newId=uid('character');const duplicate={...selectedCharacter,id:newId,object:clone,originalPose:cloneSerializable(selectedCharacter.originalPose||captureCharacterPose(selectedCharacter.object)),textureSlots:[...(selectedCharacter.textureSlots||[])],textureAssignments:[...(selectedCharacter.textureAssignments||[])],textureCount:Number(selectedCharacter.textureCount)||0};setCharacters(old=>[...old,duplicate]);setManualKeyframes(old=>({...old,[newId]:cloneSerializable(old[selectedCharacter.id]||[])}));const a=assignments[selectedCharacter.id];if(a)setAssignments(old=>({...old,[newId]:{...a,applyToken:uid('apply'),playing:a.playing !== false,seekTime:Number(a.seekTime)||0}}));setSelectedCharacterId(newId);setSelectedObject(null);setSelectedBoneName('');setResetCameraKey(v=>v+1);},[selectedCharacter,assignments,pushHistory]);

  const applySelectedAnimation =
    () => {
      if (
        !selectedCharacterId ||
        !selectedAnimation
      ) {
        alert(
          "Select character and animation first."
        );

        return;
      }

      applyAnimationToCharacter(
        selectedCharacterId,
        selectedAnimation.id,
        0
      );
    };

  /* =======================================================
     CHARACTER PLAY
  ======================================================= */

  const togglePlay =
    (id) => {
      const current =
        assignments[id];

      if (!current) {
        return;
      }

      updateAssignment(
        id,
        {
          playing:
            !current.playing,
        }
      );
    };

  const stopAnimation =
    (id) => {
      updateAssignment(
        id,
        {
          playing:
            false,
          seekTime:
            0,
        }
      );
    };

  const setPlaybackMode =
    (
      id,
      continuous
    ) => {
      updateAssignment(
        id,
        {
          continuous,
          loop:
            continuous,
          playing:
            true,
        }
      );
    };

  /* =======================================================
     MANUAL KEYFRAME
  ======================================================= */

  const addOrUpdateManualKeyframe =
    () => {
      if (
        !selectedCharacter
      ) {
        alert(
          "Select a character first."
        );

        return;
      }

      if (
        !selectedCharacter.rigged
      ) {
        alert(
          "Selected character has no rig."
        );

        return;
      }

      pushHistory();

      /*
        Full pose snapshot.

        This means:
        Frame 0:
          Whole Character + all current bones

        Frame 1:
          Left leg + Right hand changed

        Both changes are preserved in the
        same frame because every bone state
        is stored.
      */

      const snapshot =
        captureManualKeyframe(
          selectedCharacter.object,
          manualTime
        );

      setManualKeyframes((old)=>{let existing=[...(old[selectedCharacterId]||[])];const index=existing.findIndex(f=>Math.abs(f.time-manualTime)<.0001);if(index>=0)existing[index]={...snapshot,id:existing[index].id||snapshot.id};else existing.push(snapshot);existing.sort((a,b)=>a.time-b.time);if(existing[0]&&existing[0].time>.0001){const startPose=cloneSerializable(selectedCharacter.originalPose||captureManualKeyframe(selectedCharacter.object,0));startPose.id=uid('kf');startPose.time=0;existing=[startPose,...existing];}return {...old,[selectedCharacterId]:existing};});

      setManualDuration(
        (old) =>
          Math.max(
            old,
            manualTime +
              0.25
          )
      );
    };

  const deleteManualKeyframe =
    (keyframeId) => {
      if (
        !selectedCharacterId
      ) {
        return;
      }

      pushHistory();

      setManualKeyframes(
        (old) => ({
          ...old,
          [selectedCharacterId]:
            (
              old[
                selectedCharacterId
              ] || []
            ).filter(
              (frame) =>
                frame.id !==
                keyframeId
            ),
        })
      );
    };

  const clearManualKeyframes =
    () => {
      if (
        !selectedCharacterId
      ) {
        return;
      }

      pushHistory();

      setManualKeyframes(
        (old) => ({
          ...old,
          [selectedCharacterId]:
            [],
        })
      );

      setManualTime(
        0
      );
    };

  /*
    Find surrounding keyframes and
    use exact keyframe when available.

    For editing workflow:
    click timeline keyframe
    -> restore pose
    -> edit any bones
    -> add/update keyframe
  */

  const restoreKeyframe =
    useCallback(
      (keyframe) => {
        if (
          !selectedCharacter
        ) {
          return;
        }

        pushHistory();
        restoreManualKeyframe(
          selectedCharacter.object,
          keyframe
        );

        setManualTime(
          keyframe.time
        );

        notifyTransform();
      },
      [
        selectedCharacter,
        notifyTransform,
      ]
    );

  const changeManualTime =
    useCallback(
      (value) => {
        const time =
          clamp(
            value,
            0,
            Math.max(
              1,
              manualDuration
            )
          );

        setManualTime(
          time
        );

        if (selectedCharacter && currentManualFrames.length) { restoreManualPoseAtTime(selectedCharacter.object,currentManualFrames,time); notifyTransform(); }
      },
      [
        manualDuration,
        currentManualFrames,
        selectedCharacter,
        notifyTransform,
      ]
    );

  /*
    Drag a manual keyframe left/right on the timeline.
  */
  const moveManualKeyframe =
    useCallback(
      (
        keyframeId,
        value
      ) => {
        if (!selectedCharacterId) {
          return;
        }

        const nextTime =
          clamp(
            value,
            0,
            Math.max(
              1,
              manualDuration
            )
          );

        setManualKeyframes(
          (old) => {
            const frames = [
              ...(old[selectedCharacterId] || []),
            ];

            const index =
              frames.findIndex(
                (frame) =>
                  frame.id ===
                  keyframeId
              );

            if (index < 0) {
              return old;
            }

            frames[index] = {
              ...frames[index],
              time: nextTime,
            };

            frames.sort(
              (a, b) =>
                a.time - b.time
            );

            return {
              ...old,
              [selectedCharacterId]:
                frames,
            };
          }
        );

        setManualTime(
          nextTime
        );

        if (
          selectedCharacter &&
          currentManualFrames.length
        ) {
          const movedFrames =
            currentManualFrames
              .map((frame) =>
                frame.id === keyframeId
                  ? {
                      ...frame,
                      time: nextTime,
                    }
                  : frame
              )
              .sort(
                (a, b) =>
                  a.time - b.time
              );

          restoreManualPoseAtTime(
            selectedCharacter.object,
            movedFrames,
            nextTime
          );

          notifyTransform();
        }
      },
      [
        selectedCharacterId,
        manualDuration,
        selectedCharacter,
        currentManualFrames,
        notifyTransform,
      ]
    );

  /* =======================================================
     CREATE MANUAL ANIMATION
  ======================================================= */

  const createManualAnimation =
    () => {
      if (
        !selectedCharacter
      ) {
        alert(
          "Select a character first."
        );

        return;
      }

      if (
        currentManualFrames.length <
        2
      ) {
        alert(
          "Create at least 2 keyframes."
        );

        return;
      }

      pushHistory();

      const duration =
        Math.max(
          0.001,
          manualDuration,
          ...currentManualFrames.map(
            (frame) =>
              frame.time
          )
        );

      const clip =
        makeManualClip(
          selectedCharacter.object,
          currentManualFrames,
          manualName ||
            "Manual Animation"
        );

      if (!clip) {
        alert(
          "Could not create manual animation."
        );

        return;
      }

      const animation = {
        id: uid(
          "manual"
        ),

        file:
          null,

        name:
          manualName ||
          "Manual Animation",

        manual:
          true,
        ownerCharacterId: selectedCharacter.id,

        loaded:
          null,

        clips: [
          {
            name:
              manualName ||
              "Manual Animation",

            clip,

            duration:
              duration,
          },
        ],
      };

      setAnimations((old)=>[...old.filter(item=>!(item.manual&&item.ownerCharacterId===selectedCharacter.id)),animation]);

      setSelectedAnimationId(
        animation.id
      );

      /*
        Apply generated manual animation
        immediately.
      */

      applyAnimationToCharacter(
        selectedCharacter.id,
        animation.id,
        0
      );

      setActivePanel(
        "animations"
      );
    };

  /* =======================================================
     OBJECTS
  ======================================================= */

  const addPrimitive =
    (type) => {
      let object =
        null;

      if (
        type ===
        "cube"
      ) {
        object =
          new THREE.Mesh(
            new THREE.BoxGeometry(
              2,
              2,
              2
            ),
            new THREE.MeshStandardMaterial(
              {
                color:
                  "#4f8cff",
                roughness:
                  0.65,
              }
            )
          );
      }

      if (
        type ===
        "sphere"
      ) {
        object =
          new THREE.Mesh(
            new THREE.SphereGeometry(
              1,
              48,
              32
            ),
            new THREE.MeshStandardMaterial(
              {
                color:
                  "#ff6b6b",
                roughness:
                  0.55,
              }
            )
          );
      }

      if (
        type ===
        "cylinder"
      ) {
        object =
          new THREE.Mesh(
            new THREE.CylinderGeometry(
              1,
              1,
              2,
              48
            ),
            new THREE.MeshStandardMaterial(
              {
                color:
                  "#8b5cf6",
                roughness:
                  0.6,
              }
            )
          );
      }

      if (
        type ===
        "plane"
      ) {
        object =
          new THREE.Mesh(
            new THREE.PlaneGeometry(
              8,
              8
            ),
            new THREE.MeshStandardMaterial(
              {
                color:
                  "#3d8b55",
                side:
                  THREE.DoubleSide,
                roughness:
                  0.9,
              }
            )
          );

        object.rotation.x =
          -Math.PI / 2;
      }

      if (!object) {
        return;
      }

      object.name =
        `${type.toUpperCase()} ${
          sceneObjects.length +
          1
        }`;

      object.position.set(
        0,
        type ===
          "plane"
          ? 0
          : 1,
        0
      );

      object.castShadow =
        true;

      object.receiveShadow =
        true;

      setSceneObjects(
        (old) => [
          ...old,
          object,
        ]
      );

      setSelectedObject(
        object
      );

      setSelectedCharacterId(
        null
      );

      setSelectedBoneName(
        ""
      );

      setActivePanel(
        "objects"
      );
    };

  const uploadObject =
    async (
      event
    ) => {
      const files =
        Array.from(
          event.target.files ||
            []
        );

      event.target.value =
        "";

      for (
        const file of files
      ) {
        if (
          !isModelFile(
            file
          )
        ) {
          continue;
        }

        try {
          const result =
            await load3DFile(
              file
            );

          const object =
            prepareModel(
              result.object,
              3
            );

          object.name =
            stripExt(
              file.name
            );

          object.position.set(
            0,
            0,
            0
          );

          setSceneObjects(
            (old) => [
              ...old,
              object,
            ]
          );

          setSelectedObject(
            object
          );

          setSelectedCharacterId(
            null
          );

          setSelectedBoneName(
            ""
          );

          setActivePanel(
            "objects"
          );
        } catch (
          error
        ) {
          console.error(
            error
          );

          alert(
            `${file.name}: object load failed.`
          );
        }
      }
    };

  const uploadVideo = async (event) => {
    const files=Array.from(event.target.files||[]); event.target.value="";
    for(const file of files){
      if(!isVideoFile(file)){alert(`${file.name}: use MP4, WebM, OGG/OGV or MOV.`);continue;}
      pushHistory();
      const src=URL.createObjectURL(file);
      const video=new THREE.Group();
      video.name=stripExt(file.name);
      video.userData={isVideo:true,videoSrc:src,videoFileName:file.name,greenScreen:true,keyColor:"#00ff00",similarity:0.38,smoothness:0.12,spill:0.18,videoLoop:true,videoPlaying:true,videoStopToken:0,videoId:uid("video")};
      video.position.set(0,1.5,0); video.scale.set(1.5,1.5,1.5);
      setSceneObjects(old=>[...old,video]);
      setSelectedObject(video); setSelectedCharacterId(null); setSelectedBoneName(""); setActivePanel("objects");
    }
  };

  const duplicateSelected =
    () => {
      if (
        !selectedObject
      ) {
        return;
      }

      pushHistory();

      const clone = selectedObject.userData?.isVideo
        ? (() => { const g=new THREE.Group(); g.name=`${selectedObject.name||"Video"} Copy`; g.userData={...selectedObject.userData,videoId:uid("video"),videoPlaying:true,videoStopToken:0}; g.position.copy(selectedObject.position); g.quaternion.copy(selectedObject.quaternion); g.scale.copy(selectedObject.scale); return g; })()
        : SkeletonUtils.clone(selectedObject);

      clone.name =
        `${
          selectedObject.name ||
          "Object"
        } Copy`;

      clone.position.x +=
        1;

      clone.position.z +=
        1;

      setSceneObjects(
        (old) => [
          ...old,
          clone,
        ]
      );

      setSelectedObject(
        clone
      );
    };

  const deleteSelected =
    () => {
      if (
        !selectedObject
      ) {
        return;
      }

      pushHistory();

      setSceneObjects(
        (old) =>
          old.filter(
            (
              object
            ) =>
              object !==
              selectedObject
          )
      );

      setSelectedObject(
        null
      );
    };

  const deleteCharacter =
    (id) => {
      const item =
        characters.find(
          (
            character
          ) =>
            character.id ===
            id
        );

      if (item) { /* kept alive for undo */ }

      pushHistory();

      setCharacters(
        (old) =>
          old.filter(
            (
              character
            ) =>
              character.id !==
              id
          )
      );

      setAssignments(
        (old) => {
          const next = {
            ...old,
          };

          delete next[id];

          return next;
        }
      );

      setManualKeyframes(
        (old) => {
          const next = {
            ...old,
          };

          delete next[id];

          return next;
        }
      );

      if (
        selectedCharacterId ===
        id
      ) {
        setSelectedCharacterId(
          null
        );

        setSelectedBoneName(
          ""
        );

        setSelectedObject(
          null
        );
      }
    };

  /* =======================================================
     ENVIRONMENT
  ======================================================= */

  const setPreset =
    (name) => {
      const map = {
        Day: [
          "preset",
          "#79a9dc",
        ],

        Sunset: [
          "preset",
          "#d77b52",
        ],

        Night: [
          "preset",
          "#071126",
        ],

        Studio: [
          "preset",
          "#242831",
        ],

        Green: [
          "preset",
          "#52775d",
        ],

        Desert: [
          "preset",
          "#c69b69",
        ],
      };

      const [
        type,
        color,
      ] = map[name];

      setEnvironment({
        type,
        name,
        color,
      });
    };

  const uploadEnvironmentImage =
    (event) => {
      const file =
        event.target.files?.[0];

      event.target.value =
        "";

      if (!file) {
        return;
      }

      setEnvironment({
        type: "image",
        name:
          file.name,
        url:
          URL.createObjectURL(
            file
          ),
      });
    };

  const uploadHDR =
    (event) => {
      const file =
        event.target.files?.[0];

      event.target.value =
        "";

      if (!file) {
        return;
      }

      setEnvironment({
        type: "hdr",
        name:
          file.name,
        url:
          URL.createObjectURL(
            file
          ),
      });
    };

  /* =======================================================
     FFmpeg
  ======================================================= */

  useEffect(
    () => {
      const ffmpeg =
        ffmpegRef.current;

      ffmpeg.on(
        "progress",
        ({
          progress,
        }) => {
          setFfmpegProgress(
            Math.max(
              0,
              Math.min(
                1,
                progress ||
                  0
              )
            )
          );
        }
      );
    },
    []
  );

  const loadFFmpeg =
    async () => {
      const ffmpeg =
        ffmpegRef.current;

      if (
        ffmpeg.loaded
      ) {
        setFfmpegLoaded(
          true
        );

        return;
      }

      const baseURL =
        "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm";

      await ffmpeg.load(
        {
          coreURL:
            await toBlobURL(
              `${baseURL}/ffmpeg-core.js`,
              "text/javascript"
            ),

          wasmURL:
            await toBlobURL(
              `${baseURL}/ffmpeg-core.wasm`,
              "application/wasm"
            ),
        }
      );

      setFfmpegLoaded(
        true
      );
    };

  const convertWebMToMP4 =
    async (
      blob
    ) => {
      if (
        !ffmpegLoaded
      ) {
        await loadFFmpeg();
      }

      const ffmpeg =
        ffmpegRef.current;

      await ffmpeg.writeFile(
        "input.webm",
        await fetchFile(
          blob
        )
      );

      await ffmpeg.exec(
        [
          "-i",
          "input.webm",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          "output.mp4",
        ]
      );

      const data =
        await ffmpeg.readFile(
          "output.mp4"
        );

      await ffmpeg
        .deleteFile(
          "input.webm"
        )
        .catch(
          () => {}
        );

      await ffmpeg
        .deleteFile(
          "output.mp4"
        )
        .catch(
          () => {}
        );

      return new Blob(
        [data.buffer],
        {
          type:
            "video/mp4",
        }
      );
    };

  /* =======================================================
     VIDEO RECORDING
  ======================================================= */

  const startVideoRecording =
    async () => {
      const canvas =
        canvasRef.current;

      if (!canvas) {
        alert(
          "3D canvas is not ready."
        );

        return;
      }

      if (
        typeof MediaRecorder ===
        "undefined"
      ) {
        alert(
          "MediaRecorder is not supported in this browser."
        );

        return;
      }

      if (
        recorderRef.current
      ) {
        return;
      }

      const seconds =
        Math.max(
          1,
          Math.min(
            3600,
            Number(
              recordSeconds
            ) || 8
          )
        );

      recordingRef.current =
        true;

      setRecording(
        true
      );

      setRecordingStatus(
        "Preparing recording..."
      );

      await new Promise(
        (resolve) =>
          requestAnimationFrame(
            () =>
              requestAnimationFrame(
                resolve
              )
          )
      );

      try {
        const stream =
          canvas.captureStream(
            30
          );

        const mp4Types = [
          "video/mp4;codecs=avc1.42E01E",
          "video/mp4;codecs=avc1",
          "video/mp4",
        ];

        const webmTypes = [
          "video/webm;codecs=vp9",
          "video/webm;codecs=vp8",
          "video/webm",
        ];

        const nativeMP4 =
          mp4Types.find(
            (type) =>
              MediaRecorder.isTypeSupported(
                type
              )
          );

        const webm =
          webmTypes.find(
            (type) =>
              MediaRecorder.isTypeSupported(
                type
              )
          );

        const mimeType =
          nativeMP4 ||
          webm ||
          "";

        const recorder =
          new MediaRecorder(
            stream,
            mimeType
              ? {
                  mimeType,
                  videoBitsPerSecond:
                    10000000,
                }
              : undefined
          );

        const chunks =
          [];

        recorderRef.current =
          recorder;

        recorder.ondataavailable =
          (
            event
          ) => {
            if (
              event.data &&
              event.data.size >
                0
            ) {
              chunks.push(
                event.data
              );
            }
          };

        recorder.onerror =
          (
            event
          ) => {
            console.error(
              event
            );

            stream
              .getTracks()
              .forEach(
                (
                  track
                ) =>
                  track.stop()
              );

            recorderRef.current =
              null;

            recordingRef.current =
              false;

            setRecording(
              false
            );

            setRecordingStatus(
              "Recording failed."
            );
          };

        recorder.onstop =
          async () => {
            try {
              const raw =
                new Blob(
                  chunks,
                  {
                    type:
                      mimeType ||
                      "video/webm",
                  }
                );

              if (
                mimeType.startsWith(
                  "video/mp4"
                )
              ) {
                downloadBlob(
                  raw,
                  "animation-studio-video.mp4"
                );

                setRecordingStatus(
                  "MP4 video generated ✓"
                );
              } else {
                setRecordingStatus(
                  "Converting recording to MP4..."
                );

                const mp4 =
                  await convertWebMToMP4(
                    raw
                  );

                downloadBlob(
                  mp4,
                  "animation-studio-video.mp4"
                );

                setRecordingStatus(
                  "MP4 video generated ✓"
                );
              }
            } catch (
              error
            ) {
              console.error(
                "MP4 conversion failed:",
                error
              );

              const fallback =
                new Blob(
                  chunks,
                  {
                    type:
                      "video/webm",
                  }
                );

              downloadBlob(
                fallback,
                "animation-studio-video.webm"
              );

              setRecordingStatus(
                "MP4 conversion failed. WebM backup downloaded."
              );
            } finally {
              stream
                .getTracks()
                .forEach(
                  (
                    track
                  ) =>
                    track.stop()
                );

              recorderRef.current =
                null;

              recordingRef.current =
                false;

              setRecording(
                false
              );

              if (
                recorderTimerRef.current
              ) {
                clearTimeout(
                  recorderTimerRef.current
                );

                recorderTimerRef.current =
                  null;
              }
            }
          };

        recorder.start(
          250
        );

        setRecordingStatus(
          "Recording... current animation state, transforms and camera follow are preserved."
        );

        if (
          autoStop
        ) {
          recorderTimerRef.current =
            setTimeout(
              () => {
                if (
                  recorderRef.current
                    ?.state ===
                  "recording"
                ) {
                  recorderRef.current.stop();
                }
              },
              seconds *
                1000
            );
        }
      } catch (
        error
      ) {
        console.error(
          error
        );

        recordingRef.current =
          false;

        setRecording(
          false
        );

        recorderRef.current =
          null;

        setRecordingStatus(
          "Video recording failed."
        );
      }
    };

  const stopVideoRecording =
    () => {
      if (
        recorderTimerRef.current
      ) {
        clearTimeout(
          recorderTimerRef.current
        );

        recorderTimerRef.current =
          null;
      }

      if (
        recorderRef.current
          ?.state ===
        "recording"
      ) {
        setRecordingStatus(
          "Stopping & exporting MP4..."
        );

        recorderRef.current.stop();
      }
    };

  /* =======================================================
     EXPORT GLB
  ======================================================= */

  const exportScene =
    () => {
      if (
        !characters.length &&
        !sceneObjects.length
      ) {
        alert(
          "Nothing to export."
        );

        return;
      }

      try {
        const root =
          new THREE.Group();

        root.name =
          "AnimationStudioScene";

        const exported =
          [];

        characters.forEach(
          (
            character
          ) => {
            const clone =
              SkeletonUtils.clone(
                character.object
              );

            clone.name =
              character.object
                .name ||
              character.id;

            clone.position.copy(
              character.object
                .position
            );

            clone.rotation.copy(
              character.object
                .rotation
            );

            clone.scale.copy(
              character.object
                .scale
            );

            root.add(
              clone
            );

            exported.push(
              {
                original:
                  character,
                clone,
              }
            );
          }
        );

        sceneObjects.forEach(
          (
            object
          ) => {
            const clone =
              SkeletonUtils.clone(
                object
              );

            clone.name =
              object.name ||
              "Object";

            clone.position.copy(
              object.position
            );

            clone.rotation.copy(
              object.rotation
            );

            clone.scale.copy(
              object.scale
            );

            root.add(
              clone
            );
          }
        );

        root.updateMatrixWorld(
          true
        );

        const exportClips =
          [];

        exported.forEach(
          ({
            original,
            clone,
          }) => {
            const a =
              assignments[
                original.id
              ];

            if (
              !a?.animationId
            ) {
              return;
            }

            const animation =
              animations.find(
                (
                  item
                ) =>
                  item.id ===
                  a.animationId
              );

            if (
              !animation
            ) {
              return;
            }

            let clip =
              null;

            if (
              animation.manual
            ) {
              clip =
                animation
                  .clips?.[0]
                  ?.clip?.clone?.() ||
                animation
                  .clips?.[0]
                  ?.clip;
            } else {
              const source =
                animation
                  .clips?.[
                    Number.isInteger(
                      a.clipIndex
                    )
                      ? a.clipIndex
                      : 0
                  ]?.clip;

              if (!source) {
                return;
              }

              try {
                clip =
                  createRetargetedClip(
                    clone,
                    animation
                      .loaded
                      .object,
                    source
                  );
              } catch (
                error
              ) {
                console.warn(
                  error
                );

                return;
              }
            }

            if (!clip) {
              return;
            }

            const continuous =
              a.continuous ??
              a.loop ??
              true;

            const cycles =
              Math.max(
                1,
                Math.floor(
                  Number(
                    a.cycles
                  ) || 1
                )
              );

            const duration =
              continuous
                ? Math.max(
                    clip.duration,
                    Number(
                      a.timelineDuration
                    ) || 30
                  )
                : clip.duration *
                  cycles;

            if (
              clip.duration <
              duration
            ) {
              clip =
                extendClipForDuration(
                  clip,
                  duration
                );
            }

            clip.name =
              `${clone.name}_${
                clip.name ||
                "Animation"
              }`;

            exportClips.push(
              clip
            );
          }
        );

        new GLTFExporter().parse(
          root,
          (
            result
          ) => {
            downloadBlob(
              new Blob(
                [result],
                {
                  type:
                    "model/gltf-binary",
                }
              ),
              "animation-studio-scene.glb"
            );
          },
          (
            error
          ) => {
            console.error(
              error
            );

            alert(
              "GLB export failed."
            );
          },
          {
            binary:
              true,

            onlyVisible:
              true,

            trs:
              true,

            maxTextureSize:
              4096,

            animations:
              exportClips,
          }
        );
      } catch (
        error
      ) {
        console.error(
          error
        );

        alert(
          `Export failed.\n${
            error.message ||
            "Unknown error."
          }`
        );
      }
    };

  /* =======================================================
     NEW SCENE
  ======================================================= */

  const newScene =
    () => {
      historyRef.current = { past: [], future: [], limit: 100 };
      stopVideoRecording();

      characters.forEach(
        (
          character
        ) =>
          disposeObject(
            character.object
          )
      );

      sceneObjects.forEach(
        (
          object
        ) =>
          disposeObject(
            object
          )
      );

      setCharacters(
        []
      );

      setAnimations(
        []
      );

      setSceneObjects(
        []
      );

      setAssignments(
        {}
      );

      setProgressByCharacter(
        {}
      );

      setManualKeyframes(
        {}
      );

      setSelectedCharacterId(
        null
      );

      setSelectedAnimationId(
        null
      );

      setSelectedObject(
        null
      );

      setSelectedBoneName(
        ""
      );

      setManualTime(
        0
      );

      setEnvironment({
        type:
          "preset",
        name:
          "Day",
        color:
          "#79a9dc",
      });
    };

  /* =======================================================
     PANEL BUTTONS
  ======================================================= */

  const panelButtons = [
    [
      "characters",
      "🧍",
      "Characters",
    ],

    [
      "animations",
      "🎬",
      "Animations",
    ],

    [
      "manual",
      "🦴",
      "Rig Keyframes",
    ],

    [
      "objects",
      "🧊",
      "Objects",
    ],

    [
      "environment",
      "🌄",
      "Environment",
    ],
  ];

  /* =======================================================
     RENDER
  ======================================================= */

  return (
    <div
      className={
        fullscreen
          ? "app fullscreen"
          : "app"
      }
    >
      {/* ===================================================
          TOPBAR
      =================================================== */}

      <header className="topbar">
        <div className="logo">
          <div className="logo-icon">
            3D
          </div>

          <div>
            <strong>
              Animation Studio
            </strong>

            <small>
              Character Animation Editor
            </small>
          </div>
        </div>

        <div className="top-actions">
          <button
            onClick={
              newScene
            }
          >
            New
          </button>

           <button className="history-button" onClick={undo} title="Undo (Ctrl+Z)">↶ Undo</button>
           <button className="history-button" onClick={redo} title="Redo (Ctrl+Y)">↷ Redo</button>

          <button
            className={materialPreview ? "material-preview-top active" : "material-preview-top"}
            onClick={() => setMaterialPreview((value) => !value)}
            title="Toggle Blender-style material preview lighting"
          >
            {materialPreview ? "◉ Material Preview" : "○ Solid Preview"}
          </button>

          <button
            className="export-button"
            onClick={
              exportScene
            }
          >
            ⬇ Export GLB
          </button>

          {!recording ? (
            <button
              className="video-button"
              onClick={
                startVideoRecording
              }
            >
              ● Record Video
            </button>
          ) : (
            <button
              className="stop-video-button"
              onClick={
                stopVideoRecording
              }
            >
              ■ Stop & Export MP4
            </button>
          )}
        </div>

        <div className="top-right">
          <button
            className="icon-button"
            onClick={() =>
              setFullscreen(
                (value) =>
                  !value
              )
            }
          >
            ⛶
          </button>

          <button
            className="icon-button"
            onClick={() =>
              setResetCameraKey(
                (value) =>
                  value + 1
              )
            }
          >
            🎯
          </button>

          <label className="upload-button">
            + Characters

            <input
              hidden
              multiple
              type="file"
              accept=".glb,.gltf,.fbx"
              onChange={
                uploadCharacter
              }
            />
          </label>

          <label className="animation-upload-button">
            🎬 Animations

            <input
              hidden
              multiple
              type="file"
              accept=".fbx,.glb,.gltf"
              onChange={
                uploadAnimation
              }
            />
          </label>
        </div>
      </header>

      {/* ===================================================
          LEFT TOOLBAR
      =================================================== */}

      {!fullscreen && (
        <aside className="left-sidebar">
          {[
            [
              "translate",
              "↔",
              "Move",
            ],
            [
              "rotate",
              "⟳",
              "Rotate",
            ],
            [
              "scale",
              "⛶",
              "Scale",
            ],
          ].map(
            ([
              id,
              icon,
              label,
            ]) => (
              <button
                key={
                  id
                }
                className={
                  transformMode ===
                  id
                    ? "tool active"
                    : "tool"
                }
                onClick={() =>
                  setTransformMode(
                    id
                  )
                }
              >
                {
                  icon
                }

                <span>
                  {
                    label
                  }
                </span>
              </button>
            )
          )}

          <div className="sidebar-divider" />

          {panelButtons.map(
            ([
              id,
              icon,
              label,
            ]) => (
              <button
                key={
                  id
                }
                className={
                  activePanel ===
                  id
                    ? "nav-item active"
                    : "nav-item"
                }
                onClick={() =>
                  setActivePanel(
                    id
                  )
                }
              >
                {
                  icon
                }

                <span>
                  {
                    label
                  }
                </span>
              </button>
            )
          )}
        </aside>
      )}

      {/* ===================================================
          ASSET PANEL
      =================================================== */}

      {!fullscreen && (
        <aside className="asset-panel">
          {/* -------------------------------------------------
              CHARACTERS
          ------------------------------------------------- */}

          {activePanel ===
            "characters" && (
            <>
              <div className="panel-title">
                Characters (
                {
                  characters.length
                }
                )
              </div>

              <label className="big-upload">
                + Upload Multiple
                Characters

                <input
                  hidden
                  multiple
                  type="file"
                  accept=".glb,.gltf,.fbx"
                  onChange={
                    uploadCharacter
                  }
                />
              </label>

              {characters.map(
                (
                  character,
                  index
                ) => (
                  <div
                    key={
                      character.id
                    }
                    className={
                      selectedCharacterId ===
                      character.id
                        ? "character-card selected"
                        : "character-card"
                    }
                  >
                    <button
                      className="character-select"
                      onClick={() => {
                        setSelectedCharacterId(
                          character.id
                        );

                        setSelectedObject(
                          null
                        );

                        setSelectedBoneName(
                          ""
                        );
                      }}
                    >
                      <div className="character-preview-icon">
                        🧍
                      </div>

                      <div className="character-details">
                        <strong>
                          {
                            index +
                            1
                          }
                          .{" "}
                          {
                            character
                              .file
                              .name
                          }
                        </strong>

                        <small>
                          {character.rigged
                            ? `✓ Rigged • ${character.bones} bones`
                            : "⚠ No rig detected"}
                        </small>

                        <small>
                          {assignments[
                            character
                              .id
                          ]
                            ?.animationId
                            ? "🎬 Animation assigned"
                            : "No animation assigned"}
                        </small>
                      </div>
                    </button>

                    <div className="character-card-actions">
                      <button
                        onClick={() =>
                          togglePlay(
                            character.id
                          )
                        }
                      >
                        {assignments[
                          character
                            .id
                        ]
                          ?.playing
                          ? "⏸"
                          : "▶"}
                      </button>

                      <button
                        className="danger-mini"
                        onClick={() =>
                          deleteCharacter(
                            character.id
                          )
                        }
                      >
                        🗑
                      </button>
                    </div>
                  </div>
                )
              )}

              {selectedCharacter && (
                <div className="assign-box">
                  <div className="box-title">
                    Selected Character
                  </div>

                  <strong>
                    {
                      selectedCharacter
                        .object
                        .name
                    }
                  </strong>

                  <div className="rig-box good">
                    🧩 Rigify / Rig
                    Controls Available
                    <br />
                    {
                      selectedCharacter
                        .bones
                    }{" "}
                    bones detected
                  </div>

                  <div className="material-tools">
                    <div className="box-title">Material Preview</div>

                    <button
                      type="button"
                      className={materialPreview ? "material-preview-toggle active" : "material-preview-toggle"}
                      onClick={() => setMaterialPreview((value) => !value)}
                    >
                      {materialPreview ? "✓ Material Preview ON" : "○ Material Preview OFF"}
                    </button>

                    <label className="big-upload material-upload">
                      + Add Texture Images
                      <input
                        hidden
                        multiple
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp"
                        onChange={(event) =>
                          uploadCharacterTextures(
                            selectedCharacter.id,
                            event
                          )
                        }
                      />
                    </label>

                    <div className="material-hint">
                      {selectedCharacter.textureCount || 0} texture image(s) applied. Auto mode checks mesh/material names and the FBX original texture reference, then uses material order only when names give no useful match.
                    </div>

                    <div className="texture-smart-note">
                      ✓ Preserves FBX UV texture settings (flip, repeat, offset) when available. ✓ Corrects vertex-color tint when a user texture is applied.
                    </div>

                    {!!selectedCharacter.textureSlots?.length && (
                      <div className="texture-list">
                        {selectedCharacter.textureSlots.map((slot) => (
                          <div className="texture-item" key={slot.id}>
                            <img src={slot.url} alt="" />
                            <span title={slot.name}>{slot.name}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {!!selectedCharacter.textureSlots?.length && (
                      <div className="texture-mapping-panel">
                        <div className="box-title">Texture Mapping</div>
                        <div className="material-hint">
                          If automatic matching is wrong, select the exact image for each FBX material.
                          Filename match is not required.
                        </div>
                        <div className="texture-mapping-list">
                          {getMeshMaterials(selectedCharacter.object).map((target, targetIndex) => {
                            const assignment = (selectedCharacter.textureAssignments || []).find(
                              (item) => item.targetIndex === targetIndex
                            );
                            return (
                              <div className="texture-mapping-row" key={`${target.material.uuid}-${targetIndex}`}>
                                <div className="texture-target-name" title={`${target.mesh.name || "Mesh"} • ${target.material.name || "Material"}`}>
                                  <strong>{target.material.name || `Material ${target.materialIndex + 1}`}</strong>
                                  <span>{target.mesh.name || "Mesh"}</span>
                                </div>
                                <select
                                  value={assignment?.slotId || ""}
                                  onChange={(event) => {
                                    const value = event.target.value;
                                    if (value) {
                                      applyManualTextureToCharacter(selectedCharacter.id, targetIndex, value);
                                    } else {
                                      clearManualTextureFromCharacter(selectedCharacter.id, targetIndex);
                                    }
                                  }}
                                >
                                  <option value="">No texture / original</option>
                                  {selectedCharacter.textureSlots.map((slot) => (
                                    <option key={slot.id} value={slot.id}>
                                      {slot.name}{slot.type && slot.type !== "color" ? ` [${slot.type}]` : ""}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>


                  <div className="character-editor-actions">


                    <button type="button" className="secondary-action" onClick={duplicateSelectedCharacter}>📋 Duplicate Character</button>


                    <button type="button" className="delete-button" onClick={() => removeAnimationFromCharacter(selectedCharacter.id)}>✕ Remove Animation + Reset Pose</button>


                  </div>


                  <button
                    className="apply-large"
                    onClick={() =>
                      setActivePanel(
                        "manual"
                      )
                    }
                  >
                    🦴 Open Rig Controls
                  </button>
                </div>
              )}
            </>
          )}

          {/* -------------------------------------------------
              ANIMATIONS
          ------------------------------------------------- */}

          {activePanel ===
            "animations" && (
            <>
              <div className="panel-title">
                Animation Library (
                {
                  animations.length
                }
                )
              </div>

              <div className="animation-import-mode">
                <div className="box-title">
                  Import Mode
                </div>

                <select
                  value={animationImportMode}
                  onChange={(event) =>
                    setAnimationImportMode(
                      event.target.value
                    )
                  }
                  aria-label="Animation import mode"
                >
                  <option value="animationOnly">
                    🎬 Animation Only — choose character
                  </option>
                  <option value="characterAnimation">
                    🧍 Character + Animation — import both
                  </option>
                </select>

                <div className="material-hint">
                  Animation Only = upload motion and apply it to a selected rig.
                  Character + Animation = keep the character and animation from the uploaded file.
                </div>
              </div>

              <label className="big-upload">
                + Upload Animations

                <input
                  hidden
                  multiple
                  type="file"
                  accept=".fbx,.glb,.gltf"
                  onChange={
                    uploadAnimation
                  }
                />
              </label>

              {animations.map(
                (
                  animation,
                  index
                ) => (
                  <div
                    key={
                      animation.id
                    }
                    className={
                      selectedAnimationId ===
                      animation.id
                        ? "animation-card selected"
                        : "animation-card"
                    }
                  >
                    <button
                      className="animation-card-main"
                      onClick={() =>
                        setSelectedAnimationId(
                          animation.id
                        )
                      }
                    >
                      <div className="animation-icon">
                        {animation.manual
                          ? "🦴"
                          : "🎬"}
                      </div>

                      <div className="animation-info">
                        <strong>
                          {
                            index +
                            1
                          }
                          .{" "}
                          {
                            animation.name
                          }
                        </strong>

                        <small>
                          {animation.manual
                            ? "Manual Rig Animation"
                            : `${animation.clips.length} clip(s)`}
                        </small>
                      </div>
                    </button>

                    {animation.clips.map(
                      (
                        clip,
                        clipIndex
                      ) => (
                        <button
                          type="button"
                          className="clip-row"
                          key={
                            clipIndex
                          }
                          onClick={() => {
                            if (
                              selectedCharacterId
                            ) {
                              applyAnimationToCharacter(
                                selectedCharacterId,
                                animation.id,
                                clipIndex
                              );
                            }
                          }}
                        >
                          ▶{" "}
                          {
                            clip.name
                          }{" "}
                          •{" "}
                          {Number(
                            clip.duration
                          ).toFixed(
                            2
                          )}
                          s
                        </button>
                      )
                    )}
                  </div>
                )
              )}

              {animations.length >
                0 &&
                selectedCharacter && (
                  <div className="assign-box">
                    <div className="box-title">
                      Apply Animation
                    </div>

                    <label>
                      Animation

                      <select
                        value={
                          selectedAnimationId ||
                          ""
                        }
                        onChange={(
                          event
                        ) =>
                          setSelectedAnimationId(
                            event
                              .target
                              .value
                          )
                        }
                      >
                        <option value="">
                          Select animation
                        </option>

                        {animations.map(
                          (
                            animation
                          ) => (
                            <option
                              key={
                                animation.id
                              }
                              value={
                                animation.id
                              }
                            >
                              {
                                animation.name
                              }
                            </option>
                          )
                        )}
                      </select>
                    </label>

                    <button
                      className="apply-large"
                      onClick={
                        applySelectedAnimation
                      }
                    >
                      Apply to Selected
                      Character
                    </button>

                    {assignment && (
                      <>
                        <div className="play-buttons">
                          <button
                            onClick={() =>
                              togglePlay(
                                selectedCharacterId
                              )
                            }
                          >
                            {assignment.playing
                              ? "⏸ Pause"
                              : "▶ Play"}
                          </button>

                          <button
                            onClick={() =>
                              stopAnimation(
                                selectedCharacterId
                              )
                            }
                          >
                            ⏹ Stop
                          </button>
                        </div>

                        <div className="animation-duration-row">
                          <span>
                            Timeline
                          </span>

                          <span>
                            {formatTime(
                              progress.current
                            )}{" "}
                            /{" "}
                            {formatTime(
                              progress.duration
                            )}
                          </span>

                          <label>
                            Duration
                            <input
                              type="number"
                              min="1"
                              max="3600"
                              step="1"
                              value={
                                Math.max(
                                  1,
                                  Number(
                                    assignment.timelineDuration
                                  ) || 30
                                )
                              }
                              onChange={(event) => {
                                const value = clamp(
                                  event.target.value,
                                  1,
                                  3600
                                );

                                updateAssignment(
                                  selectedCharacterId,
                                  {
                                    timelineDuration:
                                      value,
                                    seekTime:
                                      Math.min(
                                        Number(
                                          assignment.seekTime
                                        ) || 0,
                                        value
                                      ),
                                  }
                                );
                              }}
                            />
                            s
                          </label>
                        </div>

                        <PlaybackModeButtons
                          continuous={
                            assignment.continuous ??
                            assignment.loop ??
                            true
                          }
                          onChange={(
                            value
                          ) =>
                            setPlaybackMode(
                              selectedCharacterId,
                              value
                            )
                          }
                        />

                        <label className="checkbox">
                          <input
                            type="checkbox"
                            checked={
                              assignment.rootMotion ??
                              true
                            }
                            onChange={(
                              event
                            ) =>
                              updateAssignment(
                                selectedCharacterId,
                                {
                                  rootMotion:
                                    event
                                      .target
                                      .checked,
                                }
                              )
                            }
                          />

                          Root Motion
                        </label>

                        <div className="speed">
                          <span>
                            Speed
                          </span>

                          <input
                            type="range"
                            min="0.1"
                            max="3"
                            step="0.1"
                            value={
                              assignment.speed ||
                              1
                            }
                            onChange={(
                              event
                            ) =>
                              updateAssignment(
                                selectedCharacterId,
                                {
                                  speed:
                                    Number(
                                      event
                                        .target
                                        .value
                                    ),
                                }
                              )
                            }
                          />

                          <strong>
                            {Number(
                              assignment.speed ||
                                1
                            ).toFixed(
                              1
                            )}
                            x
                          </strong>
                        </div>
                      </>
                    )}
                  </div>
                )}

              <div className="record-box">
                <strong>
                  Video Recording
                </strong>

                <input
                  type="number"
                  min="1"
                  max="3600"
                  value={
                    recordSeconds
                  }
                  onChange={(
                    event
                  ) =>
                    setRecordSeconds(
                      event
                        .target
                        .value
                    )
                  }
                />

                <span>
                  seconds
                </span>

                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={
                      autoStop
                    }
                    onChange={(
                      event
                    ) =>
                      setAutoStop(
                        event
                          .target
                          .checked
                      )
                    }
                  />

                  Auto stop after
                  duration
                </label>

                <label className="checkbox camera-follow-checkbox">
                  <input
                    type="checkbox"
                    checked={cameraFollowRecording}
                    onChange={(event) =>
                      setCameraFollowRecording(
                        event.target.checked
                      )
                    }
                  />

                  Follow selected character/object with camera
                </label>

                {cameraFollowRecording && (
                  <label className="camera-follow-direction">
                    <span>
                      Camera follow direction
                    </span>
                    <select
                      value={cameraFollowSide}
                      onChange={(event) =>
                        setCameraFollowSide(event.target.value)
                      }
                    >
                      <option value="back">Back — behind character/object</option>
                      <option value="front">Front — face character/object</option>
                      <option value="left">Left side</option>
                      <option value="right">Right side</option>
                    </select>
                  </label>
                )}

                {!recording ? (
                  <button
                    className="video-panel-button"
                    onClick={
                      startVideoRecording
                    }
                  >
                    🎥 Record & Export
                    MP4
                  </button>
                ) : (
                  <button
                    className="stop-video-button video-panel-button"
                    onClick={
                      stopVideoRecording
                    }
                  >
                    ■ Stop & Export MP4
                  </button>
                )}

                <p className="small-note">
                  Auto Stop OFF =
                  manually press
                  Stop.
                </p>

                {!ffmpegLoaded && (
                  <button
                    className="secondary-action"
                    onClick={
                      loadFFmpeg
                    }
                  >
                    Load MP4 Converter
                  </button>
                )}

                {ffmpegProgress >
                  0 &&
                  ffmpegProgress <
                    1 && (
                    <small>
                      MP4 conversion:{" "}
                      {Math.round(
                        ffmpegProgress *
                          100
                      )}
                      %
                    </small>
                  )}
              </div>
            </>
          )}

          {/* -------------------------------------------------
              MANUAL RIG
          ------------------------------------------------- */}

          {activePanel ===
            "manual" && (
            <>
              <div className="panel-title">
                Rigify / Rig Controls
              </div>

              {!selectedCharacter ? (
                <div className="empty-panel">
                  <div>
                    🦴
                  </div>

                  <h3>
                    No Character
                  </h3>

                  <p>
                    Select a character
                    first.
                  </p>
                </div>
              ) : (
                <>
                  <div className="assign-box">
                    <div className="box-title">
                      Rig Status
                    </div>

                    <div className="rig-box good">
                      ✓ Rig Detected
                      <br />
                      Bones:{" "}
                      {
                        selectedCharacter
                          .bones
                      }
                    </div>

                    <div className="rig-mode-badge">
                      POSE MODE
                    </div>

                    <label>
                      Current Bone

                      <select
                        value={
                          selectedBoneName
                        }
                        onChange={(
                          event
                        ) =>
                          setSelectedBoneName(
                            event
                              .target
                              .value
                          )
                        }
                      >
                        <option value="">
                          🧍 Whole
                          Character
                        </option>

                        {getManualBones(
                          selectedCharacter.object
                        ).map(
                          (
                            bone
                          ) => (
                            <option
                              key={
                                bone.uuid
                              }
                              value={
                                bone.name
                              }
                            >
                              {
                                bone.name
                              }
                            </option>
                          )
                        )}
                      </select>
                    </label>

                    <button
                      className="secondary-action"
                      onClick={() =>
                        setSelectedBoneName(
                          ""
                        )
                      }
                    >
                      🧍 Select Whole
                      Character
                    </button>
                  </div>

                  <RigTree
                    character={
                      selectedCharacter.object
                    }
                    selectedBoneName={
                      selectedBoneName
                    }
                    onBoneSelect={(
                      name
                    ) => {
                      setSelectedBoneName(
                        name
                      );
                    }}
                  />

                  <div className="assign-box">
                    <div className="box-title">
                      Keyframe
                      Controls
                    </div>

                    <label>
                      Current Time
                      (seconds)

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={
                          manualTime
                        }
                        onChange={(
                          event
                        ) =>
                          changeManualTime(
                            Number(
                              event
                                .target
                                .value
                            ) || 0
                          )
                        }
                      />
                    </label>

                    <label>
                      Manual Timeline
                      Duration

                      <input
                        type="number"
                        min="1"
                        max="3600"
                        step="0.1"
                        value={
                          manualDuration
                        }
                        onChange={(
                          event
                        ) =>
                          setManualDuration(
                            Math.max(
                              1,
                              Number(
                                event
                                  .target
                                  .value
                              ) || 1
                            )
                          )
                        }
                      />
                    </label>

                    <div className="play-buttons">
                      <button
                        onClick={
                          addOrUpdateManualKeyframe
                        }
                      >
                        ◆ Add / Update
                        Keyframe
                      </button>

                      <button
                        onClick={
                          clearManualKeyframes
                        }
                      >
                        Clear Keys
                      </button>
                    </div>

                    <p className="small-note">
                      Same frame lo
                      multiple parts
                      change cheyyachu.
                      Example: Time 1.0 lo
                      left leg + right
                      hand + spine
                      change chesi single
                      keyframe add
                      cheyyandi.
                    </p>
                  </div>

                  {/* VISUAL TIMELINE */}

                  <ManualTimeline
                    character={
                      selectedCharacter.object
                    }
                    keyframes={
                      currentManualFrames
                    }
                    currentTime={
                      manualTime
                    }
                    duration={
                      manualDuration
                    }
                    selectedBoneName={
                      selectedBoneName
                    }
                    onTimeChange={
                      changeManualTime
                    }
                    onRestore={
                      restoreKeyframe
                    }
                    onDelete={
                      deleteManualKeyframe
                    }
                  />

                  <div className="assign-box">
                    <div className="box-title">
                      Create Animation
                    </div>

                    <label>
                      Animation Name

                      <input
                        type="text"
                        value={
                          manualName
                        }
                        onChange={(
                          event
                        ) =>
                          setManualName(
                            event
                              .target
                              .value
                          )
                        }
                      />
                    </label>

                    <button
                      className="apply-large"
                      onClick={
                        createManualAnimation
                      }
                    >
                      💾 Create Manual
                      Animation
                    </button>
                  </div>
                </>
              )}
            </>
          )}

          {/* -------------------------------------------------
              OBJECTS
          ------------------------------------------------- */}

          {activePanel ===
            "objects" && (
            <>
              <div className="panel-title">
                Objects & Props (
                {
                  sceneObjects.length
                }
                )
              </div>

              <label className="big-upload">
                📦 Add FBX / GLB /
                GLTF

                <input
                  hidden
                  multiple
                  type="file"
                  accept=".fbx,.glb,.gltf"
                  onChange={
                    uploadObject
                  }
                />
              </label>

              <label className="big-upload video-upload">
                🎬 Add Green-Screen Video (MP4 / WebM)
                <input hidden multiple type="file" accept="video/mp4,video/webm,video/ogg,.mp4,.webm,.ogg,.ogv,.mov" onChange={uploadVideo} />
              </label>

              <div className="object-buttons">
                <button
                  onClick={() =>
                    addPrimitive(
                      "cube"
                    )
                  }
                >
                  🧊 Cube
                </button>

                <button
                  onClick={() =>
                    addPrimitive(
                      "sphere"
                    )
                  }
                >
                  ⚪ Sphere
                </button>

                <button
                  onClick={() =>
                    addPrimitive(
                      "cylinder"
                    )
                  }
                >
                  🟣 Cylinder
                </button>

                <button
                  onClick={() =>
                    addPrimitive(
                      "plane"
                    )
                  }
                >
                  ▰ Ground
                </button>
              </div>

              <div className="object-list">
                {sceneObjects.map(
                  (
                    object
                  ) => (
                    <button
                      key={
                        object.uuid
                      }
                      className={
                        selectedObject ===
                        object
                          ? "object-item selected"
                          : "object-item"
                      }
                      onClick={() => {
                        setSelectedObject(
                          object
                        );

                        setSelectedCharacterId(
                          null
                        );

                        setSelectedBoneName(
                          ""
                        );
                      }}
                    >
                      📦{" "}
                      {
                        object.name
                      }
                    </button>
                  )
                )}
              </div>

              {selectedObject && (
                <div className="object-actions">
                  <button
                    onClick={
                      duplicateSelected
                    }
                  >
                    📋 Duplicate
                  </button>

                  <button
                    className="delete-button"
                    onClick={
                      deleteSelected
                    }
                  >
                    🗑 Delete
                  </button>
                </div>
              )}
            </>
          )}

          {/* -------------------------------------------------
              ENVIRONMENT
          ------------------------------------------------- */}

          {activePanel ===
            "environment" && (
            <>
              <div className="panel-title">
                Environment
              </div>

              <div className="environment-current">
                Current:

                <strong>
                  {
                    environment.name
                  }
                </strong>
              </div>

              <div className="environment-grid">
                {[
                  "Day",
                  "Sunset",
                  "Night",
                  "Studio",
                  "Green",
                  "Desert",
                ].map(
                  (
                    name
                  ) => (
                    <button
                      key={
                        name
                      }
                      onClick={() =>
                        setPreset(
                          name
                        )
                      }
                    >
                      {
                        name
                      }
                    </button>
                  )
                )}
              </div>

              <div className="environment-section">
                <h3>
                  Sky
                </h3>

                <button
                  className="environment-wide"
                  onClick={() =>
                    setEnvironment(
                      {
                        type:
                          "sky",
                        name:
                          "Blue Sky",
                      }
                    )
                  }
                >
                  🌤️ Blue Sky
                </button>

                <button
                  className="environment-wide"
                  onClick={() =>
                    setEnvironment(
                      {
                        type:
                          "sunset",
                        name:
                          "Sunset Sky",
                      }
                    )
                  }
                >
                  🌇 Sunset Sky
                </button>

                <button
                  className="environment-wide"
                  onClick={() =>
                    setEnvironment(
                      {
                        type:
                          "cloudy",
                        name:
                          "Cloudy Sky",
                      }
                    )
                  }
                >
                  ☁️ Cloudy Sky
                </button>
              </div>

              <div className="environment-section">
                <h3>
                  Background
                </h3>

                <label className="big-upload">
                  🖼 Upload Image

                  <input
                    hidden
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    onChange={
                      uploadEnvironmentImage
                    }
                  />
                </label>
              </div>

              <div className="environment-section">
                <h3>
                  HDR
                </h3>

                <label className="big-upload">
                  ✨ Upload HDR

                  <input
                    hidden
                    type="file"
                    accept=".hdr"
                    onChange={
                      uploadHDR
                    }
                  />
                </label>
              </div>
            </>
          )}
        </aside>
      )}

      {/* ===================================================
          VIEWPORT
      =================================================== */}

      <main
        className={
          fullscreen
            ? "viewport fullscreen-viewport"
            : "viewport"
        }
      >
        <Canvas
          shadows
          dpr={[
            1,
            2,
          ]}
          camera={{
            position: [
              7,
              4.5,
              7,
            ],
            fov: 45,
            near:
              0.01,
            far:
              2000,
          }}
          gl={{
            antialias:
              true,
            preserveDrawingBuffer:
              true,
            toneMapping:
              THREE.ACESFilmicToneMapping,
            toneMappingExposure:
              1.05,
          }}
          onCreated={({
            gl,
          }) => {
            canvasRef.current =
              gl.domElement;
          }}
          onPointerMissed={() => {
            if (
              recordingRef.current
            ) {
              return;
            }

            setSelectedCharacterId(
              null
            );

            setSelectedObject(
              null
            );

            setSelectedBoneName(
              ""
            );
          }}
        >
          <RecordingRenderPass
            recording={recording}
          />

          <color
            attach="background"
            args={[
              "#15171c",
            ]}
          />

          <ambientLight
            intensity={
              materialPreview ? 0.45 : 1.2
            }
          />

          <MaterialPreviewLighting
            enabled={materialPreview}
          />

          <directionalLight
            position={[
              5,
              10,
              5,
            ]}
            intensity={
              2.5
            }
            castShadow
            shadow-mapSize-width={
              2048
            }
            shadow-mapSize-height={
              2048
            }
          />

          <directionalLight
            position={[
              -5,
              6,
              -5,
            ]}
            intensity={
              0.8
            }
          />

          <SceneEnvironment
            environment={
              environment
            }
          />

          <SkyEnvironment
            type={
              environment.type
            }
          />

          <Grid
            args={[
              40,
              40,
            ]}
            cellSize={1}
            sectionSize={5}
            fadeDistance={
              50
            }
            infiniteGrid
          />

          {/* CHARACTERS */}

          {characters.map(
            (
              character
            ) => {
              const a =
                assignments[
                  character.id
                ];

              const anim =
                animations.find(
                  (
                    item
                  ) =>
                    item.id ===
                    a?.animationId
                );

              return (
                <React.Fragment
                  key={
                    character.id
                  }
                >
                  <primitive
                    object={
                      character.object
                    }
                    onClick={(
                      event
                    ) => {
                      event.stopPropagation();

                      setSelectedCharacterId(
                        character.id
                      );

                      setSelectedObject(
                        null
                      );

                      /*
                        Select the exact rig part nearest to
                        the clicked body location. If a rig
                        bone cannot be resolved, fall back to
                        whole-character selection.
                      */
                      const hitPoint =
                        event.point?.clone?.();

                      const clickedBone =
                        findNearestBoneFromHit(
                          character.object,
                          hitPoint
                        );

                      setSelectedBoneName(
                        clickedBone?.name || ""
                      );
                    }}
                  />

                  {a &&
                    anim && (
                      <CharacterAnimationRuntime
                        key={`${character.id}-${a.applyToken || a.animationId}`}
                        character={
                          character.object
                        }
                        assignment={
                          a
                        }
                        animation={
                          anim
                        }
                        transformSignal={
                          transformVersion
                        }
                        onProgress={(
                          value
                        ) => {
                          setProgressByCharacter(
                            (
                              old
                            ) => ({
                              ...old,
                              [character.id]:
                                value,
                            })
                          );
                        }}
                        onFinished={() =>
                          updateAssignment(
                            character.id,
                            {
                              playing:
                                false,
                            }
                          )
                        }
                      />
                    )}
                </React.Fragment>
              );
            }
          )}

          {/* OBJECTS */}

          {sceneObjects.map(
            (
              object
            ) => (
              <React.Fragment key={object.uuid}>
                {object.userData?.isVideo && (
                  <GreenScreenVideo
                    object={object}
                    onSelect={(videoObject) => {
                      setSelectedObject(videoObject);
                      setSelectedCharacterId(null);
                      setSelectedBoneName("");
                    }}
                  />
                )}
                <primitive
                key={
                  object.uuid
                }
                object={
                  object
                }
                onClick={(
                  event
                ) => {
                  event.stopPropagation();

                  setSelectedObject(
                    object
                  );

                  setSelectedCharacterId(
                    null
                  );

                  setSelectedBoneName(
                    ""
                  );
                }}
              />
              </React.Fragment>
            )
          )}

          <CameraController
            target={
              characters[0]
                ?.object ||
              null
            }
            resetKey={
              resetCameraKey
            }
          />

          <CameraFollowController
            target={
              selectedCharacter
                ? selectedCharacter.object
                : selectedObject
            }
            enabled={
              recording &&
              cameraFollowRecording &&
              Boolean(
                selectedCharacter ||
                selectedObject
              )
            }
            followSide={cameraFollowSide}
          />

          <TransformSystem
            object={
              selectedCharacter
                ? selectedCharacter.object
                : selectedObject
            }
            bone={
              selectedBone
            }
            mode={
              transformMode
            }
            /*
              TransformControls are editor-only. They must never be drawn
              into the canvas while MediaRecorder is capturing, otherwise
              the arrows/gizmo become part of the exported video.
            */
            hidden={
              recording
            }
            onChanged={
              notifyTransform
            }
            onTransformStart={pushHistory}
            onTransformEnd={notifyTransform}
          />
        </Canvas>

        {/* VIEWPORT HEADER */}

        <div className="viewport-header">
          <span>
            Perspective
          </span>

          <span>
            •
          </span>

          <span>
            {
              characters.length
            }{" "}
            Character
            {characters.length !==
            1
              ? "s"
              : ""}
          </span>

          <span>
            •
          </span>

          <span>
            {
              sceneObjects.length
            }{" "}
            Object
            {sceneObjects.length !==
            1
              ? "s"
              : ""}
          </span>

          <span>
            •
          </span>

          <span>
            {
              environment.name
            }
          </span>
        </div>

        {recording && cameraFollowRecording && (
          <div className="recording-camera-controls">
            <div className="recording-camera-title">📹 Camera Direction</div>
            <div className="recording-camera-buttons">
              {[
                ["front", "Front"],
                ["back", "Back"],
                ["left", "Left"],
                ["right", "Right"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={
                    cameraFollowSide === value
                      ? "recording-camera-button active"
                      : "recording-camera-button"
                  }
                  onClick={() => setCameraFollowSide(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="recording-camera-hint">
              🖱 Drag to rotate • Wheel to zoom • Right-drag to pan
            </div>
          </div>
        )}

        <div className="viewport-help">
          {recording ? (
            <>
              <span>
                🔴 Recording
              </span>

              <span>
                Zoom
              </span>

              <span>
                Rotate
              </span>

              <span>
                Pan
              </span>
            </>
          ) : (
            <>
              <span>
                🖱 Orbit
              </span>

              <span>
                Wheel Zoom
              </span>

              <span>
                Right Drag
              </span>

              <span>
                Rig Controls
              </span>
            </>
          )}
        </div>

        {!characters.length && (
          <div className="welcome">
            <div className="welcome-icon">
              🎬
            </div>

            <h1>
              3D Animation Studio
            </h1>

            <p>
              Upload character,
              animation and
              objects to start.
            </p>

            <div className="welcome-buttons">
              <label className="welcome-button">
                Upload Character

                <input
                  hidden
                  multiple
                  type="file"
                  accept=".glb,.gltf,.fbx"
                  onChange={
                    uploadCharacter
                  }
                />
              </label>

              <label className="welcome-button secondary">
                Upload Animation

                <input
                  hidden
                  multiple
                  type="file"
                  accept=".fbx,.glb,.gltf"
                  onChange={
                    uploadAnimation
                  }
                />
              </label>
            </div>
          </div>
        )}

        {recordingStatus && (
          <div className="video-status">
            {
              recordingStatus
            }
          </div>
        )}

        {/* NORMAL ANIMATION BAR */}

        {selectedCharacter &&
          assignment && (
            <div className="bottom-animation">
              <div className="bottom-name">
                <span>
                  🎬
                </span>

                <div>
                  <strong>
                    {
                      animations.find(
                        (
                          animation
                        ) =>
                          animation.id ===
                          assignment.animationId
                      )
                        ?.name ||
                      "Animation"
                    }
                  </strong>

                  <small>
                    {
                      selectedCharacter
                        .object
                        .name
                    }
                  </small>
                </div>
              </div>

              <button
                onClick={() =>
                  togglePlay(
                    selectedCharacter.id
                  )
                }
              >
                {assignment.playing
                  ? "⏸"
                  : "▶"}
              </button>

              <button
                onClick={() =>
                  stopAnimation(
                    selectedCharacter.id
                  )
                }
              >
                ⏹
              </button>

              <div className="bottom-progress">
                <input
                  className="bottom-timeline-range"
                  type="range"
                  min="0"
                  max={Math.max(
                    0.01,
                    progress.duration || 0.01
                  )}
                  step="0.01"
                  value={Math.min(
                    Number(progress.current) || 0,
                    Math.max(
                      0.01,
                      progress.duration || 0.01
                    )
                  )}
                  onChange={(event) =>
                    updateAssignment(
                      selectedCharacter.id,
                      {
                        playing: false,
                        seekTime: Number(
                          event.target.value
                        ),
                      }
                    )
                  }
                  aria-label="Animation timeline"
                />
              </div>

              <label className="bottom-duration">
                <span>Duration</span>
                <input
                  type="number"
                  min="1"
                  max="3600"
                  step="1"
                  value={Math.max(
                    1,
                    Number(
                      assignment.timelineDuration
                    ) || 30
                  )}
                  onChange={(event) => {
                    const value = clamp(
                      event.target.value,
                      1,
                      3600
                    );

                    updateAssignment(
                      selectedCharacter.id,
                      {
                        timelineDuration: value,
                        seekTime: Math.min(
                          Number(
                            assignment.seekTime
                          ) || 0,
                          value
                        ),
                      }
                    );
                  }}
                  aria-label="Timeline duration in seconds"
                />
                <span>s</span>
              </label>

              <span className="bottom-time">
                {formatTime(
                  progress.current
                )}{" "}
                /{" "}
                {formatTime(
                  progress.duration
                )}
              </span>
            </div>
          )}

        {/* MANUAL TIMELINE BOTTOM DOCK */}

        {activePanel ===
          "manual" &&
          selectedCharacter && (
            <div className="manual-bottom-dock">
              <ManualTimeline
                character={
                  selectedCharacter.object
                }
                keyframes={
                  currentManualFrames
                }
                currentTime={
                  manualTime
                }
                duration={
                  manualDuration
                }
                selectedBoneName={
                  selectedBoneName
                }
                onTimeChange={
                  changeManualTime
                }
                onRestore={
                  restoreKeyframe
                }
                onDelete={
                  deleteManualKeyframe
                }
                onMoveKeyframe={
                  moveManualKeyframe
                }
                timelineWidth={timelineWidth}
                onWidthChange={setTimelineWidth}
              />
            </div>
          )}
      </main>

      {/* ===================================================
          INSPECTOR
      =================================================== */}

      {!fullscreen && (
        <aside
          className="inspector"
          key={
            transformVersion
          }
        >
          <div className="panel-title">
            Inspector
          </div>

          {!selectedTransformObject ? (
            <div className="empty-panel">
              <div>
                🎯
              </div>

              <h3>
                Nothing Selected
              </h3>

              <p>
                Select character,
                bone or object.
              </p>
            </div>
          ) : (
            <>
              <div className="inspector-object">
                <span>
                  {selectedBone
                    ? "🦴"
                    : selectedCharacter
                    ? "🧍"
                    : "📦"}
                </span>

                <div>
                  <strong>
                    {selectedBone
                      ? selectedBone.name
                      : selectedTransformObject.name}
                  </strong>

                  <small>
                    {selectedBone
                      ? "Rig Bone"
                      : selectedCharacter
                      ? "Character"
                      : "Scene Object"}
                  </small>
                </div>
              </div>

              <VectorEditor
                title="Position"
                object={
                  selectedTransformObject
                }
                type="position"
                onChange={
                  notifyTransform
                }
              />

              <div className="inspector-section">
                <h3>
                  Rotation (degrees)
                </h3>

                <div className="vector-grid">
                  {[
                    "x",
                    "y",
                    "z",
                  ].map(
                    (
                      axis
                    ) => (
                      <React.Fragment
                        key={
                          axis
                        }
                      >
                        <label>
                          {
                            axis.toUpperCase()
                          }
                        </label>

                        <input
                          type="number"
                          step="1"
                          value={THREE.MathUtils
                            .radToDeg(
                              selectedTransformObject
                                .rotation[
                                axis
                              ]
                            )
                            .toFixed(
                              1
                            )}
                          onChange={(
                            event
                          ) => {
                            const value =
                              Number(
                                event
                                  .target
                                  .value
                              );

                            if (
                              !Number.isFinite(
                                value
                              )
                            ) {
                              return;
                            }

                            selectedTransformObject.rotation[
                              axis
                            ] =
                              THREE.MathUtils.degToRad(
                                value
                              );

                            selectedTransformObject.updateMatrixWorld(
                              true
                            );

                            notifyTransform();
                          }}
                        />
                      </React.Fragment>
                    )
                  )}
                </div>
              </div>

              <VectorEditor
                title="Scale"
                object={
                  selectedTransformObject
                }
                type="scale"
                onChange={
                  notifyTransform
                }
              />

              {selectedCharacter && (
                <div className="inspector-section">
                  <h3>
                    Rig
                  </h3>

                  <div className="rig-box good">
                    ✓ Rig detected
                    <br />
                    {
                      selectedCharacter
                        .bones
                    }{" "}
                    bones
                  </div>

                  <button
                    className="secondary-action"
                    onClick={() =>
                      setActivePanel(
                        "manual"
                      )
                    }
                  >
                    🦴 Rigify / Pose
                    Mode
                  </button>

                  <select
                    className="full-select"
                    value={
                      selectedBoneName
                    }
                    onChange={(
                      event
                    ) =>
                      setSelectedBoneName(
                        event
                          .target
                          .value
                      )
                    }
                  >
                    <option value="">
                      🧍 Whole Character
                    </option>

                    {getManualBones(
                      selectedCharacter.object
                    ).map(
                      (
                        bone
                      ) => (
                        <option
                          key={
                            bone.uuid
                          }
                          value={
                            bone.name
                          }
                        >
                          {
                            bone.name
                          }
                        </option>
                      )
                    )}
                  </select>
                </div>
              )}

              {selectedCharacter && (
                <div className="inspector-section">
                  <h3>
                    Current Animation
                  </h3>

                  <select
                    className="full-select"
                    value={
                      assignment
                        ?.animationId ||
                      ""
                    }
                    onChange={(
                      event
                    ) => {
                      if (
                        event.target
                          .value
                      ) {
                        applyAnimationToCharacter(
                          selectedCharacter.id,
                          event.target
                            .value,
                          0
                        );
                      }
                    }}
                  >
                    <option value="">
                      No animation
                    </option>

                    {animations.map(
                      (
                        animation
                      ) => (
                        <option
                          key={
                            animation.id
                          }
                          value={
                            animation.id
                          }
                        >
                          {
                            animation.name
                          }
                        </option>
                      )
                    )}
                  </select>
                </div>
              )}

              {selectedObject?.userData?.isVideo && (
                <div className="inspector-section video-inspector">
                  <h3>Video Overlay</h3>
                  <div className="video-meta-line">🎬 {selectedObject.userData.videoFileName || selectedObject.name}</div>
                  <label className="checkbox"><input type="checkbox" checked={selectedObject.userData.greenScreen !== false} onChange={(event)=>{pushHistory();selectedObject.userData.greenScreen=event.target.checked;setTransformVersion(v=>v+1);}} /> Green-screen removal</label>
                  <label className="checkbox"><input type="checkbox" checked={selectedObject.userData.videoLoop !== false} onChange={(event)=>{pushHistory();selectedObject.userData.videoLoop=event.target.checked;setTransformVersion(v=>v+1);}} /> Loop video</label>

                  <div className="video-control-row">
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
                        selectedObject.userData.videoPlaying =
                          !(
                            selectedObject.userData.videoPlaying !==
                            false
                          );
                        setTransformVersion((v) => v + 1);
                      }}
                    >
                      {selectedObject.userData.videoPlaying !== false
                        ? "⏸ Pause Video"
                        : "▶ Play Video"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
                        selectedObject.userData.videoPlaying = false;
                        selectedObject.userData.videoStopToken =
                          Number(
                            selectedObject.userData.videoStopToken || 0
                          ) + 1;
                        setTransformVersion((v) => v + 1);
                      }}
                    >
                      ⏹ Stop
                    </button>
                  </div>

                  <div className="video-help">Use Move / Rotate / Scale to change video position, direction and size. These controls remain available while recording.</div>
                </div>
              )}

              {assignment?.animationId && selectedCharacter && (
                <button type="button" className="delete-button inspector-delete" onClick={() => removeAnimationFromCharacter(selectedCharacter.id)}>
                  ✕ Remove Animation / Reset Pose
                </button>
              )}

              <button
                className="reset-transform"
                onClick={() => {
                  pushHistory();
                  selectedTransformObject.position.set(
                    0,
                    0,
                    selectedCharacter
                      ? 0
                      : 0
                  );

                  selectedTransformObject.rotation.set(
                    0,
                    0,
                    0
                  );

                  selectedTransformObject.scale.set(
                    1,
                    1,
                    1
                  );

                  selectedTransformObject.updateMatrixWorld(
                    true
                  );

                  notifyTransform();
                }}
              >
                Reset Transform
              </button>

              {selectedCharacter ? (
                <button
                  className="delete-button inspector-delete"
                  onClick={() =>
                    deleteCharacter(
                      selectedCharacter.id
                    )
                  }
                >
                  🗑 Delete Character
                </button>
              ) : (
                <button
                  className="delete-button inspector-delete"
                  onClick={
                    deleteSelected
                  }a
                >
                  🗑 Delete Object
                </button>
              )}
            </>
          )}
        </aside>
      )}
    </div>
  );
}