import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export default function AnimationController({
  model,
  animationFile,
  playing,
  loop,
  speed,
}) {
  const mixerRef = useRef(null);
  const actionRef = useRef(null);
  const clockRef = useRef(new THREE.Clock());

  useEffect(() => {
    if (!model || !animationFile) return;

    const loader = new GLTFLoader();

    loader.load(
      animationFile,
      (gltf) => {
        if (!gltf.animations || gltf.animations.length === 0) {
          console.warn(
            "No animation found:",
            animationFile
          );
          return;
        }

        if (mixerRef.current) {
          mixerRef.current.stopAllAction();
        }

        const mixer =
          new THREE.AnimationMixer(model);

        mixerRef.current = mixer;

        const clip =
          gltf.animations[0];

        const action =
          mixer.clipAction(clip);

        action.setLoop(
          loop
            ? THREE.LoopRepeat
            : THREE.LoopOnce,
          loop ? Infinity : 1
        );

        action.timeScale = speed;

        actionRef.current = action;

        if (playing) {
          action.play();
        }
      },

      undefined,

      (error) => {
        console.error(
          "Animation loading error:",
          error
        );
      }
    );

    return () => {
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
      }
    };
  }, [
    model,
    animationFile,
    loop,
    speed,
  ]);

  useEffect(() => {
    const animate = () => {
      requestAnimationFrame(animate);

      const delta =
        clockRef.current.getDelta();

      if (
        mixerRef.current &&
        playing
      ) {
        mixerRef.current.update(delta);
      }
    };

    animate();

    return () => {};
  }, [playing]);

  useEffect(() => {
    if (!actionRef.current) return;

    actionRef.current.timeScale =
      speed;

  }, [speed]);

  useEffect(() => {
    if (!actionRef.current) return;

    if (playing) {
      actionRef.current.play();
    } else {
      actionRef.current.paused = true;
    }

  }, [playing]);

  return null;
}