# 🎬 3D Animation Studio

A browser-based 3D Animation Studio for importing characters, creating animations, editing motion, working with 3D scenes, and recording animated videos.

Built with React, Three.js, and React Three Fiber, the application provides an interactive environment for character animation, scene editing, and animation video production.

---

## 🚀 Project Overview

3D Animation Studio is a web-based application designed to make 3D character animation and scene creation more accessible.

Users can import 3D characters, apply animations, retarget animations between different rigs, manipulate objects in a 3D scene, create manual keyframe animations, customize environments, and export their work.

The studio combines character animation tools, scene editing controls, timeline-based animation, and video recording features into a single application.

---

## ✨ Features

### 🧍 Character Import & Management
- Import 3D characters in **GLB, GLTF, and FBX** formats.
- Add multiple characters to the scene.
- Duplicate characters.
- Select and manage characters.
- Upload character textures and customize materials.

### 🎬 Animation System
- Import animations from **FBX, GLB, and GLTF** files.
- Apply animations to selected characters.
- Retarget animations between compatible skeletons.
- Play, pause, and stop animations.
- Adjust animation playback speed.
- Control animation looping.
- Adjust animation duration and timeline playback.
- Remove animations and reset character poses.

### 🦴 Manual Animation Editor
- Create custom animations.
- Animate character rig/body parts.
- Work with keyframes using a visual timeline.
- Control animation playback.
- Edit animation duration.
- Create and manage keyframe-based animation sequences.

### 🎞️ Animation Library
- Manage imported animations.
- Select animations from the animation panel.
- Apply animations to characters.
- Support animation-only imports.
- Import character and animation together.

### 🎥 Video Recording & Export
- Record animated scenes.
- Export animation recordings as MP4 videos.
- WebM backup export support.
- Set recording duration.
- Record animation with camera movement.
- Follow selected characters or objects during recording.

### 🌐 3D Scene Editor
- Import 3D objects using FBX, GLB, and GLTF.
- Add multiple objects to the scene.
- Move, rotate, and scale objects.
- Duplicate and delete objects.
- Select objects for editing.
- Manage scene elements using editor controls.

### 🟢 Green-Screen Video Objects
- Add video files to the 3D scene.
- Supported video formats include MP4, WebM, OGG, OGV, and MOV.
- Play and pause video objects.
- Position, rotate, and scale video surfaces.
- Use video surfaces as elements inside a 3D scene.

### 🌄 Environment Customization
- Upload environment images.
- Load HDR environments.
- Adjust the visual environment of the scene.

### 📷 Camera Controls
- Orbit around the scene.
- Zoom and pan.
- Reset the camera view.
- Control camera-follow direction.
- Follow selected characters or objects while recording.

### ↩️ Editing Tools
- Undo changes.
- Redo changes.
- Select and edit scene objects.
- Transform objects using editor controls.

### 📦 Export
- Export the 3D scene as a **GLB file**.
- Export animation clips with the scene.
- Record and export animation videos.

---

## 🔄 Project Workflow

```text
Import 3D Character
        ↓
Import Animation
        ↓
Select Character
        ↓
Apply / Retarget Animation
        ↓
Edit Animation & Timeline
        ↓
Customize Scene & Camera
        ↓
Preview Animation
        ↓
Export GLB / Record Video
```

---

## 🛠️ Technologies Used

### Frontend
- React
- JavaScript
- Vite

### 3D Graphics & Animation
- Three.js
- React Three Fiber
- React Three Drei
- Three.js Animation System
- GLTFLoader
- FBXLoader
- GLTFExporter
- Skeleton Utilities

### 3D Character Support
- GLB
- GLTF
- FBX

### Video Processing
- FFmpeg
- MediaRecorder API
- FFmpeg.wasm utilities

### File Processing
- JSZip
- Fflate

---

## 📁 Project Structure

```text
3D-Animation-Studio/
│
├── frontend/
│   ├── public/
│   │   ├── icons.svg
│   │   └── favicon.svg
│   │
│   ├── src/
│   │   ├── assets/
│   │   │   └── hero.png
│   │   │
│   │   ├── components/
│   │   │   ├── AnimationController.jsx
│   │   │   ├── AnimationLibrary.jsx
│   │   │   └── Character.jsx
│   │   │
│   │   ├── App.jsx
│   │   ├── App.css
│   │   ├── index.css
│   │   └── main.jsx
│   │
│   ├── package.json
│   ├── package-lock.json
│   ├── vite.config.js
│   └── README.md
│
└── .gitignore
```

---

## 💻 Installation & Setup

### 1️⃣ Clone the Repository

```bash
git clone https://github.com/shekinapilla4809/3D-Animation-Studio.git
```

### 2️⃣ Navigate to the Project

```bash
cd 3D-Animation-Studio/frontend
```

### 3️⃣ Install Dependencies

Make sure Node.js and npm are installed.

```bash
npm install
```

### 4️⃣ Run the Application

```bash
npm run dev
```

### 5️⃣ Open in Browser

Vite will provide a local development URL, usually:

```text
http://localhost:5173/
```

Open the URL in your browser to access the 3D Animation Studio.

---

## 🎮 How to Use

### Step 1 — Upload a Character

Import a character model using GLB, GLTF, or FBX format.

### Step 2 — Import an Animation

Upload an animation file in FBX, GLB, or GLTF format.

### Step 3 — Apply Animation

Select a character and assign an animation. Compatible animation rigs can be retargeted to the selected character.

### Step 4 — Preview & Edit

Play, pause, stop, adjust playback speed, modify animation duration, and work with the timeline.

### Step 5 — Customize the Scene

Add 3D objects, video surfaces, environment images, or HDR environments. Move, rotate, and scale scene objects as needed.

### Step 6 — Record or Export

Record your animation as a video or export the scene as a GLB file.

---

## 🎯 Problem Statement

Creating 3D character animations and producing animated videos often requires multiple tools and workflows for character importing, animation editing, scene setup, camera control, and video recording.

These workflows can be complex for beginners and creators who want a simple way to work with 3D characters and animations.

---

## 💡 Proposed Solution

3D Animation Studio provides a browser-based workspace that combines character importing, animation management, animation retargeting, scene editing, manual animation, camera controls, and video recording.

The application aims to simplify the animation workflow and provide an accessible environment for experimenting with 3D characters and creating animated content.

---

## 🔮 Future Enhancements

Potential future improvements include:

- More advanced character rigging tools
- Additional animation editing features
- Advanced keyframe interpolation
- More animation presets
- Enhanced motion retargeting
- More video export options
- Improved rendering quality
- Additional environment and lighting controls
- AI-assisted animation generation
- Expanded character customization
- Cloud-based project storage
- Mobile-friendly editor interface

---

## 👩‍💻 Developer

**Shekina Pilla**

B.Tech – Computer Science & Engineering (Data Science)

### Areas of Interest

- 🎨 3D Animation & Visualization
- 🎮 Game Development
- 🤖 Artificial Intelligence
- 💻 Software Development
- 📊 Data Science

### GitHub

[github.com/shekinapilla4809](https://github.com/shekinapilla4809)

---

## 🙏 Acknowledgements

This project uses open-source technologies and libraries, including:

- React
- Three.js
- React Three Fiber
- React Three Drei
- FFmpeg
- Vite

---

## 📜 License

This project is developed for educational, creative, and development purposes.

---

## ⭐ Support

If you find this project interesting, consider giving the repository a ⭐ Star.

Thank you for checking out **3D Animation Studio!** 🎬
