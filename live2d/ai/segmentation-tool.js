
import {
  createSegmentationSession
} from "./segmentation-engine.js?v=10100";

import {
  createCutoutCanvas
} from "./mask-processor.js?v=10100";

export async function createSegmentationTool(image) {
  if (!image) {
    throw new Error("画像がありません");
  }

  let session =
    await createSegmentationSession(image);

  let lastMask = null;
  const points = [];

  function addIncludePoint(x, y) {
    points.push({
      x,
      y,
      type: "include"
    });

    session.addIncludePoint(x, y);
    lastMask = null;
  }

  function addExcludePoint(x, y) {
    points.push({
      x,
      y,
      type: "exclude"
    });

    session.addExcludePoint(x, y);
    lastMask = null;
  }

  async function undoLastPoint() {
    if (points.length === 0) {
      return false;
    }

    points.pop();

    session.dispose();

    session =
      await createSegmentationSession(image);

    for (const point of points) {
      if (point.type === "include") {
        session.addIncludePoint(
          point.x,
          point.y
        );
      } else {
        session.addExcludePoint(
          point.x,
          point.y
        );
      }
    }

    lastMask = null;

    return true;
  }

  return {
    addIncludePoint,
    addExcludePoint,

    async undoLastPoint() {
      return await undoLastPoint();
    },

    getPointCount() {
      return points.length;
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
      points.length = 0;
      lastMask = null;
    }
  };
}
