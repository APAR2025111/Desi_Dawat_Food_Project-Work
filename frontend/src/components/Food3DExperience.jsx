import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { createPortal } from "react-dom";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";

function disposeGltfScene(scene) {
  scene?.traverse((child) => {
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.filter(Boolean).forEach((material) => {
      Object.values(material).forEach((value) => {
        if (value?.isTexture) value.dispose();
      });
      material.dispose();
    });
  });
}

function isBackgroundPixel(pixels, index) {
  const red = pixels[index];
  const green = pixels[index + 1];
  const blue = pixels[index + 2];
  return red > 241 && green > 241 && blue > 241
    && Math.max(red, green, blue) - Math.min(red, green, blue) < 20;
}

function isolateFoodPhoto(image) {
  const maxSize = 512;
  const scale = Math.min(1, maxSize / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
  sourceCanvas.height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
  const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
  sourceContext.drawImage(image, 0, 0, sourceCanvas.width, sourceCanvas.height);

  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const pixelCount = width * height;
  const imageData = sourceContext.getImageData(0, 0, width, height);
  const pixels = imageData.data;
  const background = new Uint8Array(pixelCount);
  const queue = new Int32Array(pixelCount);
  let queueStart = 0;
  let queueEnd = 0;
  const seedBackground = (pixel) => {
    if (background[pixel]) return;
    if (!isBackgroundPixel(pixels, pixel * 4)) return;
    background[pixel] = 1;
    queue[queueEnd] = pixel;
    queueEnd += 1;
  };

  for (let x = 0; x < width; x += 1) {
    seedBackground(x);
    seedBackground((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    seedBackground(y * width);
    seedBackground(y * width + width - 1);
  }
  while (queueStart < queueEnd) {
    const pixel = queue[queueStart];
    queueStart += 1;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    if (x > 0) seedBackground(pixel - 1);
    if (x + 1 < width) seedBackground(pixel + 1);
    if (y > 0) seedBackground(pixel - width);
    if (y + 1 < height) seedBackground(pixel + width);
  }

  // Use the largest foreground component to discard captions and labels around the dish.
  const visited = new Uint8Array(pixelCount);
  let largest = null;
  let largestSize = 0;
  for (let pixel = 0; pixel < pixelCount; pixel += 1) {
    if (background[pixel] || visited[pixel] || isBackgroundPixel(pixels, pixel * 4)) continue;
    queueStart = 0;
    queueEnd = 0;
    queue[queueEnd++] = pixel;
    visited[pixel] = 1;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    while (queueStart < queueEnd) {
      const current = queue[queueStart++];
      const x = current % width;
      const y = Math.floor(current / width);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      const neighbors = [current - 1, current + 1, current - width, current + width];
      for (let neighborIndex = 0; neighborIndex < neighbors.length; neighborIndex += 1) {
        const neighbor = neighbors[neighborIndex];
        if (neighbor < 0 || neighbor >= pixelCount || visited[neighbor] || background[neighbor]) continue;
        const neighborX = neighbor % width;
        if (neighborIndex === 0 && neighborX === width - 1) continue;
        if (neighborIndex === 1 && neighborX === 0) continue;
        if (isBackgroundPixel(pixels, neighbor * 4)) continue;
        visited[neighbor] = 1;
        queue[queueEnd++] = neighbor;
      }
    }
    if (queueEnd > largestSize) {
      largestSize = queueEnd;
      largest = { minX, maxX, minY, maxY };
    }
  }

  if (!largest || largestSize < pixelCount * 0.01) {
    return { canvas: sourceCanvas, width, height };
  }
  const padding = Math.max(2, Math.round(Math.min(largest.maxX - largest.minX, largest.maxY - largest.minY) * 0.025));
  const left = Math.max(0, largest.minX - padding);
  const top = Math.max(0, largest.minY - padding);
  const right = Math.min(width - 1, largest.maxX + padding);
  const bottom = Math.min(height - 1, largest.maxY + padding);
  const cropWidth = right - left + 1;
  const cropHeight = bottom - top + 1;
  const cropData = new ImageData(cropWidth, cropHeight);
  for (let y = 0; y < cropHeight; y += 1) {
    for (let x = 0; x < cropWidth; x += 1) {
      const sourcePixel = (top + y) * width + left + x;
      const sourceIndex = sourcePixel * 4;
      const destinationIndex = (y * cropWidth + x) * 4;
      cropData.data[destinationIndex] = pixels[sourceIndex];
      cropData.data[destinationIndex + 1] = pixels[sourceIndex + 1];
      cropData.data[destinationIndex + 2] = pixels[sourceIndex + 2];
      cropData.data[destinationIndex + 3] = background[sourcePixel] ? 0 : pixels[sourceIndex + 3];
    }
  }
  const cropCanvas = document.createElement("canvas");
  cropCanvas.width = cropWidth;
  cropCanvas.height = cropHeight;
  cropCanvas.getContext("2d").putImageData(cropData, 0, 0);
  return { canvas: cropCanvas, width: cropWidth, height: cropHeight };
}

function createPhotoShadow(THREE, photoCanvas) {
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = photoCanvas.width;
  shadowCanvas.height = photoCanvas.height;
  const context = shadowCanvas.getContext("2d");
  context.fillStyle = "rgba(50, 31, 20, .62)";
  context.fillRect(0, 0, shadowCanvas.width, shadowCanvas.height);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(photoCanvas, 0, 0);
  const blurred = document.createElement("canvas");
  blurred.width = photoCanvas.width;
  blurred.height = photoCanvas.height;
  const blurContext = blurred.getContext("2d");
  blurContext.filter = `blur(${Math.max(5, photoCanvas.width * 0.025)}px)`;
  blurContext.drawImage(shadowCanvas, photoCanvas.width * 0.015, photoCanvas.height * 0.025);
  const texture = new THREE.CanvasTexture(blurred);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createPhotoRelief(THREE, isolatedPhoto, renderer) {
  const { canvas, width, height } = isolatedPhoto;
  const aspect = width / height;
  const imageData = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, width, height).data;
  const columns = 180;
  const rows = Math.max(64, Math.min(220, Math.round(columns / aspect)));
  const positions = [];
  const uvs = [];
  const indices = [];
  const alphaAt = (x, y) => {
    const pixelX = Math.max(0, Math.min(width - 1, Math.round(x * (width - 1))));
    const pixelY = Math.max(0, Math.min(height - 1, Math.round(y * (height - 1))));
    return imageData[(pixelY * width + pixelX) * 4 + 3];
  };
  const lumaAt = (pixelX, pixelY) => {
    const centerX = Math.max(0, Math.min(width - 1, pixelX));
    const centerY = Math.max(0, Math.min(height - 1, pixelY));
    let sum = 0;
    let samples = 0;
    for (let oy = -2; oy <= 2; oy += 1) {
      for (let ox = -2; ox <= 2; ox += 1) {
        const x = Math.max(0, Math.min(width - 1, centerX + ox));
        const y = Math.max(0, Math.min(height - 1, centerY + oy));
        const index = (y * width + x) * 4;
        sum += imageData[index] * 0.2126 + imageData[index + 1] * 0.7152 + imageData[index + 2] * 0.0722;
        samples += 1;
      }
    }
    const index = (centerY * width + centerX) * 4;
    const local = sum / samples;
    const current = imageData[index] * 0.2126 + imageData[index + 1] * 0.7152 + imageData[index + 2] * 0.0722;
    return (current - local) / 255;
  };
  const frontDepth = new Float32Array((columns + 1) * (rows + 1));
  for (let row = 0; row <= rows; row += 1) {
    const v = row / rows;
    for (let column = 0; column <= columns; column += 1) {
      const u = column / columns;
      const point = row * (columns + 1) + column;
      const alpha = alphaAt(u, v);
      const isEdge = alpha > 12 && (
        alphaAt(Math.max(0, u - 1 / columns), v) < 12
        || alphaAt(Math.min(1, u + 1 / columns), v) < 12
        || alphaAt(u, Math.max(0, v - 1 / rows)) < 12
        || alphaAt(u, Math.min(1, v + 1 / rows)) < 12
      );
      const pixelX = Math.round(u * (width - 1));
      const pixelY = Math.round(v * (height - 1));
      const textureRelief = Math.max(-0.016, Math.min(0.016, lumaAt(pixelX, pixelY) * 0.18));
      const z = isEdge ? -0.018 : 0.018 + textureRelief;
      frontDepth[point] = z;
      positions.push(u - 0.5, (0.5 - v) / aspect, z);
      uvs.push(u, 1 - v);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const topLeft = row * (columns + 1) + column;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + columns + 1;
      const bottomRight = bottomLeft + 1;
      indices.push(topLeft, bottomLeft, topRight, topRight, bottomLeft, bottomRight);
    }
  }

  const photoTexture = new THREE.CanvasTexture(canvas);
  photoTexture.colorSpace = THREE.SRGBColorSpace;
  photoTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  photoTexture.generateMipmaps = true;
  const photoMaterial = new THREE.MeshStandardMaterial({
    map: photoTexture,
    transparent: true,
    alphaTest: 0.025,
    depthWrite: false,
    roughness: 0.74,
    metalness: 0.015,
    side: THREE.DoubleSide,
  });
  const photoGeometry = new THREE.BufferGeometry();
  photoGeometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  photoGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  photoGeometry.setIndex(indices);
  photoGeometry.computeVertexNormals();
  const photoMesh = new THREE.Mesh(photoGeometry, photoMaterial);
  photoMesh.castShadow = true;
  photoMesh.receiveShadow = true;

  // Build a light-catching foil tray underside from the photo's silhouette. The visible
  // face keeps the real source photo; the back is a restrained aluminum finish inferred
  // from the foil container in that photo.
  const cellVisible = new Uint8Array(columns * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      cellVisible[row * columns + column] = alphaAt((column + 0.5) / columns, (row + 0.5) / rows) > 12 ? 1 : 0;
    }
  }
  const sidePositions = [];
  const sideColors = [];
  const sideIndices = [];
  const backPositions = [];
  const backIndices = [];
  const backColors = [];
  const rimColors = [];
  const edgeColor = (u, v) => {
    const x = Math.max(0, Math.min(width - 1, Math.round(u * (width - 1))));
    const y = Math.max(0, Math.min(height - 1, Math.round(v * (height - 1))));
    const index = (y * width + x) * 4;
    const color = new THREE.Color().setRGB(imageData[index] / 255, imageData[index + 1] / 255, imageData[index + 2] / 255, THREE.SRGBColorSpace);
    return [color.r, color.g, color.b];
  };
  const addSide = (first, second, sampleU, sampleV) => {
    const color = edgeColor(sampleU, sampleV);
    rimColors.push(color);
    const back = -0.13;
    const vertices = [
      [first.x, first.y, first.z],
      [second.x, second.y, second.z],
      [second.x, second.y, back],
      [first.x, first.y, back],
    ];
    const base = sidePositions.length / 3;
    vertices.forEach(([x, y, z]) => {
      sidePositions.push(x, y, z);
      sideColors.push(...color);
    });
    sideIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const gridPoint = (column, row) => {
    const clampedColumn = Math.max(0, Math.min(columns, column));
    const clampedRow = Math.max(0, Math.min(rows, row));
    const index = clampedRow * (columns + 1) + clampedColumn;
    return {
      x: clampedColumn / columns - 0.5,
      y: (0.5 - clampedRow / rows) / aspect,
      z: frontDepth[index],
    };
  };
  const isVisible = (column, row) => column >= 0 && column < columns && row >= 0 && row < rows
    && cellVisible[row * columns + column] === 1;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!isVisible(column, row)) continue;
      const backZ = -0.13 + Math.sin(column * 0.34) * 0.0012 + Math.sin(row * 0.29) * 0.001;
      const backBase = backPositions.length / 3;
      const backCorners = [
        gridPoint(column, row),
        gridPoint(column + 1, row),
        gridPoint(column, row + 1),
        gridPoint(column + 1, row + 1),
      ];
      backCorners.forEach((point, cornerIndex) => {
        backPositions.push(point.x, point.y, backZ + (cornerIndex > 1 ? 0.001 : 0));
        backColors.push(0.65, 0.65, 0.65);
      });
      // Reverse-facing quads so the modeled underside appears from a turned view.
      backIndices.push(backBase, backBase + 1, backBase + 2, backBase + 1, backBase + 3, backBase + 2);
      const centerU = (column + 0.5) / columns;
      const centerV = (row + 0.5) / rows;
      if (!isVisible(column, row - 1)) addSide(gridPoint(column, row), gridPoint(column + 1, row), centerU, centerV);
      if (!isVisible(column + 1, row)) addSide(gridPoint(column + 1, row), gridPoint(column + 1, row + 1), centerU, centerV);
      if (!isVisible(column, row + 1)) addSide(gridPoint(column + 1, row + 1), gridPoint(column, row + 1), centerU, centerV);
      if (!isVisible(column - 1, row)) addSide(gridPoint(column, row + 1), gridPoint(column, row), centerU, centerV);
    }
  }
  const rimAverage = rimColors.reduce((sum, color) => [
    sum[0] + color[0] / rimColors.length,
    sum[1] + color[1] / rimColors.length,
    sum[2] + color[2] / rimColors.length,
  ], [0, 0, 0]);
  const rimBrightnesses = rimColors.map(([red, green, blue]) => red * 0.2126 + green * 0.7152 + blue * 0.0722);
  const rimBrightnessAverage = rimBrightnesses.reduce((sum, value) => sum + value, 0) / rimBrightnesses.length;
  const rimVariance = rimBrightnesses.reduce((sum, value) => sum + (value - rimBrightnessAverage) ** 2, 0) / rimBrightnesses.length;
  const assumedContainerMetalness = rimVariance > 0.018 ? 0.36 : 0.08;
  backColors.forEach((_, index) => {
    backColors[index] = Math.max(0.2, Math.min(0.92, rimAverage[index % 3]));
  });
  const sideGeometry = new THREE.BufferGeometry();
  sideGeometry.setAttribute("position", new THREE.Float32BufferAttribute(sidePositions, 3));
  sideGeometry.setAttribute("color", new THREE.Float32BufferAttribute(sideColors, 3));
  sideGeometry.setIndex(sideIndices);
  sideGeometry.computeVertexNormals();
  const sideMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.24,
    roughness: 0.48,
    side: THREE.DoubleSide,
  });
  const sideMesh = new THREE.Mesh(sideGeometry, sideMaterial);
  sideMesh.castShadow = true;

  const backGeometry = new THREE.BufferGeometry();
  backGeometry.setAttribute("position", new THREE.Float32BufferAttribute(backPositions, 3));
  backGeometry.setAttribute("color", new THREE.Float32BufferAttribute(backColors, 3));
  backGeometry.setIndex(backIndices);
  backGeometry.computeVertexNormals();
  const backMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    metalness: assumedContainerMetalness,
    roughness: assumedContainerMetalness > 0.2 ? 0.36 : 0.48,
    side: THREE.FrontSide,
  });
  const backMesh = new THREE.Mesh(backGeometry, backMaterial);

  const shadowTexture = createPhotoShadow(THREE, canvas);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 1.08 / aspect), shadowMaterial);
  shadow.position.set(0.018, -0.025 / aspect, -0.072);

  const model = new THREE.Group();
  model.add(shadow, backMesh, sideMesh, photoMesh);
  return {
    model,
    aspect,
    dispose() {
      photoGeometry.dispose();
      photoMaterial.dispose();
      photoTexture.dispose();
      sideGeometry.dispose();
      sideMaterial.dispose();
      backGeometry.dispose();
      backMaterial.dispose();
      shadow.geometry.dispose();
      shadowMaterial.dispose();
      shadowTexture.dispose();
    },
  };
}

