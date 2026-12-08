import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import Settings from "./Settings";

const mocks = vi.hoisted(() => ({ api: vi.fn(), refresh: vi.fn(), notify: vi.fn() }));
vi.mock("@/lib/api", () => ({
  api: mocks.api,
  errorText: (error: Error) => error.message,
  jsonOptions: (method: string, payload?: unknown) => ({ method, body: JSON.stringify(payload ?? {}) }),
}));
vi.mock("@/AppContext", () => ({
  useApp: () => ({
    resources: {
      core: {
        ai: { ready: false },
        asset_ai: { ready: false },
        render_ai: { ready: false },
        voices: { capabilities: { system_ready: false, system_status: "未测试" } },
        media_ai: { whisperx: { ready: false }, openvoice: { ready: false } },
      },
    },
    loading: false,
    loadError: "",
    refresh: mocks.refresh,
    notify: mocks.notify,
  }),
}));
vi.mock("react-router-dom", () => ({
  useParams: () => ({ section: "media" }),
  Navigate: () => null,
  NavLink: () => null,
}));
vi.mock("@/components/LocalAssets", () => ({ default: () => null }));
vi.mock("@/components/MediaTools", () => ({ default: () => null }));
vi.mock("@/components/RenderCache", () => ({ default: () => null }));
vi.mock("@/components/WorkspaceTransfer", () => ({ default: () => null }));
vi.mock("@/components/RuntimeReadiness", () => ({ default: () => null }));
vi.mock("@/components/SystemModelSettings", () => ({ default: () => null }));
vi.mock("@/components/ImageProviderSettings", () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  mocks.api.mockReset();
  mocks.refresh.mockReset();
  mocks.notify.mockReset();
});

it("媒体测试完成前不刷新为成功，完成后才刷新真实状态", async () => {
  let finish: (() => void) | undefined;
  const queued = { id: "job_voice", kind: "media.test.voice", status: "running", stage: "正在生成并检查系统语音 WAV", created_at: "now" };
  mocks.api.mockImplementation(async (path: string) => {
    if (path === "/api/voices/test") return queued;
    if (path === "/api/v2/jobs/job_voice") {
      await new Promise<void>(resolve => { finish = resolve; });
      return { ...queued, status: "succeeded", stage: "succeeded", result: { status: { ready: true } } };
    }
    throw new Error(path);
  });
  mocks.refresh.mockResolvedValue(undefined);
  render(<Settings />);
  fireEvent.click(screen.getByRole("button", { name: "测试系统语音" }));
  expect(await screen.findByText(/正在生成并检查系统语音 WAV · 不估算百分比/)).toBeInTheDocument();
  expect(mocks.refresh).not.toHaveBeenCalled();
  expect(mocks.notify).not.toHaveBeenCalled();
  finish?.();
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
  expect(mocks.notify).toHaveBeenCalledWith("系统语音生成、WAV 转换和媒体检查均已通过");
});
