import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import VideoStages from "./VideoStages";

const mockNavigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async importOriginal => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => mockNavigate };
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); mockNavigate.mockReset(); });

const templates = [
  { key: "founder-ip@1.0.0", id: "founder-ip", version: "1.0.0", name: "创始人·口播金句", category: "创始人 IP", description: "深绿商务风", status: "stable", preview_url: "/api/video-templates/founder-ip@1.0.0/preview" },
  { key: "enterprise-explainer@1.0.0", id: "enterprise-explainer", version: "1.0.0", name: "企业 AI·流程解说", category: "企业 AI 落地", description: "浅色清晰风格", status: "stable" },
];

const task = {
  content_id: "20261029-001", title: "模板测试", state: "assets_approved", pillar: "enterprise_ai", audience: "business_owners",
  scripts: { master: "口播" }, asset_plan: [], quality: {}, publications: {}, metrics: {}, retrospective: "", events: [], updated_at: "2026-10-29",
  files: [{ id: 9, kind: "video", original_name: "founder.mp4", relative_path: "renders/founder.mp4", url: "/api/files/9/media", download_url: "/api/files/9/media?download=1", media_info: { duration_seconds: 2 } }],
  render_runs: [{ id: "run-1", template_id: "founder-ip", template_version: "1.0.0", status: "cached", output_file_id: 9, created_at: "2026-10-29" }],
};

function preview(template: string, approved = false) {
  return { id: `vp-${template}`, status: "succeeded", approved, approved_at: approved ? "2026-10-30" : null, video_url: "/api/files/10/media", fingerprint: "a".repeat(64), request: { mode: "remotion", platform: "douyin", template_ids: [template] } };
}

function setup(group = 2, jobs: Record<string, unknown>[] = []) {
  const fetchMock = vi.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    if (url.endsWith("/jobs")) return { ok: true, json: async () => ({ jobs }) };
    if (url.endsWith("/yingxu-handoff")) return { ok: true, json: async () => ({ ...task, source: { yingxu_handoff: { status: "requires_review" } } }) };
    if (url.includes("/api/review/yingxu/")) return { ok: true, json: async () => ({ id: "review_batch_1", rules: { ai_risk: true, check_ocr: false } }) };
    if (url.endsWith("/batches/review_batch_1/start")) return { ok: true, json: async () => ({ id: "job_scan" }) };
    if (url.includes("/visual-previews/") && url.endsWith("/approve")) {
      const template = url.includes("enterprise") ? "enterprise-explainer@1.0.0" : "founder-ip@1.0.0";
      return { ok: true, json: async () => ({ preview: preview(template, true), job: null }) };
    }
    if (url.endsWith("/visual-previews")) {
      const body = JSON.parse(String(options?.body));
      return { ok: true, json: async () => ({ preview: preview(body.template_ids[0]), job: null }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal("fetch", fetchMock);
  const request = vi.fn().mockResolvedValue(true);
  const action = vi.fn().mockResolvedValue(true);
  render(<MemoryRouter><VideoStages group={group} task={task} core={{ render_ai: { ready: true, status: "已连接" }, video_templates: templates }} busy="" request={request} action={action} /></MemoryRouter>);
  return { request, action, fetchMock };
}

describe("Video visual preview workflow", () => {
  it("automatically previews the selected style and only produces after approval", async () => {
    const { request, fetchMock } = setup(2);
    expect(screen.getByAltText("创始人·口播金句 真实渲染预览")).toHaveAttribute("src", "/api/video-templates/founder-ip@1.0.0/preview");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/tasks/20261029-001/visual-previews", expect.objectContaining({ method: "POST" })));
    fireEvent.click(screen.getByRole("radio", { name: /企业 AI·流程解说/ }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, options]) => JSON.parse(String(options?.body || "{}")).template_ids?.[0] === "enterprise-explainer@1.0.0")).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "确认效果并生成成片" }));
    await waitFor(() => expect(request).toHaveBeenCalled());
    const [, path, options] = request.mock.calls[0];
    expect(path).toBe("/api/tasks/20261029-001/produce");
    expect(JSON.parse(options.body).template_ids).toEqual(["enterprise-explainer@1.0.0"]);
  });

  it("hides template selection for FFmpeg upload mode", () => {
    setup(2);
    fireEvent.change(screen.getByLabelText("渲染模式"), { target: { value: "upload" } });
    expect(screen.queryByText("选择视觉风格 · 自动预览")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "开始渲染 MP4" })).toBeInTheDocument();
  });

  it("shows render history in the production stage", () => {
    setup(2);
    expect(screen.getByText("渲染历史")).toBeInTheDocument();
    expect(screen.getByText("缓存")).toBeInTheDocument();
  });

  it("does not turn the worker lease value into AI generation progress", async () => {
    setup(0, [{ id: "job_script", kind: "legacy.scripts", status: "running", stage: "正在调用脚本 Agent；尚未返回结果", progress: 0.05 }]);
    expect(await screen.findByText(/AI 文稿 · 正在调用脚本 Agent/)).toBeInTheDocument();
    expect(screen.getByText(/不估算百分比/)).toBeInTheDocument();
    expect(screen.queryByText(/5%/)).not.toBeInTheDocument();
  });

  it("shows WhisperX progress from real transcription events", async () => {
    setup(1, [{ id: "job_srt", kind: "legacy.transcribe", status: "running", stage: "transcribing", progress: 0.42 }]);
    expect(await screen.findByText(/WhisperX 字幕 · 正在按音频实际完成时长转写/)).toBeInTheDocument();
    expect(screen.getByText(/真实进度 42%/)).toBeInTheDocument();
  });

  it("formats persisted production milliseconds as seconds", async () => {
    setup(2, [{ id: "job_render", kind: "video.produce", status: "succeeded", stage: "succeeded", progress: 1, result: { stage_timings: [{ stage: "render", duration_ms: 1250 }] } }]);
    expect(await screen.findByText("1.250 秒")).toBeInTheDocument();
    expect(screen.getByText(/真实渲染进度 100%/)).toBeInTheDocument();
  });

  it("opens local technical review for the selected file without auto approval", async () => {
    const { action, fetchMock } = setup();
    expect(screen.queryByText(/质检Agent · 未接入/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "运行本地技术质检并打开审核" }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/review?batch_id=review_batch_1"));
    const handoff = fetchMock.mock.calls.find(([url]) => url.endsWith("/yingxu-handoff"));
    expect(JSON.parse(String(handoff?.[1]?.body))).toEqual({ file_id: 9, revision: 0 });
    const start = fetchMock.mock.calls.find(([url]) => url.endsWith("/batches/review_batch_1/start"));
    expect(JSON.parse(String(start?.[1]?.body)).rules.ai_risk).toBe(false);
    expect(screen.getByText("字幕准确").closest("label")?.querySelector("input")?.checked).toBe(false);
    expect(screen.getByText("版权合规").closest("label")?.querySelector("input")?.checked).toBe(false);
    expect(action).not.toHaveBeenCalledWith("approve_final", expect.anything());
  });
});
