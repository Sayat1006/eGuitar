import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

export const CONNECTIONS = HandLandmarker.HAND_CONNECTIONS.map(({ start, end }) => [start, end]);

/** Камера + MediaPipe. Бейне құрылғыдан ешқайда жіберілмейді. */
export class Tracker {
  constructor(video) {
    this.video = video;
    this.lastFrame = -1;
    this.lastStamp = 0;
  }

  async loadModel() {
    const base = (p) => new URL(p, import.meta.url).href;
    const files = await FilesetResolver.forVisionTasks(base('../vendor/mediapipe/wasm'));
    const create = (delegate) => HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: base('../models/hand_landmarker.task'), delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.3,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    });
    try {
      this.model = await create('GPU');
    } catch (err) {
      console.warn('GPU қолжетімсіз, CPU қолданылады', err);
      this.model = await create('CPU');
    }
  }

  async openCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('HTTPS керек', 'InsecureContextError');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
    this.video.srcObject = stream;
    await this.video.play();
  }

  /** Жаңа кадр болса, қолдарды қайтарады; болмаса – null. */
  read() {
    const { video, model } = this;
    if (!model || video.readyState < 2 || video.currentTime === this.lastFrame) return null;
    this.lastFrame = video.currentTime;
    const start = performance.now();
    this.lastStamp = Math.max(this.lastStamp + 1, start);
    const { landmarks } = model.detectForVideo(video, this.lastStamp);
    return { landmarks, time: video.currentTime * 1000, cost: performance.now() - start };
  }
}
