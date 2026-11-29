let segmentationModule = null;
let initializationPromise = null;

export async function initializeSegmentation() {
  if (segmentationModule) {
    return true;
  }

  if (initializationPromise) {
    return initializationPromise;
  }

  initializationPromise = (async () => {
    try {
      const module = await import(
        "https://cdn.jsdelivr.net/npm/minisam@0.2.0/+esm"
      );

      await module.initSegmentation();

      segmentationModule = module;

      console.log("AI Segmentation: Ready");

      return true;
    } catch (error) {
      initializationPromise = null;

      console.error(
        "AI Segmentation initialization failed:",
        error
      );

      throw error;
    }
  })();

  return initializationPromise;
}

export async function createSegmentationSession(image) {
  if (!segmentationModule) {
    await initializeSegmentation();
  }

  const session =
    segmentationModule.createSession(image);

  return {
    addIncludePoint(x, y) {
      session.addClick(x, y, "include");
    },

    addExcludePoint(x, y) {
      session.addClick(x, y, "exclude");
    },

    async segment() {
      return await session.segment(image);
    },

    dispose() {
      session.dispose();
    }
  };
}

export function isSegmentationReady() {
  return Boolean(segmentationModule);
}