const Food3DExperience = forwardRef(function Food3DExperience({ enabled, onReady }, ref) {
  const stageRef = useRef(null);
  const controllerRef = useRef(null);

  useImperativeHandle(ref, () => ({
    show: (frame, imageUrl, event) => controllerRef.current?.show(frame, imageUrl, event),
    move: (event) => controllerRef.current?.move(event),
    hide: () => controllerRef.current?.hide(),
  }), []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute("aria-hidden", "true");
    stage.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const gltfLoader = new GLTFLoader();
    const basePath = import.meta.env.BASE_URL || "/";
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(`${basePath}draco/`);
    gltfLoader.setDRACOLoader(dracoLoader);
    const modelManifestPromise = fetch(`${basePath}models/dishes/manifest.json`)
      .then((response) => response.ok ? response.json() : [])
      .then((entries) => Object.fromEntries(entries.map((entry) => [entry.photo, entry.model])))
      .catch(() => ({}));
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
    camera.position.set(0, 0, 5.2);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xfff5e9, 0x483427, 1.85));
    const keyLight = new THREE.DirectionalLight(0xfff1dd, 2.25);
    keyLight.position.set(-2.5, 3.5, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.left = -3;
    keyLight.shadow.camera.right = 3;
    keyLight.shadow.camera.top = 3;
    keyLight.shadow.camera.bottom = -3;
    scene.add(keyLight);
    const fillLight = new THREE.PointLight(0xffd59a, 7, 9, 2);
    fillLight.position.set(2.3, 1.3, 3.5);
    scene.add(fillLight);

    const object = new THREE.Group();
    scene.add(object);
    let photoModel = null;
    let activeFrame = null;
    let activeImageUrl = "";
    let activeAspect = 1.45;
    let imageRequestId = 0;
    let enabledNow = Boolean(enabled);
    let animationFrame = 0;
    let visible = false;
    let hideRequestedAt = 0;
    let targetX = 0;
    let targetY = 0;
    let disposed = false;

    const positionStage = () => {
      if (!activeFrame) return;
      const rect = activeFrame.getBoundingClientRect();
      let width = Math.min(Math.max(rect.width * 1.65, 300), window.innerWidth * 0.96);
      let height = width / activeAspect;
      const maxHeight = window.innerHeight * 0.84;
      if (height > maxHeight) {
        height = maxHeight;
        width = height * activeAspect;
      }
      stage.style.left = `${rect.left + rect.width / 2}px`;
      stage.style.top = `${rect.top + rect.height / 2}px`;
      stage.style.width = `${width}px`;
      stage.style.height = `${height}px`;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(Math.round(width), Math.round(height), false);
      const worldHeight = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const modelWidth = Math.min(3.05, worldHeight * camera.aspect * 0.84);
      object.scale.setScalar(modelWidth);
    };

    const loadPhoto = (imageUrl, requestId) => {
      const showFallbackRelief = (isolatedPhoto) => {
        if (disposed || requestId !== imageRequestId || imageUrl !== activeImageUrl) return;
        try {
          photoModel?.dispose();
          object.clear();
          photoModel = createPhotoRelief(THREE, isolatedPhoto, renderer);
          activeAspect = photoModel.aspect;
          object.add(photoModel.model);
          object.visible = true;
          positionStage();
        } catch {
          activeFrame?.classList.remove("food-model-active");
          stage.style.opacity = "0";
          stage.style.visibility = "hidden";
          activeFrame = null;
          visible = false;
        }
      };
      const image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = () => {
        if (disposed || requestId !== imageRequestId || imageUrl !== activeImageUrl) return;
        try {
          const isolatedPhoto = isolateFoodPhoto(image);
          activeAspect = isolatedPhoto.width / isolatedPhoto.height;
          positionStage();
          const photoName = decodeURIComponent(new URL(imageUrl).pathname.split("/").pop());
          modelManifestPromise.then((models) => {
            if (disposed || requestId !== imageRequestId || imageUrl !== activeImageUrl) return;
            const modelName = models[photoName];
            if (!modelName) {
              showFallbackRelief(isolatedPhoto);
              return;
            }
            const modelUrl = `${basePath}models/dishes/${encodeURIComponent(modelName)}`;
            gltfLoader.load(modelUrl, (gltf) => {
              if (disposed || requestId !== imageRequestId || imageUrl !== activeImageUrl) {
                disposeGltfScene(gltf.scene);
                return;
              }
              photoModel?.dispose();
              object.clear();
              photoModel = {
                model: gltf.scene,
                aspect: activeAspect,
                dispose: () => disposeGltfScene(gltf.scene),
              };
              object.add(gltf.scene);
              object.visible = true;
              positionStage();
            }, undefined, () => showFallbackRelief(isolatedPhoto));
          });
        } catch {
          showFallbackRelief(isolateFoodPhoto(image));
        }
      };
      image.onerror = () => {
        if (requestId !== imageRequestId) return;
        activeFrame?.classList.remove("food-model-active");
        stage.style.opacity = "0";
        stage.style.visibility = "hidden";
        activeFrame = null;
        visible = false;
      };
      image.src = imageUrl;
    };

    const renderFrame = (now) => {
      if (disposed) return;
      const currentImageUrl = activeFrame?.querySelector("img")?.src;
      if (visible && currentImageUrl && currentImageUrl !== activeImageUrl) {
        activeImageUrl = currentImageUrl;
        imageRequestId += 1;
        object.visible = false;
        loadPhoto(currentImageUrl, imageRequestId);
      }
      const easing = visible ? 0.12 : 0.09;
      object.rotation.x += (targetX - object.rotation.x) * easing;
      object.rotation.y += (targetY - object.rotation.y) * easing;
      const targetZ = visible ? 0.38 : 0;
      object.position.z += (targetZ - object.position.z) * easing;
      object.position.y += ((visible ? 0.055 : 0) - object.position.y) * easing;
      object.position.y += Math.sin(now * 0.0023) * (visible ? 0.006 : 0);
      renderer.render(scene, camera);
      if (!visible && hideRequestedAt && now >= hideRequestedAt) {
        stage.style.opacity = "0";
        stage.style.visibility = "hidden";
        activeFrame?.classList.remove("food-model-active");
        activeFrame = null;
        activeImageUrl = "";
        hideRequestedAt = 0;
        animationFrame = 0;
        return;
      }
      animationFrame = window.requestAnimationFrame(renderFrame);
    };

    const startRender = () => {
      if (!animationFrame) animationFrame = window.requestAnimationFrame(renderFrame);
    };
    const controller = {
      setEnabled(value) {
        enabledNow = Boolean(value);
        if (!enabledNow) controller.hide();
      },
      show(frame, imageUrl, event) {
        if (!enabledNow || !frame || !imageUrl) return;
        const normalizedImageUrl = new URL(imageUrl, window.location.href).href;
        if (activeFrame && activeFrame !== frame) activeFrame.classList.remove("food-model-active");
        activeFrame = frame;
        activeFrame.classList.add("food-model-active");
        visible = true;
        hideRequestedAt = 0;
        stage.style.visibility = "visible";
        stage.style.opacity = "1";
        if (normalizedImageUrl !== activeImageUrl) {
          activeImageUrl = normalizedImageUrl;
          imageRequestId += 1;
          object.visible = false;
          loadPhoto(normalizedImageUrl, imageRequestId);
        }
        positionStage();
        controller.move(event);
        startRender();
      },
      move(event) {
        if (!activeFrame || !enabledNow || !event || (event.pointerType !== "mouse" && event.pointerType !== "pen")) return;
        const rect = activeFrame.getBoundingClientRect();
        const pointerX = THREE.MathUtils.clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
        const pointerY = THREE.MathUtils.clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
        targetX = -pointerY * 0.23;
        targetY = pointerX * 0.28;
        stage.dataset.tiltX = targetX.toFixed(3);
        stage.dataset.tiltY = targetY.toFixed(3);
      },
      hide() {
        if (!activeFrame) return;
        visible = false;
        targetX = 0;
        targetY = 0;
        hideRequestedAt = performance.now() + 420;
        startRender();
      },
    };
    controllerRef.current = controller;
    onReady?.();

    const onResize = () => positionStage();
    const onScroll = () => positionStage();
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });

    return () => {
      disposed = true;
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      activeFrame?.classList.remove("food-model-active");
      photoModel?.dispose();
      object.clear();
      scene.remove(object);
      renderer.dispose();
      dracoLoader.dispose();
      renderer.domElement.remove();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setEnabled(enabled);
  }, [enabled]);

  return createPortal(<div ref={stageRef} className="food-3d-stage" aria-hidden="true" />, document.body);
});

export default Food3DExperience;
