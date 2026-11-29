import {
  createSegmentationSession
} from "./segmentation-engine.js";

import {
  createCutoutCanvas
} from "./mask-processor.js";

export async function createSegmentationTool(image) {
  if (!image) {
    throw new Error("画像がありません");
  }

  const session =
    await createSegmentationSession(image);

  let lastMask = null;

  return {
    addIncludePoint(x, y) {
      session.addIncludePoint(x, y);
    },

    addExcludePoint(x, y) {
      session.addExcludePoint(x, y);
    },

    async preview() {
      lastMask = await session.segment();

      return createCutoutCanvas(
        image,
        lastMask
      );
    },

    getMask() {
      return lastMask;
    },

    dispose() {
      session.dispose();
      lastMask = null;
    }
  };
}
