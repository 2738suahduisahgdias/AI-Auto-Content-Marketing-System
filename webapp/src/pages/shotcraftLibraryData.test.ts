import { describe, expect, it } from "vitest";
import { shotcraftItems } from "./shotcraftLibraryData";

describe("video-shotcraft library source", () => {
  it("imports every official style with a Chinese name and a local preview", () => {
    expect(shotcraftItems).toHaveLength(214);
    expect(new Set(shotcraftItems.map(item => item.id)).size).toBe(214);
    for (const item of shotcraftItems) {
      const shot = item.shotcraft;
      expect(item.sourceType).toBe("video-shotcraft");
      expect(item.mediaKind).toBe("video");
      expect(["motion", "camera-light"]).toContain(item.category);
      expect(item.name).toMatch(/[\u4e00-\u9fff]/);
      expect(shot?.license).toBe("Apache-2.0");
      expect(item.preview?.previewUrl).toBe(`/library/video-shotcraft/${shot?.styleKey}/preview.mp4`);
      expect(item.preview?.posterUrl).toBe(`/library/video-shotcraft/${shot?.styleKey}/poster.webp`);
      expect(item.prompt).toContain("video-shotcraft");
      expect(item.source).toContain("Apache-2.0");
    }
  });

  it("keeps camera cards in 运镜光影 and every other card in 动效白模", () => {
    const camera = shotcraftItems.filter(item => item.sourceType === "video-shotcraft" && item.category === "camera-light");
    const motion = shotcraftItems.filter(item => item.sourceType === "video-shotcraft" && item.category === "motion");
    expect(camera).toHaveLength(16);
    expect(motion).toHaveLength(198);
    expect(camera.every(item => item.shotcraft?.category === "camera")).toBe(true);
    expect(camera.every(item => item.usageGroup === "运镜与空间")).toBe(true);
  });

  it("marks multi-style cards without duplicating a single-style name", () => {
    const multi = shotcraftItems.filter(item => (item.shotcraft?.styleCount || 0) > 1);
    expect(multi).toHaveLength(96);
    expect(new Set(shotcraftItems.map(item => item.shotcraft?.styleKey)).size).toBe(214);
    expect(new Set(multi.map(item => item.shotcraft?.cardName)).size).toBeLessThan(multi.length);
    expect(new Set(shotcraftItems.map(item => item.name)).size).toBe(214);
  });
});
