const animations = [
  {
    name: "Idle",
    icon: "🧍",
    file: "/animations/idle.glb",
  },
  {
    name: "Walk",
    icon: "🚶",
    file: "/animations/walk.glb",
  },
  {
    name: "Run",
    icon: "🏃",
    file: "/animations/run.glb",
  },
  {
    name: "Jump",
    icon: "🦘",
    file: "/animations/jump.glb",
  },
  {
    name: "Wave",
    icon: "👋",
    file: "/animations/wave.glb",
  },
];

export default function AnimationLibrary({
  onSelect,
  activeAnimation,
}) {
  return (
    <div className="animation-library">

      {animations.map((animation) => (
        <div
          key={animation.name}
          className={
            activeAnimation ===
            animation.file
              ? "animation-item active"
              : "animation-item"
          }
        >

          <div className="animation-icon">
            {animation.icon}
          </div>

          <div className="animation-name">
            {animation.name}
          </div>

          <button
            onClick={() =>
              onSelect(animation)
            }
          >
            Apply
          </button>

        </div>
      ))}

    </div>
  );
}